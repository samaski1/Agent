const { DataTypes } = require('sequelize');
const { EmployeeIdClaim } = require('../models/index');

const VERSION = '20261106_employee_identity';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('users', { transaction });
  if (!columns.employee_id) {
    await query.addColumn('users', 'employee_id', { type: DataTypes.STRING(32), allowNull: true }, { transaction });
  }
  await EmployeeIdClaim.sync({ transaction });
  const postgres = db.getDialect() === 'postgres';
  const prefix = postgres ? 'public.' : '';
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_employee_id_unique ON ${prefix}users (employee_id) WHERE employee_id IS NOT NULL`, { transaction });
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS employee_id_claims_one_submitted ON ${prefix}employee_id_claims (user_id) WHERE status = 'submitted'`, { transaction });

  if (postgres) {
    await db.query(`ALTER TABLE public.employee_id_claims ENABLE ROW LEVEL SECURITY;
      REVOKE ALL PRIVILEGES ON TABLE public.employee_id_claims FROM PUBLIC, anon, authenticated;
      ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_employee_id_format;
      ALTER TABLE public.users ADD CONSTRAINT users_employee_id_format CHECK (employee_id IS NULL OR employee_id ~ '^[0-9]{1,32}$');
      ALTER TABLE public.employee_id_claims DROP CONSTRAINT IF EXISTS employee_id_claims_format;
      ALTER TABLE public.employee_id_claims ADD CONSTRAINT employee_id_claims_format CHECK (employee_id ~ '^[0-9]{1,32}$');
      CREATE OR REPLACE FUNCTION public.prevent_employee_identity_change() RETURNS trigger
      LANGUAGE plpgsql AS $identity$
      BEGIN
        IF TG_TABLE_NAME = 'users' THEN
          IF OLD.employee_id IS NOT NULL AND NEW.employee_id IS DISTINCT FROM OLD.employee_id THEN
            RAISE EXCEPTION 'Verified employee ID is immutable';
          END IF;
        ELSIF TG_TABLE_NAME = 'employee_id_claims' THEN
          IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
            RAISE EXCEPTION 'Submitted employee ID is immutable';
          END IF;
        END IF;
        RETURN NEW;
      END $identity$;
      DROP TRIGGER IF EXISTS users_employee_id_immutable ON public.users;
      CREATE TRIGGER users_employee_id_immutable BEFORE UPDATE OF employee_id ON public.users
        FOR EACH ROW EXECUTE FUNCTION public.prevent_employee_identity_change();
      DROP TRIGGER IF EXISTS employee_id_claim_immutable ON public.employee_id_claims;
      CREATE TRIGGER employee_id_claim_immutable BEFORE UPDATE ON public.employee_id_claims
        FOR EACH ROW EXECUTE FUNCTION public.prevent_employee_identity_change();`, { transaction });
  } else {
    await db.query(`CREATE TRIGGER IF NOT EXISTS users_employee_id_immutable
      BEFORE UPDATE OF employee_id ON users
      WHEN OLD.employee_id IS NOT NULL AND NEW.employee_id IS NOT OLD.employee_id
      BEGIN SELECT RAISE(ABORT, 'Verified employee ID is immutable'); END`, { transaction });
    await db.query(`CREATE TRIGGER IF NOT EXISTS users_employee_id_insert_format
      BEFORE INSERT ON users WHEN NEW.employee_id IS NOT NULL AND
      (length(NEW.employee_id) NOT BETWEEN 1 AND 32 OR NEW.employee_id GLOB '*[^0-9]*')
      BEGIN SELECT RAISE(ABORT, 'Invalid employee ID'); END`, { transaction });
    await db.query(`CREATE TRIGGER IF NOT EXISTS users_employee_id_update_format
      BEFORE UPDATE OF employee_id ON users WHEN NEW.employee_id IS NOT NULL AND
      (length(NEW.employee_id) NOT BETWEEN 1 AND 32 OR NEW.employee_id GLOB '*[^0-9]*')
      BEGIN SELECT RAISE(ABORT, 'Invalid employee ID'); END`, { transaction });
    await db.query(`CREATE TRIGGER IF NOT EXISTS employee_id_claim_immutable
      BEFORE UPDATE ON employee_id_claims WHEN NEW.employee_id IS NOT OLD.employee_id OR NEW.user_id IS NOT OLD.user_id
      BEGIN SELECT RAISE(ABORT, 'Submitted employee ID is immutable'); END`, { transaction });
  }
}

// Verified identities and claim history cannot be safely removed by rollback.
async function down() {}

module.exports = { VERSION, up, down };

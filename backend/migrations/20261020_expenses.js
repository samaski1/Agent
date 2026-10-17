const { ExpenseClaim, ExpenseAuditEvent, ExpenseReceipt, ExpenseBudget, ExpensePolicy, ExpenseDelegation, ExpenseCounter } = require('../models/index');

const VERSION = '20261020_expenses';
const tables = ['expense_receipts', 'expense_audit_logs', 'expense_claims', 'expense_budgets', 'expense_policies', 'expense_delegations', 'expense_counters'];

async function up(db, transaction = null) {
  // sync creates only missing tables. The explicit migration records the
  // governance triggers, which Sequelize model validation cannot enforce.
  for (const model of [ExpenseCounter, ExpensePolicy, ExpenseDelegation, ExpenseBudget, ExpenseClaim, ExpenseAuditEvent, ExpenseReceipt]) {
    await model.sync({ transaction });
  }
  if (db.getDialect() === 'postgres') {
    for (const table of tables) await db.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`, { transaction });
    await db.query(`CREATE OR REPLACE FUNCTION public.guard_expense_approval() RETURNS trigger AS $guard$
    DECLARE approver_role text;
    BEGIN
      IF NEW.status IN ('APPROVED', 'PAID') THEN
        IF NEW."finalApproverId" IS NULL OR NEW."finalApproverId" = NEW."claimantId" THEN
          RAISE EXCEPTION 'Expense self-approval is prohibited';
        END IF;
        SELECT lower(role) INTO approver_role FROM public.users WHERE id = NEW."finalApproverId" AND status = 'active';
        IF NEW."claimantRole" = 'leadership' AND approver_role IS DISTINCT FROM 'leadership' THEN
          RAISE EXCEPTION 'Leadership expense requires a peer Leadership approver';
        END IF;
        IF NEW."claimantRole" = 'pmo' AND NOT COALESCE((
          (approver_role = 'manager' AND NEW."finalApproverId" = NEW."assignedManagerId" AND EXISTS (
            SELECT 1 FROM public.projects p WHERE p.id = NEW."projectId" AND p."managerId" = NEW."finalApproverId"
          )) OR
          approver_role = 'leadership' OR
          (approver_role = 'pmo' AND EXISTS (
            SELECT 1 FROM public.expense_delegations d
            WHERE d."workspaceId" = NEW."workspaceId" AND d."delegateId" = NEW."finalApproverId"
              AND d.active = true AND d."startsAt" <= now() AND d."endsAt" >= now()
          ))
        ), false) THEN RAISE EXCEPTION 'PMO expense requires the project manager or an authorized Leadership approver'; END IF;
        IF NEW."claimantRole" = 'manager' AND NOT COALESCE((
          approver_role = 'leadership' OR
          (approver_role = 'pmo' AND EXISTS (
            SELECT 1 FROM public.expense_delegations d
            WHERE d."workspaceId" = NEW."workspaceId" AND d."delegateId" = NEW."finalApproverId"
              AND d.active = true AND d."startsAt" <= now() AND d."endsAt" >= now()
          ))
        ), false) THEN RAISE EXCEPTION 'Manager expense requires Leadership or delegated PMO approval'; END IF;
      END IF;
      RETURN NEW;
    END $guard$ LANGUAGE plpgsql;`, { transaction });
    await db.query(`DROP TRIGGER IF EXISTS expense_approval_guard ON public.expense_claims;
      CREATE TRIGGER expense_approval_guard BEFORE INSERT OR UPDATE ON public.expense_claims
      FOR EACH ROW EXECUTE FUNCTION public.guard_expense_approval();`, { transaction });
    await db.query(`CREATE OR REPLACE FUNCTION public.block_expense_audit_mutation() RETURNS trigger AS $audit$
      BEGIN RAISE EXCEPTION 'Expense audit events are immutable'; END $audit$ LANGUAGE plpgsql;
      DROP TRIGGER IF EXISTS expense_audit_immutable ON public.expense_audit_logs;
      CREATE TRIGGER expense_audit_immutable BEFORE UPDATE OR DELETE ON public.expense_audit_logs
      FOR EACH ROW EXECUTE FUNCTION public.block_expense_audit_mutation();`, { transaction });
  } else {
    for (const action of ['INSERT', 'UPDATE']) {
      await db.query(`DROP TRIGGER IF EXISTS expense_approval_guard_${action.toLowerCase()}`, { transaction });
      await db.query(`CREATE TRIGGER expense_approval_guard_${action.toLowerCase()}
        BEFORE ${action} ON expense_claims WHEN NEW.status IN ('APPROVED','PAID')
        BEGIN
          SELECT CASE WHEN NEW.finalApproverId IS NULL OR NEW.finalApproverId = NEW.claimantId
            THEN RAISE(ABORT, 'Expense self-approval is prohibited') END;
          SELECT CASE WHEN NEW.claimantRole = 'leadership' AND NOT EXISTS
            (SELECT 1 FROM users WHERE id = NEW.finalApproverId AND lower(role) = 'leadership' AND status = 'active')
            THEN RAISE(ABORT, 'Leadership expense requires a peer Leadership approver') END;
          SELECT CASE WHEN NEW.claimantRole = 'pmo' AND NOT EXISTS
            (SELECT 1 FROM users WHERE id = NEW.finalApproverId AND status = 'active' AND
              ((lower(role) = 'manager' AND NEW.finalApproverId = NEW.assignedManagerId AND EXISTS
                (SELECT 1 FROM projects p WHERE p.id = NEW.projectId AND p.managerId = NEW.finalApproverId))
              OR lower(role) = 'leadership' OR (lower(role) = 'pmo' AND EXISTS
                (SELECT 1 FROM expense_delegations d WHERE d.workspaceId = NEW.workspaceId
                  AND d.delegateId = NEW.finalApproverId AND d.active = 1
                  AND datetime(d.startsAt) <= datetime('now') AND datetime(d.endsAt) >= datetime('now')))))
            THEN RAISE(ABORT, 'PMO expense requires the project manager or an authorized Leadership approver') END;
          SELECT CASE WHEN NEW.claimantRole = 'manager' AND NOT EXISTS
            (SELECT 1 FROM users WHERE id = NEW.finalApproverId AND status = 'active' AND
              (lower(role) = 'leadership' OR (lower(role) = 'pmo' AND EXISTS
                (SELECT 1 FROM expense_delegations d WHERE d.workspaceId = NEW.workspaceId
                  AND d.delegateId = NEW.finalApproverId AND d.active = 1
                  AND datetime(d.startsAt) <= datetime('now') AND datetime(d.endsAt) >= datetime('now')))))
            THEN RAISE(ABORT, 'Manager expense requires Leadership or delegated PMO approval') END;
        END`, { transaction });
    }
    for (const action of ['UPDATE', 'DELETE']) await db.query(`CREATE TRIGGER IF NOT EXISTS expense_audit_immutable_${action.toLowerCase()}
      BEFORE ${action} ON expense_audit_logs BEGIN SELECT RAISE(ABORT, 'Expense audit events are immutable'); END`, { transaction });
  }
}

async function down(db, transaction = null) {
  for (const table of tables) await db.getQueryInterface().dropTable(table, { transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('DROP FUNCTION IF EXISTS public.guard_expense_approval(); DROP FUNCTION IF EXISTS public.block_expense_audit_mutation();', { transaction });
  }
}

module.exports = { VERSION, up, down };

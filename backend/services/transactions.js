const sequelize = require('../config/database');

// SQLite uses one writer connection. All delivery transactions share this queue;
// PostgreSQL uses its normal row locks and connection pool.
let queue = Promise.resolve();
function serialized(operation) {
  if (sequelize.getDialect() !== 'sqlite') return operation();
  const current = queue.then(operation, operation);
  queue = current.catch(() => {});
  return current;
}

async function transaction(handler) {
  if (handler) return serialized(() => sequelize.transaction(handler));
  if (sequelize.getDialect() !== 'sqlite') return sequelize.transaction();
  let release;
  const previous = queue;
  queue = new Promise(resolve => { release = resolve; });
  await previous.catch(() => {});
  try {
    const tx = await sequelize.transaction();
    for (const method of ['commit', 'rollback']) {
      const original = tx[method].bind(tx);
      tx[method] = async (...args) => { try { return await original(...args); } finally { release(); } };
    }
    return tx;
  } catch (err) { release(); throw err; }
}

module.exports = { serialized, transaction };

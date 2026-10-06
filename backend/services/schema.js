const models = require('../models/index');
async function schemaDrift() {
  const query = models.sequelize.getQueryInterface();
  const missing = [];
  for (const [name, model] of Object.entries(models)) {
    if (!model.tableName || !model.rawAttributes) continue;
    let columns;
    try { columns = await query.describeTable(model.tableName); }
    catch { missing.push(name + ': missing table'); continue; }
    const absent = Object.entries(model.rawAttributes).map(([key, definition]) => definition.field || key).filter(key => !columns[key]);
    if (absent.length) missing.push(name + ': ' + absent.join(', '));
  }
  return missing;
}
module.exports = { schemaDrift };

const { randomUUID } = require('crypto');
const { EmployeeIdClaim } = require('../models/index');

const validEmployeeId = value => typeof value === 'string' && /^[0-9]{1,32}$/.test(value);

async function submittedClaim(userId, transaction = null) {
  return EmployeeIdClaim.findOne({ where: { user_id: userId, status: 'submitted' },
    order: [['createdAt', 'DESC']], transaction });
}

async function latestClaim(userId, transaction = null) {
  return (await submittedClaim(userId, transaction)) || EmployeeIdClaim.findOne({
    where: { user_id: userId }, order: [['createdAt', 'DESC'], ['id', 'DESC']], transaction
  });
}

async function submitClaim(userId, employeeId, transaction = null) {
  if (!validEmployeeId(employeeId)) throw Object.assign(new Error('Enter an employee ID of 1 to 32 digits.'), { status: 400 });
  const [claim] = await EmployeeIdClaim.findOrCreate({
    where: { user_id: userId, status: 'submitted' },
    defaults: { id: randomUUID(), user_id: userId, employee_id: employeeId, status: 'submitted' },
    transaction
  });
  return claim;
}

module.exports = { validEmployeeId, submittedClaim, latestClaim, submitClaim };

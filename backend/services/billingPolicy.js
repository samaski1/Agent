const BILLING_HOURS_PER_DAY = 9;

const clientRatePaise = level => Number(level.listRatePaise);

// Billing uses the agreed day length, independent of task-planning capacity.
// A member explicitly set to zero capacity still cannot be booked.
const billingDayHours = person => Number(person.weeklyCapacityHours) > 0 ? BILLING_HOURS_PER_DAY : 0;

module.exports = { BILLING_HOURS_PER_DAY, billingDayHours, clientRatePaise };

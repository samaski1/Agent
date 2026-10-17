const FINANCIAL_FIELD = /^(?:budget|spent|cost|actualcost|hourlyrate|billingrate|billableamount|profitmargin|margin|expense|expenseclaims|clientinvoicetotal|invoice|salaryband|revenue|burnrate|costdelta|costimpact|monthlyburn|recordedspent|expensespent|financialutilization|totalallocated|amount|amountpaise|currency|postedpaise|limitpaise)$/;
const FINANCIAL_SUFFIX = /(?:budget|cost|spent|expense|margin|invoice|revenue|billingrate|hourlyrate|costimpact)$/;
const forbidden = key => {
  const normalized = key.replace(/[_-]/g, '').toLowerCase();
  return FINANCIAL_FIELD.test(normalized) || FINANCIAL_SUFFIX.test(normalized);
};

function stripFinancialFields(value) {
  if (Array.isArray(value)) return value.map(stripFinancialFields);
  if (value instanceof Date) return value.toISOString();
  if (!value || typeof value !== 'object') return value;
  const data = typeof value.toJSON === 'function' ? value.toJSON() : value;
  return Object.fromEntries(Object.entries(data).filter(([key]) => !forbidden(key)).map(([key, child]) => [key, stripFinancialFields(child)]));
}

function assertNoFinancialFields(value, path = '') {
  if (Array.isArray(value)) return value.forEach((item, index) => assertNoFinancialFields(item, path + '[' + index + ']'));
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (forbidden(key)) throw new Error('Financial field in operational payload: ' + path + '.' + key);
    assertNoFinancialFields(child, path + '.' + key);
  }
}

module.exports = { stripFinancialFields, assertNoFinancialFields };

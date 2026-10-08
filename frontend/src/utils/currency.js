// Application amounts are stored in INR. Scaling here is for display only.
export function formatRupees(value, { unit = 'rupee', decimals = unit === 'rupee' ? 2 : 1 } = {}) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
  const divisor = unit === 'lakh' ? 100000 : unit === 'crore' ? 10000000 : 1;
  const suffix = unit === 'lakh' ? ' lakh' : unit === 'crore' ? ' crore' : '';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: unit === 'rupee' ? 0 : decimals,
    maximumFractionDigits: decimals
  }).format(Number(value) / divisor) + suffix;
}

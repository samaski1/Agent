export const toPaise = value => Math.round(Number(value || 0) * 100);

export const clientRatePaise = level => toPaise(level?.listRate);

export const suggestedInternalCostPaise = level => Math.round(
  clientRatePaise(level) * (10000 - Math.round(Number(level?.discountPct || 0) * 100)) / 10000
);

export const updateRateLevel = (level, key, value) => {
  const updated = { ...level, [key]: value };
  if (key !== 'listRate' && key !== 'discountPct') return updated;
  const wasSuggested = level.internalCost === '' || toPaise(level.internalCost) === suggestedInternalCostPaise(level);
  const valid = Number.isFinite(Number(updated.listRate)) && Number(updated.listRate) > 0
    && Number.isFinite(Number(updated.discountPct)) && Number(updated.discountPct) >= 0 && Number(updated.discountPct) <= 100;
  if (wasSuggested) updated.internalCost = valid ? (suggestedInternalCostPaise(updated) / 100).toFixed(2) : '';
  return updated;
};

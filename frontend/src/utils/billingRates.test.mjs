import assert from 'node:assert/strict';
import test from 'node:test';
import { clientRatePaise, suggestedInternalCostPaise, toPaise, updateRateLevel } from './billingRates.js';

test('client and internal rates produce different forecasts for the shown example', () => {
  const level = { listRate: '1000.00', discountPct: '56', internalCost: '440.00' };
  assert.equal(189 * clientRatePaise(level), 18900000);
  assert.equal(189 * toPaise(level.internalCost), 8316000);
  assert.equal(suggestedInternalCostPaise(level), 44000);
});

test('discount suggests internal cost while a manual cost stays independent', () => {
  const start = { listRate: '1000.00', discountPct: '0', internalCost: '' };
  const suggested = updateRateLevel(start, 'discountPct', '56');
  assert.equal(suggested.internalCost, '440.00');
  assert.equal(updateRateLevel(suggested, 'listRate', '2000.00').internalCost, '880.00');
  const manual = updateRateLevel(suggested, 'internalCost', '500.00');
  assert.equal(updateRateLevel(manual, 'discountPct', '40').internalCost, '500.00');
});

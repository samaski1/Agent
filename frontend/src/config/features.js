/**
 * Application Feature Flags
 * 
 * Issue 4 Configuration:
 * In accordance with earlier product decisions, financial/budget tracking
 * is disabled by default (ENABLE_FINANCIAL_METRICS = false).
 * To re-enable financial utilization panels and spend metrics across the PMO,
 * toggle this flag to true or set VITE_ENABLE_FINANCIAL_METRICS=true in .env.
 */

export const ENABLE_FINANCIAL_METRICS = 
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ENABLE_FINANCIAL_METRICS === 'true') ||
  (typeof process !== 'undefined' && process.env?.VITE_ENABLE_FINANCIAL_METRICS === 'true') ||
  false;

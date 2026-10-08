/**
 * Application Feature Flags
 * 
 * Financial tracking is enabled by default. An explicit false setting can
 * hide optional financial panels for an installation that does not use them.
 */

export const ENABLE_FINANCIAL_METRICS =
  (import.meta.env?.VITE_ENABLE_FINANCIAL_METRICS ?? globalThis.process?.env?.VITE_ENABLE_FINANCIAL_METRICS) !== 'false';

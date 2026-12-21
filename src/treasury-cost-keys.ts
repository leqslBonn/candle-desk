import { etfCostKeys } from './etf-costs';

// Kept apart from the study module so the shared state schema (also used by the server) stays DOM-free.
export const treasuryCostKeys = ['strategy', ...etfCostKeys] as const;
export type TreasuryCostKey = typeof treasuryCostKeys[number];

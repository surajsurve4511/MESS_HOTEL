/** Shared product-catalogue types; Codex, 2026-10-02. */
export interface PilotPlan {
  id: string;
  name: string;
  monthlyPaise: number;
  capacity: number;
  locations: number;
}
export interface PilotProduct {
  id: string;
  name: string;
  tagline: string;
  audience: string;
  outcome: string;
  route: string;
  unit: string;
  trialDays: number;
  features: string[];
  plans: PilotPlan[];
}
export interface AccessPeriod {
  status: string;
  current_period_end: string | null;
}
export const products: PilotProduct[];
export const productIds: string[];
export function getProduct(id: string): PilotProduct | undefined;
export function getPlan(product: string, plan: string): PilotPlan | undefined;
export function hasProductAccess(subscription: AccessPeriod | null | undefined, now?: number): boolean;

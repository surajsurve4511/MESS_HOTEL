/** Typed one-time business setup contracts. Codex, 2026-10-08. */
import type { ZodType } from 'zod';
export interface BusinessSetupInput {
    name: string;
    businessName: string;
    businessTag: string;
    product: 'mess' | 'restaurant' | 'room_service';
    phone: string;
    timezone: 'Asia/Kolkata' | 'UTC';
    billingEmail: string;
}
export interface BusinessSetupResult {
    profileId: string;
    organizationId: string;
    created: boolean;
    settings: { timezone: 'Asia/Kolkata' | 'UTC'; billingEmail: string };
}
export const businessSetupSchema: ZodType<BusinessSetupInput>;
export const businessSetupResultSchema: ZodType<BusinessSetupResult>;

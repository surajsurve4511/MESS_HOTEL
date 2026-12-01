import { z } from 'zod';
export interface OwnerSecurityStatus { actorId: string; organizationId: string; verifiedAt: string; expiresAt: string }
export const ownerSecurityStatusSchema: z.ZodType<OwnerSecurityStatus>;

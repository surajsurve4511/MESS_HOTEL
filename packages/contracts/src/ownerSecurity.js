import { z } from 'zod';
/** Actor/business-bound assurance metadata; never credentials, factor secrets or codes. */
export const ownerSecurityStatusSchema = z.object({
    actorId: z.uuid(), organizationId: z.uuid(), verifiedAt: z.iso.datetime(), expiresAt: z.iso.datetime(),
}).strict().refine(value => {
    const duration = Date.parse(value.expiresAt) - Date.parse(value.verifiedAt);
    return duration >= 900000 && duration <= 3600000 && duration % 60000 === 0;
},
    'Unexpected sensitive-access window');

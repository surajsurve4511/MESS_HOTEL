/** Scoped one-time setup draft and submission. Codex, 2026-10-08. */
import { businessSetupSchema, type BusinessSetupInput } from '@hospitalityos/contracts/business-setup';

export interface SetupIdentity {
    id: string;
    email?: string;
    email_confirmed_at?: string;
    user_metadata?: Record<string, unknown>;
}
export interface SetupAuthClient {
    getSession(): Promise<{ data: { session: { access_token: string } | null }; error: unknown }>;
    getUser(token?: string): Promise<{ data: { user: SetupIdentity | null }; error: unknown }>;
}
export interface SetupApi<T> {
    completeBusinessSetup(details: BusinessSetupInput): Promise<unknown>;
    me(): Promise<T>;
}

/** Treat editable signup metadata only as draft text; it never supplies authority. */
export function setupDraft(identity: SetupIdentity): BusinessSetupInput {
    const metadata = identity.user_metadata ?? {};
    const text = (field: string) => typeof metadata[field] === 'string' ? metadata[field] as string : '';
    const product = text('product');
    return { name: text('name'), businessName: text('org_name'), businessTag: text('business_tag'),
        product: product === 'restaurant' || product === 'room_service' ? product : 'mess',
        phone: text('phone'), timezone: 'Asia/Kolkata', billingEmail: identity.email ?? '' };
}

/** Verify current identity, submit one-time details, then load matching workspace context. */
export async function submitBusinessSetup<T extends { user: { id: string } }>(
    auth: SetupAuthClient, api: SetupApi<T>, draft: BusinessSetupInput, identityId: string, saveToken: (token: string) => void,
): Promise<T> {
    const parsed = businessSetupSchema.safeParse(draft);
    if (!parsed.success) throw new Error('Check your business details, business ID and billing email.');
    const { data, error } = await auth.getSession();
    if (error || !data.session) throw new Error('Sign in again before completing setup.');
    const identity = await auth.getUser(data.session.access_token);
    if (identity.error || identity.data.user?.id !== identityId || !identity.data.user.email_confirmed_at) {
        throw new Error('Your account session changed. Reload and sign in again.');
    }
    saveToken(data.session.access_token);
    await api.completeBusinessSetup(parsed.data);
    const workspace = await api.me();
    if (workspace.user.id !== identityId) throw new Error('Your account session changed. Reload and sign in again.');
    const latestIdentity = await auth.getUser();
    if (latestIdentity.error || latestIdentity.data.user?.id !== identityId) throw new Error('Your account session changed. Reload and sign in again.');
    return workspace;
}

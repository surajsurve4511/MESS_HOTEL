/** Isolate password reauthentication from the service-role client. Codex, 2026-10-08. */
import { createClient } from '@supabase/supabase-js';

/** Verify the current password on a disposable Auth client, bound to the verified UUID. */
export async function verifyCurrentPassword(identity, password) {
    const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email: identity.email, password });
    if (error) return { verified: false, unavailable: !Number.isInteger(error.status) || error.status >= 500 || error.status === 429 };
    const verified = data?.user?.id === identity.id && Boolean(data?.session);
    // This session belongs only to the verifier; never sign out the user's other devices.
    if (data?.session) await client.auth.signOut({ scope: 'local' });
    return { verified, unavailable: false };
}

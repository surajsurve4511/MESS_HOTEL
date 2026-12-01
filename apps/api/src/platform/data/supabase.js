/** Server data client; hosted environments supply secrets explicitly. Codex, 2026-10-10. */
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    dotenv.config({ path: new URL('../../../.env', import.meta.url), quiet: true });
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
    console.error('❌ FATAL: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
    process.exit(1);
}

/**
 * Supabase Admin Client — uses service_role key.
 * Has full admin access: can create/delete auth users, bypass RLS, manage storage.
 * NEVER expose this to the frontend.
 */
const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false,
    },
});

export default supabaseAdmin;

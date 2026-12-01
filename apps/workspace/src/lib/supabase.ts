import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || (import.meta.env.MODE === 'test' ? 'https://synthetic-test.example.invalid' : undefined);
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || (import.meta.env.MODE === 'test' ? 'synthetic-anon-test-key' : undefined);

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY');
}

/**
 * Frontend Supabase client — uses anon key.
 * Used for: auth (login/signup/logout), storage uploads.
 * Safe to use in browser — RLS policies control access.
 */
const supabase = createClient(supabaseUrl, supabaseAnonKey);

export default supabase;

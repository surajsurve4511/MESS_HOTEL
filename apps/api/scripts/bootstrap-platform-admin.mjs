/** Explicit, one-time privilege grant to an existing confirmed account. Codex, 2026-10-02. */
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
const args = process.argv.slice(2);
let userId = args.find(item => item.startsWith('--user='))?.slice(7);
const email = args.find(item => item.startsWith('--email='))?.slice(8).trim().toLowerCase();
const project = args.find(item => item.startsWith('--project='))?.slice(10);
if (!process.env.SUPABASE_URL || project !== new URL(process.env.SUPABASE_URL).hostname.split('.')[0]
  || !(userId ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || ''))
  || !args.includes('--confirm-platform-owner-role')) {
  throw new Error('Supply the exact --project, your existing --user=<Auth UUID>, and --confirm-platform-owner-role.');
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Private service-role configuration is required.');
const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
try {
  if (!userId) {
    const { data: selected, error: selectionError } = await client.from('profiles').select('id').eq('email', email).single();
    if (selectionError || !selected) throw new Error();
    userId = selected.id;
  }
  const { data, error } = await client.auth.admin.getUserById(userId);
  if (error || !data.user?.email_confirmed_at || data.user.is_anonymous || (email && data.user.email?.toLowerCase() !== email)
    || (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now())) throw new Error();
  const { data: profile, error: profileError } = await client.from('profiles').select('id').eq('id', userId).single();
  if (profileError || !profile) throw new Error();
  const { data: changed, error: updateError } = await client.from('profiles').update({ is_super_admin: true })
    .eq('id', userId).select('id').single();
  if (updateError || !changed) throw new Error();
  console.log('Selected confirmed account now has platform-admin access. Sign in to the existing admin panel.');
} catch {
  console.error('Admin setup failed. Verify the selected account exists, is confirmed, and has signed into the client app once.');
  process.exitCode = 1;
}

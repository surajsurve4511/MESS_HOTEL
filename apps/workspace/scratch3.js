import { supabaseAdmin } from '../api/src/platform/data/supabase.js';

async function test() {
  const { data, error } = await supabaseAdmin.from('organizations').select('*');
  console.log('Orgs:', data);
}
test().catch(console.error);

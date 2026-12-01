import supabaseAdmin from '../api/src/platform/data/supabase.js';
async function test() {
  const { data } = await supabaseAdmin.from('saas_subscriptions').select('*').limit(1);
  console.log(data);
}
test();

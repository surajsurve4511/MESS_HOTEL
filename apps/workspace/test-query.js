import supabaseAdmin from '../api/src/platform/data/supabase.js';
async function test() {
  const { data } = await supabaseAdmin.from('profiles').select('*').eq('email', 'admin@admin.messmaster.local');
  console.log(data);
}
test();

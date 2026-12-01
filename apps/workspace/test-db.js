import supabaseAdmin from '../api/src/platform/data/supabase.js';
async function test() {
    const res = await supabaseAdmin.from('messes').select('org_id').eq('id', 'd0000000-0000-0000-0000-000000000002').single();
    console.log(res);
}
test();

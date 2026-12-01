import supabaseAdmin from '../api/src/platform/data/supabase.js';
async function test() {
  const { data, error } = await supabaseAdmin
            .from('profiles')
            .select(`
                id, 
                org_id,
                is_super_admin,
                organizations:org_id (
                    approval_status
                )
            `)
            .eq('email', 'admin@admin.messmaster.local')
            .single();
  console.log(data, error);
}
test();

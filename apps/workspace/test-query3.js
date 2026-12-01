import supabaseAdmin from '../api/src/platform/data/supabase.js';
async function test() {
  const { data, error } = await supabaseAdmin
            .from('organizations')
            .select(`
                id, name, type, approval_status, business_tag, created_at,
                owner:profiles!fk_org_owner(name, email, phone),
                subscription:saas_subscriptions(plan_name, status, current_period_end, notes)
            `)
            .order('created_at', { ascending: false });
  console.log(error);
}
test();

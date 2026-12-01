/** Manual development helper. Credentials must be supplied through the environment.
 * Author: Codex. Updated: 2026-10-14. Never log credentials.
 */
import { createClient } from '@supabase/supabase-js';

const requiredEnvironment = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
for (const name of requiredEnvironment) {
    if (!process.env[name]?.trim()) throw new Error(`Missing required environment variable: ${name}`);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

async function testQuery() {
    const { data: orgs, error } = await supabaseAdmin
        .from('organizations')
        .select(`
            id, name, type, approval_status, business_tag, created_at,
            owner:profiles!fk_org_owner(name, email, phone),
            subscription:saas_subscriptions(plan_name, status, current_period_end)
        `)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error:', error);
    } else {
        console.log('Success! Got', orgs.length, 'orgs.');
    }
}

testQuery();

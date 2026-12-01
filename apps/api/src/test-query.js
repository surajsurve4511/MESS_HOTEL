import dotenv from 'dotenv';
dotenv.config();
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function test() {
    const { data, error } = await supabaseAdmin
        .from('profiles')
        .select(`
            id,
            org_id,
            is_super_admin,
            organizations!inner(approval_status)
        `)
        .limit(1);
    console.log(data, error);
}
test();

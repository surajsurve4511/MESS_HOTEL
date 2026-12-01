import 'dotenv/config';
import request from 'supertest';
import app from '../api/src/index.js';
import supabaseAdmin from '../api/src/platform/data/supabase.js';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

async function run() {
    const testEmail = `owner_e2e_${Date.now()}@example.com`;
    await supabaseAdmin.auth.admin.createUser({
        email: testEmail,
        password: process.env.TEST_USER_PASSWORD,
        email_confirm: true,
        user_metadata: { name: 'Test', org_type: 'restaurant' }
    });
    
    const { data: signInData } = await supabase.auth.signInWithPassword({ email: testEmail, password: process.env.TEST_USER_PASSWORD });
    const token = signInData.session.access_token;
    
    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    const orgId = meRes.body.organization.id;
    await supabaseAdmin.from('organizations').update({ approval_status: 'active' }).eq('id', orgId);
    
    const rolesRes = await request(app).get('/api/roles').set('Authorization', `Bearer ${token}`);
    console.log('Roles API status:', rolesRes.status);
    console.log('Roles API response body:', rolesRes.body);
    
    const { data: authUser } = await supabaseAdmin.auth.admin.listUsers();
    const user = authUser?.users?.find(u => u.email === testEmail);
    if (user) await supabaseAdmin.auth.admin.deleteUser(user.id);
    
    process.exit(0);
}
run();

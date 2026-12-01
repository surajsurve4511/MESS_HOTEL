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
    
    const messRes = await request(app).post('/api/messes').set('Authorization', `Bearer ${token}`).send({ name: 'Test', capacity: 100 });
    const messId = messRes.body.id;
    
    const workerRes = await request(app).post('/api/workers').set('Authorization', `Bearer ${token}`).send({ messId, name: 'Test Worker API', workerType: 'kitchen_helper', salaryMonthly: 12000, shiftStart: '08:00', shiftEnd: '16:00' });
    
    console.log('Worker API response:', workerRes.status, workerRes.body);
    
    if (workerRes.body.data) {
        const punchRes = await request(app).post(`/api/workers/${workerRes.body.data.id}/punch-in`).set('Authorization', `Bearer ${token}`);
        console.log('Punch response:', punchRes.status, punchRes.body);
    }
    
    const { data: authUser } = await supabaseAdmin.auth.admin.listUsers();
    const user = authUser?.users?.find(u => u.email === testEmail);
    if (user) await supabaseAdmin.auth.admin.deleteUser(user.id);
    
    process.exit(0);
}
run();

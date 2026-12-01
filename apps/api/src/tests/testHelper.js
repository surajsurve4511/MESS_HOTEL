import { createClient } from '@supabase/supabase-js';
import request from 'supertest';
import app from '../index.js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

const TEST_EMAIL = process.env.TEST_USER_EMAIL;
const TEST_PASS = process.env.TEST_USER_PASSWORD;

export async function getAuthToken() {
    const { data, error } = await supabase.auth.signInWithPassword({
        email: TEST_EMAIL,
        password: TEST_PASS
    });
    
    if (error || !data.session) {
        throw new Error('Failed to get auth token from Supabase: ' + error?.message);
    }
    
    return data.session.access_token;
}

export async function getTestOrgContext() {
    const token = await getAuthToken();
    const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
        
    return {
        token,
        user: res.body.user,
        organization: res.body.organization,
        messes: res.body.messes || []
    };
}

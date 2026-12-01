import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../index.js'; // The exported express app
import { getAuthToken } from './testHelper.js';

describe('Authentication API & Rate Limiting', () => {
    const TEST_EMAIL = 'surajsurve5411@gmail.com';
    const TEST_PASS = 'fsuHfV_KvCf';
    let authToken = '';

    it('should successfully get an auth token from Supabase', async () => {
        authToken = await getAuthToken();
        expect(authToken).toBeDefined();
        expect(typeof authToken).toBe('string');
    });

    it('should fetch user profile with valid token', async () => {
        const res = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer ${authToken}`);

        expect(res.status).toBe(200);
        expect(res.body.profile).toBeDefined();
        expect(res.body.organization).toBeDefined();
    });

    it('should reject access to protected route without token', async () => {
        const res = await request(app)
            .get('/api/auth/me');

        expect(res.status).toBe(401);
        expect(res.body.error).toBe('No token provided');
    });

    it('should reject access with invalid token', async () => {
        const res = await request(app)
            .get('/api/auth/me')
            .set('Authorization', `Bearer invalid.token.here`);

        expect(res.status).toBe(401);
        expect(res.body.error).toMatch(/Invalid token|Invalid or expired token/);
    });
});

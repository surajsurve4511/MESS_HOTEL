import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';
import jwt from 'jsonwebtoken'; // To sign fake JWTs

describe('Pillar 3: Cybersecurity & Penetration Testing', () => {
    let ctx;
    let messId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;
    }, 60000);

    describe('JWT Tampering & Authentication bypass', () => {
        it('Should reject requests with no Authorization header', async () => {
            const res = await request(app).get('/api/auth/me');
            expect(res.status).toBe(401);
            expect(res.body.error || res.body.message || res.text).toMatch(/Unauthorized|No token provided/i);
        });

        it('Should reject requests with an invalidly formatted token', async () => {
            const res = await request(app)
                .get('/api/auth/me')
                .set('Authorization', 'Bearer invalid.token.format');
            expect(res.status).toBe(401);
        });

        it('Should reject a structurally valid but cryptographically forged JWT', async () => {
            // Forge a token using a fake secret but claiming to be our user
            const forgedToken = jwt.sign(
                { sub: ctx.user?.id, email: ctx.user?.email, aud: 'authenticated' },
                'fake-secret-key-that-we-made-up',
                { algorithm: 'HS256', expiresIn: '1h' }
            );

            const res = await request(app)
                .get('/api/auth/me')
                .set('Authorization', `Bearer ${forgedToken}`);
            
            // Supabase backend validation will fail this
            expect(res.status).toBe(401);
            expect(res.body.error).toBeDefined();
        });
    });

    describe('IDOR (Insecure Direct Object Reference) Protection', () => {
        it('Should prevent user from accessing an order that does not belong to their org (Random UUID test)', async () => {
            // We use a random UUID to represent an order from "another organization"
            // The backend should return 404 or 403, but definitely not 200 or 500
            const fakeUUID = '123e4567-e89b-12d3-a456-426614174000';
            const res = await request(app)
                .get(`/api/restaurant/orders/${fakeUUID}`)
                .set('Authorization', `Bearer ${ctx.token}`);
            
            expect([403, 404]).toContain(res.status);
        });

        it('Should prevent a user from fetching KOTs for a mess they do not own', async () => {
            // Using a fake UUID for the messId query param
            const fakeMessId = '123e4567-e89b-12d3-a456-426614174000';
            const res = await request(app)
                .get(`/api/restaurant/kot?messId=${fakeMessId}`)
                .set('Authorization', `Bearer ${ctx.token}`);
            
            // `verifyMessOwnership` middleware should block it
            expect([403, 404]).toContain(res.status);
        });

        it('Should ignore malicious payload injection (e.g. attempting to override org_id)', async () => {
            // In the creation payload, we try to inject org_id
            const res = await request(app)
                .post('/api/dishes')
                .set('Authorization', `Bearer ${ctx.token}`)
                .send({
                    name: 'Malicious Dish',
                    category: 'main',
                    is_veg: true,
                    // Attemping to assign this dish to a different org
                    org_id: '999e4567-e89b-12d3-a456-426614174000' 
                });
            
            // Even if it gets created, it should NOT have the injected org_id. It should either fail validation or use req.user.org_id
            // In our system, usually org_id is overridden by req.user.org_id in the DB policy or controller
            if (res.status === 201) {
                // Determine if backend returned a single object or { data: {...} }
                const dish = res.body.data ? (Array.isArray(res.body.data) ? res.body.data[0] : res.body.data) : (Array.isArray(res.body) ? res.body[0] : res.body);
                expect(dish.org_id).toEqual(ctx.organization.id);
            } else {
                expect([400, 403]).toContain(res.status);
            }
        });
    });

    describe('SQL Injection Prevention', () => {
        it('Should not break the server on SQL injection attempts in query params', async () => {
            const sqlInjection = "1' OR '1'='1";
            const res = await request(app)
                .get(`/api/restaurant/kot?messId=${sqlInjection}`)
                .set('Authorization', `Bearer ${ctx.token}`);
            
            // Should return a 400 bad request (UUID validation failure), 404, or 500 (Postgres 22P02 Invalid UUID string)
            expect([400, 404, 403, 500]).toContain(res.status);
        });
    });
});

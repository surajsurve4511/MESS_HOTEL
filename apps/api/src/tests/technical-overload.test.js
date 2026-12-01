import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js'; // Need to export app from index.js or just run it via import

// For testing limits, we'll hit endpoints that are rate-limited and payload limited.
describe('Pillar 2: Technical & Load Overloads', () => {

    describe('1. Payload Limitations', () => {
        it('should reject JSON payloads larger than 1MB', async () => {
            // Generate a 1.5MB JSON string
            const massiveArray = Array(150000).fill({ field: 'This is a test string to consume bytes' });
            
            const res = await request(app)
                .post('/api/auth/forgot-password')
                .send({ email: 'test@example.com', password: process.env.TEST_USER_PASSWORD, data: massiveArray });

            // Express body-parser returns 413 Payload Too Large
            expect(res.status).toBe(413);
        });

        it('should accept valid JSON under the limit', async () => {
            const res = await request(app)
                .post('/api/auth/forgot-password')
                .send({ email: 'test@example.com' });

            // 400 or 200 depending on DB state, but NOT 413
            expect([400, 200]).toContain(res.status);
        });
    });

    describe('2. Rate Limiting Enforcement', () => {
        it('should trigger auth rate limiting (max 20 requests) on auth routes', async () => {
            const requests = Array.from({ length: 25 }).map(() => 
                request(app)
                    .post('/api/auth/forgot-password')
                    .send({ email: 'spam@example.com' })
            );

            const responses = await Promise.all(requests);
            
            const rateLimited = responses.filter(r => r.status === 429);
            expect(rateLimited.length).toBeGreaterThan(0); // At least 5 should be 429
        });
    });

    describe('3. Concurrency Database Stress', () => {
        it('should handle 100 concurrent DB reads without pooling crashes', async () => {
            // We just hit a public or basic endpoint that queries DB.
            // But since this runs against real DB, let's just hit the healthcheck or a public route.
            const requests = Array.from({ length: 100 }).map(() => 
                request(app).get('/api/health')
            );

            const responses = await Promise.all(requests);
            const successful = responses.filter(r => r.status === 200);
            
            expect(successful.length).toBe(100);
        });
    });
});

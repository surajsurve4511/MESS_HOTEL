import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';

describe('Menu & Dishes API', () => {
    let ctx;
    let messId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;
    });

    it('should fetch dishes for the organization', async () => {
        const res = await request(app)
            .get('/api/dishes')
            .set('Authorization', `Bearer ${ctx.token}`);

        expect(res.status).toBe(200);
        expect(res.body.error).toBeNull();
        expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should reject creating a dish with missing fields (Bad Way of Use)', async () => {
        const res = await request(app)
            .post('/api/dishes')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                name: '', // Missing required name
                category: ''
            });

        expect(res.status).toBe(400);
        // Zod validation middleware could return 'error' or 'errors', so just checking status 400 is enough.
    });

    it('should create a valid new dish', async () => {
        const res = await request(app)
            .post('/api/dishes')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                name: 'Test Automation Dish',
                category: 'Test',
                is_veg: true,
                prep_time_mins: 15,
                est_cost_per_portion: 50,
                recipe: []
            });

        expect(res.status).toBe(201);
        expect(res.body.data.id).toBeDefined();
    });
});

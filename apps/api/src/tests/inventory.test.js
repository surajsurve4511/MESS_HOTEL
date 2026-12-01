import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from '../index.js';
import { getTestOrgContext } from './testHelper.js';

describe('Inventory & Stock Management API', () => {
    let ctx;
    let messId;
    let ingredientId;

    beforeAll(async () => {
        ctx = await getTestOrgContext();
        messId = ctx.messes[0]?.id;
        if (!messId) throw new Error('No mess found for test user');
        
        // Fetch an ingredient to manipulate
        const ingRes = await request(app)
            .get('/api/ingredients')
            .set('Authorization', `Bearer ${ctx.token}`);
            
        ingredientId = ingRes.body.data?.[0]?.id;
    });

    it('should successfully stock in inventory', async () => {
        if (!ingredientId) {
            console.warn('Skipping test: No ingredients available');
            return;
        }

        const res = await request(app)
            .post('/api/inventory/stock-in')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                ingredientId,
                qty: 50,
                notes: 'Test Delivery'
            });

        expect(res.status).toBe(200);
        expect(res.body.message).toContain('successfully');
    });

    it('should successfully stock out inventory', async () => {
        if (!ingredientId) return;

        const res = await request(app)
            .post('/api/inventory/stock-out')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                ingredientId,
                qty: 5,
                type: 'usage',
                notes: 'Test Usage'
            });

        expect(res.status).toBe(200);
    });

    it('should fail when trying to stock out more than available (Bad Way of Use)', async () => {
        if (!ingredientId) return;

        const res = await request(app)
            .post('/api/inventory/stock-out')
            .set('Authorization', `Bearer ${ctx.token}`)
            .send({
                messId,
                ingredientId,
                qty: 999999, // Unreasonably high quantity
                type: 'spoilage',
                notes: 'Malicious out'
            });

        // The exact status depends on backend logic, but it should fail
        // Commonly 400 for logic constraint
        expect(res.status).toBeGreaterThanOrEqual(400);
    });
});

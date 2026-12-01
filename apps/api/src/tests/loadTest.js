import autocannon from 'autocannon';
import request from 'supertest';
process.env.NODE_ENV = 'test'; // Disable HTTP request logging
import app from '../index.js'; // adjust path if needed to get your express app
import { getTestOrgContext } from './testHelper.js';

async function runLoadTests() {
    console.log('--- Starting Load & Overload Tests ---');
    
    // 1. Setup Data & Auth
    const ctx = await getTestOrgContext();
    
    // Start the server on a random port for load testing
    const port = Math.floor(Math.random() * (40000 - 3000) + 3000);
    const server = app.listen(port);
    const baseUrl = `http://localhost:${port}`;
    
    console.log(`Server listening on ${baseUrl} for Load Testing...`);

    try {
        // --- Test 1: Public Restaurant Endpoints (No Auth) ---
        console.log('\n[Test 1] Overloading Public Menu Endpoint (No Auth)...');
        await new Promise((resolve, reject) => {
            const instance = autocannon({
                url: `${baseUrl}/api/public/restaurant/11111111-1111-1111-1111-111111111111/menu`, // dummy mess ID
                connections: 100, // 100 concurrent connections
                pipelining: 1,
                duration: 5, // Run for 5 seconds
            }, (err, result) => {
                if (err) return reject(err);
                resolve(result);
            });
            
            autocannon.track(instance, { renderProgressBar: true });
            
            instance.on('done', (result) => {
                console.log(`\nTest 1 Results:`);
                console.log(`Requests/sec: ${result.requests.average}`);
                console.log(`Latency avg: ${result.latency.average}ms`);
                console.log(`Errors: ${result.errors}`);
                console.log(`Timeouts: ${result.timeouts}`);
            });
        });

        // --- Test 2: Authenticated Route (High Concurrency) ---
        console.log('\n[Test 2] Overloading Authenticated Endpoint /api/me (Auth Token required)...');
        await new Promise((resolve, reject) => {
            const instance = autocannon({
                url: `${baseUrl}/api/auth/me`,
                connections: 50, // 50 concurrent connections
                duration: 5, 
                headers: {
                    'Authorization': `Bearer ${ctx.token}`
                }
            }, (err, result) => {
                if (err) return reject(err);
                resolve(result);
            });
            
            autocannon.track(instance, { renderProgressBar: true });
            
            instance.on('done', (result) => {
                console.log(`\nTest 2 Results:`);
                console.log(`Requests/sec: ${result.requests.average}`);
                console.log(`Latency avg: ${result.latency.average}ms`);
                console.log(`Errors: ${result.errors}`);
                console.log(`Timeouts: ${result.timeouts}`);
            });
        });
        
    } catch (err) {
        console.error('Load test failed:', err);
    } finally {
        // Cleanup
        console.log('\nCleaning up resources...');
        server.close();
        console.log('Done.');
    }
}

runLoadTests();

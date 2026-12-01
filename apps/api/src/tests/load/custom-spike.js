
const BASE_URL = 'http://localhost:3001';
const DURATION_SEC = 60; // 60 seconds spike
const REQ_PER_SEC = 50; // 50 requests per second
let messId = '1';

import fs from 'fs';
try {
    const lines = fs.readFileSync('messes.csv', 'utf8').split('\n');
    if (lines.length > 1 && lines[1].trim()) {
        messId = lines[1].trim();
    }
} catch (e) {}

let successCount = 0;
let errorCount = 0;
let timeouts = 0;

async function runSpike() {
    console.log(`Starting Spike Load Test: ${REQ_PER_SEC} req/sec for ${DURATION_SEC} seconds...`);
    
    const startTime = Date.now();
    const interval = setInterval(async () => {
        const elapsed = (Date.now() - startTime) / 1000;
        if (elapsed >= DURATION_SEC) {
            clearInterval(interval);
            console.log('\n--- LOAD TEST RESULTS ---');
            console.log(`Total Success (200): ${successCount}`);
            console.log(`Total Errors (5xx/4xx): ${errorCount}`);
            console.log(`Timeouts/Fetch Errors: ${timeouts}`);
            process.exit(0);
        }

        // Fire concurrent requests
        for (let i = 0; i < REQ_PER_SEC; i++) {
            fireRequest();
        }
    }, 1000);
}

async function fireRequest() {
    try {
        // Hitting DB directly to test connection pool
        const res = await fetch(`${BASE_URL}/api/public/restaurant/menu/${messId}`, { timeout: 3000 });
        if (res.ok) {
            successCount++;
        } else {
            errorCount++;
        }
    } catch (err) {
        timeouts++;
    }
}

runSpike();

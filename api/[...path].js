/** Vercel serverless catch-all handler for HospitalityOS API; 2026-10-18. */
import app from '../apps/api/src/index.js';

export default function handler(req, res) {
    return app(req, res);
}

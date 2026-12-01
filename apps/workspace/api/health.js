/** Dedicated serverless health endpoint for Vercel; HospitalityOS, 2026-10-18. */
export default function handler(req, res) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({ status: 'ok', runtime: 'vercel-serverless', timestamp: new Date().toISOString() });
}

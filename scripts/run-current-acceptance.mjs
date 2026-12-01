/** Complete configured local browser set, preserving the dedicated Chrome profile and tab. */
process.env.E2E_PUBLIC_URL = 'http://127.0.0.1:3100';
const response = await fetch(process.env.E2E_PUBLIC_URL + '/demo', { signal: AbortSignal.timeout(5000) }).catch(() => null);
if (!response?.ok) throw Error('Serve the built public export with npm run test:public:serve before complete acceptance.');
await import('./run-single-session-journey.mjs');

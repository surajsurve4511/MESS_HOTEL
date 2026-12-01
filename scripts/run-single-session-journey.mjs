/** Run the actual assertions and transactions in one visible Chrome tab. */
import { spawn } from 'node:child_process';
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
  '--config', 'playwright.business.config.ts', ...process.argv.slice(2)], {
  stdio: 'inherit', env: { ...process.env, E2E_HEADLESS: '0' },
});
child.on('error', () => { console.error('Could not start the business test runner.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));

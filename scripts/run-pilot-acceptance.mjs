/** Bounded fixed-period MessMaster acceptance; reuses the dedicated Chrome tab. */
import { spawn } from 'node:child_process';
const pilot = '@smoke /(messes|settings|team|mess/)|@smoke unknown|@read (attendance|plan modal|reports:)|@write (fixed membership:|meals:|location:|team:|menu:)|@auth anonymous';
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test',
  '--config', 'playwright.business.config.ts', '--grep', pilot, ...process.argv.slice(2)], {
  stdio: 'inherit', env: { ...process.env, E2E_HEADLESS: '0' },
});
child.on('error', () => { console.error('Could not start pilot acceptance.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));

/** Reuse one dedicated visible Chrome window across test reruns, without the personal profile. */
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, chmod, open } from 'node:fs/promises';
import { resolve } from 'node:path';
const marker = '.playwright/business-browser.json';
export async function ensureBusinessBrowser() {
  let previous;
  try { previous = JSON.parse(await readFile(marker, 'utf8')); } catch { /* First run. */ }
  if (previous) {
    try {
      process.kill(previous.pid, 0);
      const version = await fetch(previous.endpoint + '/json/version', { signal: AbortSignal.timeout(2000) });
      if (version.ok && (await version.json()).webSocketDebuggerUrl === previous.webSocketDebuggerUrl) return previous;
      throw new Error('The existing test Chrome is unavailable; inspect its window before restarting it.');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  const profile = resolve('.playwright/chrome-profile');
  await mkdir(profile, { recursive: true, mode: 0o700 });
  await chmod('.playwright', 0o700);
  const log = await open('.playwright/chrome.log', 'a', 0o600);
  const child = spawn(process.env.E2E_CHROME_EXECUTABLE || '/usr/bin/google-chrome', [
    `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble',
    '--window-size=1440,1000', 'about:blank',
  ], { detached: true, stdio: ['ignore', log.fd, log.fd] });
  let launchError;
  child.on('error', error => { launchError = error; });
  child.unref();
  await log.close();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (launchError) throw new Error('Installed Chrome could not start. Check E2E_CHROME_EXECUTABLE.');
    try {
      const [port] = (await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n');
      const endpoint = `http://127.0.0.1:${Number(port)}`;
      const response = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1000) });
      const { webSocketDebuggerUrl } = await response.json();
      const state = { pid: child.pid, endpoint, webSocketDebuggerUrl };
      await writeFile(marker, JSON.stringify(state), { mode: 0o600 });
      await chmod(marker, 0o600);
      return state;
    } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  throw new Error('Chrome did not become ready. Inspect the private .playwright/chrome.log.');
}
export default async function setup() {
  if (process.env.E2E_BASE_URL === 'http://127.0.0.1:5173') {
    for (const endpoint of ['http://127.0.0.1:54321/health', 'http://127.0.0.1:3001/api/health', process.env.E2E_BASE_URL]) {
      try {
        const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error('unhealthy');
      } catch { throw new Error(`Local test preflight failed at ${endpoint}. Start/check native services and the app before testing.`); }
    }
  }
  await ensureBusinessBrowser();
}

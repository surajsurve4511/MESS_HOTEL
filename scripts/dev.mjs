/** One supervised command for the website, product app and API. Codex, 2026-10-02. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import net from 'node:net';
const root = fileURLToPath(new URL('../', import.meta.url));
const services = [
  { directory: 'apps/api', port: 3001, args: ['src/index.js'], env: { PORT: '3001' } },
  { directory: 'apps/workspace', port: 5173, executable: 'vite/bin/vite.js', args: ['--host', '127.0.0.1', '--port', '5173', '--strictPort'], env: {} },
  { directory: 'apps/website', port: 3000, executable: 'next/dist/bin/next', args: ['dev', '--hostname', '127.0.0.1', '--port', '3000'], env: { NEXT_PUBLIC_APP_URL: 'http://localhost:5173' } },
  { directory: 'apps/admin', port: 5175, executable: 'vite/bin/vite.js', args: ['--host', '127.0.0.1', '--port', '5175', '--strictPort'], env: {} },
];
/** Resolve local or hoisted workspace CLI dependencies without assuming node_modules layout. */
function commandArguments(service) {
  if (!service.executable) return service.args;
  const require = createRequire(`${root}${service.directory}/package.json`);
  const [dependency, ...parts] = service.executable.split('/');
  const packageDirectory = dirname(require.resolve(`${dependency}/package.json`));
  return [join(packageDirectory, ...parts), ...service.args];
}
/** Refuse busy ports rather than terminating another process. */
async function checkPort(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', error => reject(new Error(error.code === 'EADDRINUSE'
      ? `Port ${port} is busy. Stop its existing server and retry.`
      : `Cannot bind local port ${port}: ${error.code}. Check local server permissions.`)));
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}
const children = [];
let stopping = false;
/** Stop supervised services on failure or Ctrl+C. */
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}
try {
  for (const service of services) {
    service.command = commandArguments(service);
    if (!existsSync(`${root}node_modules/@hospitalityos/product-catalogue`)) throw new Error('Workspace dependencies missing. Run npm run setup first.');
    await checkPort(service.port);
  }
  for (const service of services) {
    const child = spawn(process.execPath, service.command, { cwd: `${root}${service.directory}`, stdio: 'inherit', env: { ...process.env, ...service.env } });
    children.push(child);
    child.on('error', () => stop(1));
    child.on('exit', code => { if (!stopping) stop(code || 1); });
  }
  console.log('Website: http://localhost:3000 | Client login: http://localhost:5173/login | Business admin: http://localhost:5175');
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());
} catch (error) { console.error(error.message); stop(1); }

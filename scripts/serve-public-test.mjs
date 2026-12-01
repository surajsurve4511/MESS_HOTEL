/** Serve the actual static website export locally for same-tab acceptance. */
import express from 'express';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
const root = resolve('apps/website/out');
if (!existsSync(resolve(root, 'index.html'))) throw Error('Build @hospitalityos/website before public acceptance.');
const app = express();
// Next exports a /demo.html page beside a /demo/ directory of RSC payloads.
// Resolve the page first so the static server does not redirect into that directory.
app.get('*', (req, res, next) => {
  const file = resolve(root, `.${req.path}.html`);
  if (file.startsWith(root + '/') && existsSync(file)) return res.sendFile(file);
  next();
});
app.use(express.static(root, { extensions: ['html'] }));
app.use((_req, res) => res.status(404).sendFile(resolve(root, '404.html')));
const server = app.listen(3100, '127.0.0.1', () => console.log('Static public acceptance: http://127.0.0.1:3100'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());

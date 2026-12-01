/** Lightweight theme contracts; no browsers, builds or network. Codex, 2026-10-02. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/workspace/package.json', import.meta.url));
const postcss = require('postcss');
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const shared = read('packages/ui/theme.css');
const application = read('apps/workspace/src/index.css');
const website = read('apps/website/app/globals.css');
const products = read('apps/workspace/src/features/products/platform.css');

test('theme stylesheets have valid CSS syntax', () => {
  for (const css of [shared, application, website, products]) assert.doesNotThrow(() => postcss.parse(css));
});
test('website and application both import the same brand tokens', () => {
  for (const css of [application, website]) {
    assert.match(css, /@import "@hospitalityos\/ui\/theme\.css"/);
    for (const token of ['primary', 'primary-light', 'primary-dark', 'navy', 'font']) assert.ok(css.includes(`var(--hos-${token})`));
  }
});
test('product screens cannot introduce an independent colour or serif theme', () => {
  assert.doesNotMatch(products, /#[\da-f]{3,8}\b|\bGeorgia\b|\bserif\b/i);
  const definitions = new Set([...`${shared}\n${application}`.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]));
  for (const match of products.matchAll(/var\((--[\w-]+)\)/g)) assert.ok(definitions.has(match[1]), `Missing theme token ${match[1]}`);
});
test('new private workspaces reuse the existing sidebar layout', () => {
  const source = read('apps/workspace/src/App.tsx');
  for (const route of ['team', 'platform']) {
    const line = source.split('\n').find(line => line.includes(`path="/${route}"`));
    assert.ok(line?.includes('<AppLayout>'), `Missing shared layout: ${route}`);
  }
  const nested = source.slice(source.indexOf('<Route element={<AppLayout />}>'));
  for (const route of ['/mess/today', '/restaurant/today', '/room-service/']) assert.ok(nested.includes(route), `Missing nested product layout: ${route}`);
  assert.match(source, /<ProductBoundary product=\{product\}>/);
});
test('account forms and narrow-screen navigation have shared responsive styles', () => {
  assert.match(products, /\.hos-account\s*\{[^}]*max-width:\s*480px/);
  assert.match(products, /@media\s*\(max-width:\s*768px\)[\s\S]*margin-left:\s*var\(--sidebar-collapsed-width\)/);
  assert.match(products, /prefers-reduced-motion:\s*reduce/);
  assert.match(products, /:focus-visible/);
  assert.match(products, /:has\(\.sidebar\.collapsed\)[^}]*margin-left:\s*var\(--sidebar-collapsed-width\)/);
});

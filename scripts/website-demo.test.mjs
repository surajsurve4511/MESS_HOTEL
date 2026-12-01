/** Website contracts rendered in Node memory; no browser, build, contact or network access. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const root = fileURLToPath(new URL('../apps/website/', import.meta.url));
const require = createRequire(new URL('../apps/website/package.json', import.meta.url));
/** Transpile reviewed website modules only, resolving app aliases without emitting build artifacts. */
function websiteModule(relative, cache = new Map()) {
  const file = resolve(root, relative);
  if (cache.has(file)) return cache.get(file);
  const source = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} }; cache.set(file, module.exports);
  const localRequire = name => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
    const base = name.startsWith('@/') ? resolve(root, name.slice(2)) : resolve(dirname(file), name);
    const target = base.includes('/lib/') ? `${base}.ts` : `${base}.tsx`;
    return websiteModule(target, cache);
  };
  new Function('require', 'module', 'exports', outputText)(localRequire, module, module.exports);
  return module.exports;
}
const render = (file, props) => renderToStaticMarkup(createElement(websiteModule(file).default, props));
const { publicAppUrl, publicEmail, publicHttpsUrl } = websiteModule('lib/publicContact.ts');
const { productPresentation } = websiteModule('lib/productPresentation.ts');
const { demoReducer, demoTabTarget, demoView, demoStories, initialDemoState, messDemoAmounts } = websiteModule('lib/demoContent.ts');

test('public contact accepts real email but rejects headers and placeholders', () => {
  assert.equal(publicEmail('survecompany@gmail.com'), 'survecompany@gmail.com');
  for (const value of ['', undefined, 'demo@example.com', 'a@b.com?bcc=other', 'a@b.com\r\nBcc: other', 'two@b.com,other@b.com']) assert.equal(publicEmail(value), '');
});
test('external contact links require HTTPS without embedded credentials', () => {
  assert.equal(publicHttpsUrl('https://cal.com/business/demo'), 'https://cal.com/business/demo');
  for (const value of ['', undefined, 'javascript:alert(1)', 'http://calendar.test', '//calendar.test', 'https://user:password@calendar.test']) assert.equal(publicHttpsUrl(value), '');
});
test('development has a local default, while production requires an explicit non-local HTTPS origin', () => {
  assert.equal(publicAppUrl(undefined, false), 'http://localhost:5173');
  assert.equal(publicAppUrl('https://app.example.com/', true), 'https://app.example.com');
  for (const value of [undefined, '', 'http://app.example.com', 'https://localhost:5173', 'https://127.0.0.2', 'https://[::1]', 'https://test.localhost']) {
    assert.throws(() => publicAppUrl(value, true), /NEXT_PUBLIC_APP_URL/);
  }
});
test('workspace origin excludes credentials, query injection and unsupported subpaths', () => {
  for (const value of ['javascript:alert(1)', 'https://user:secret@app.example.com', 'https://app.example.com?token=x', 'https://app.example.com/#login', 'https://app.example.com/app']) {
    assert.throws(() => publicAppUrl(value, false), /NEXT_PUBLIC_APP_URL/);
  }
});
test('every product has a distinct route, workflow and explicit limitation', () => {
  assert.equal(new Set(productPresentation.map(product => product.href)).size, 3);
  assert.deepEqual(productPresentation.map(product => product.id), ['mess', 'restaurant', 'room_service']);
  for (const product of productPresentation) {
    const html = render('app/components/ProductDetails.tsx', { id: product.id });
    assert.ok(html.includes(product.name)); assert.ok(html.includes(product.limits));
    assert.ok(html.includes('A demonstration is not production acceptance'));
  }
});
test('the homepage no longer mounts speculative stats, testimonials or all-feature previews', () => {
  const source = readFileSync(resolve(root, 'app/page.tsx'), 'utf8');
  assert.doesNotMatch(source, /TrustedBy|Stats|Testimonials|ComparisonTable|ProductShowcase|EarlyAccess/);
});
test('pricing renders no unsupported free-forever, unlimited, deletion or SLA commitments', () => {
  const html = render('app/pricing/page.tsx');
  assert.ok(html.includes('Paid launch is pending acceptance'));
  assert.doesNotMatch(html, /Free forever|SLA guarantee|₹2,999|30 days.*removed|Start 14-Day Trial/i);
});
test('contact opens the approved email channel and does not fake delivery or collect PII', () => {
  const html = render('app/contact/page.tsx');
  assert.ok(html.includes('mailto:survecompany@gmail.com'));
  assert.ok(html.includes('Nothing is sent or booked until'));
  assert.doesNotMatch(html, /<form|Message Sent!|98765 43210|<iframe/);
  assert.doesNotMatch(readFileSync(resolve(root, 'app/contact/page.tsx'), 'utf8'), /console\.log|setSubmitted/);
});
test('owner-authorized policies contain substantive rules and the supplied seller identity', () => {
  for (const route of ['privacy', 'terms', 'refund', 'cookies']) {
    const html = render(`app/${route}/page.tsx`);
    assert.ok(html.includes('SURVE COMPANY'));
    assert.ok(html.includes('Shivaji Nagar, Pune'));
    assert.ok(html.includes('Contact and complaints'));
    assert.ok(html.length > 5000);
    assert.ok(!html.includes('Pending owner and qualified review'));
    assert.doesNotMatch(html, /90 days|30 days|convert to paid|all payments are non-refundable|courts in Bangalore/);
  }
});
test('missing or invalid contact configuration shows an honest fallback', () => {
  const names = ['NEXT_PUBLIC_SUPPORT_EMAIL', 'NEXT_PUBLIC_CALCOM_URL', 'NEXT_PUBLIC_TELEGRAM_URL'];
  const saved = names.map(name => process.env[name]);
  try {
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = 'demo@example.com';
    process.env.NEXT_PUBLIC_CALCOM_URL = 'javascript:alert(1)';
    process.env.NEXT_PUBLIC_TELEGRAM_URL = '';
    const html = render('app/contact/page.tsx');
    assert.ok(html.includes('Online enquiries are not configured yet'));
    assert.doesNotMatch(html, /mailto:|Message Sent!|href="javascript:/);
  } finally {
    names.forEach((name, index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index]; });
  }
});
test('walkthrough navigation clamps steps and resets when switching products', () => {
  assert.deepEqual(demoReducer(initialDemoState, { type: 'previous' }), initialDemoState);
  assert.equal(demoReducer(initialDemoState, { type: 'chapter', chapter: 999 }).chapter, 3);
  assert.equal(demoReducer(initialDemoState, { type: 'chapter', chapter: NaN }).chapter, 0);
  assert.equal(demoReducer(initialDemoState, { type: 'chapter', chapter: -10 }).chapter, 0);
  const end = { product: 'mess', chapter: 3 };
  assert.deepEqual(demoReducer(end, { type: 'next' }), end);
  assert.deepEqual(demoReducer(end, { type: 'restart' }), initialDemoState);
  assert.deepEqual(demoReducer(end, { type: 'product', product: 'room_service' }), { product: 'room_service', chapter: 0 });
});
test('product keyboard navigation wraps, supports Home/End and leaves other keys alone', () => {
  assert.equal(demoTabTarget('mess', 'ArrowLeft'), 'room_service');
  assert.equal(demoTabTarget('room_service', 'ArrowRight'), 'mess');
  assert.equal(demoTabTarget('mess', 'ArrowRight'), 'restaurant');
  assert.equal(demoTabTarget('restaurant', 'Home'), 'mess');
  assert.equal(demoTabTarget('restaurant', 'End'), 'room_service');
  for (const key of ['Tab', 'Enter', ' ', 'constructor', 'toString']) assert.equal(demoTabTarget('mess', key), null);
});
test('synthetic receipts and later renewal never fabricate collection or negative debt', () => {
  for (let chapter = 0; chapter < 4; chapter++) {
    const amounts = messDemoAmounts(chapter);
    assert.equal(amounts.billedPaise, amounts.paidPaise + amounts.duePaise);
    assert.ok(amounts.duePaise >= 0);
    assert.equal(amounts.renewalDuePaise, chapter === 3 ? 300000 : 0);
  }
  assert.equal(messDemoAmounts(1).duePaise, 200000);
  assert.equal(messDemoAmounts(2).paidPaise, 300000);
});
test('every product chapter renders sample disclosure, its own story and bounded navigation', () => {
  const { DemoPresentation } = websiteModule('app/components/DemoWalkthrough.tsx');
  for (const product of Object.keys(demoStories)) for (let chapter = 0; chapter < 4; chapter++) {
    const html = renderToStaticMarkup(createElement(DemoPresentation, { state: { product, chapter }, dispatch: () => {} }));
    assert.ok(html.includes(demoStories[product].chapters[chapter].title));
    assert.ok(html.includes('Read-only presentation'));
    assert.ok(html.includes('Illustrative sample data'));
    assert.ok(html.includes(`aria-labelledby="demo-tab-${product}"`));
    assert.ok(html.includes('role="tablist"')); assert.ok(html.includes('role="tabpanel"'));
    assert.ok(html.includes(chapter === 3 ? 'Discuss my business' : 'Next chapter'));
    if (product !== 'mess') assert.ok(html.includes('Product preview'));
  }
});
test('restaurant and hotel stories never display a collected payment', () => {
  for (const product of ['restaurant', 'room_service']) for (let chapter = 0; chapter < 4; chapter++) {
    const view = demoView({ product, chapter });
    assert.equal(view.metrics.find(metric => metric.label === 'Collected').value, '₹0');
    assert.equal(view.rows.length, chapter === 0 ? 0 : 2);
  }
});
test('demo source has no authentication bypass, persistence or business API calls', () => {
  for (const file of ['app/components/DemoWalkthrough.tsx', 'lib/demoContent.ts']) {
    assert.doesNotMatch(readFileSync(resolve(root, file), 'utf8'), /\bfetch\s*\(|localStorage|sessionStorage|supabase|platformRequest/);
  }
  const html = render('app/demo/page.tsx');
  assert.ok(html.includes('One working day. A clearer way to run it.'));
  assert.ok(render('app/components/Hero.tsx').includes('href="/demo"'));
});
test('demo stylesheet parses and includes narrow-screen and keyboard accommodations', () => {
  const css = readFileSync(resolve(root, 'app/demo.css'), 'utf8');
  assert.doesNotThrow(() => require('postcss').parse(css));
  assert.match(css, /max-width: 600px/); assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
});

/** Coverage-selection regressions. Codex, 2026-10-31. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { hostedTestScope } from './hosted-test-scope.mjs';
test('core remains explicit and all includes other implemented products', () => {
  const core = hostedTestScope([]), all = hostedTestScope(['--scope=all', '--list']);
  assert.equal(core.scope, 'core');
  assert.deepEqual(all.args, ['--list']);
  for (const title of ['@write restaurant order', '@write inventory:', '@write room service:', '@read finance:']) {
    assert.equal(new RegExp(core.selection).test(title), false);
    assert.equal(new RegExp(all.selection).test(title), true);
  }
});
test('unknown and conflicting scopes fail rather than reduce coverage', () => {
  assert.throws(() => hostedTestScope(['--scope=unknown']));
  assert.throws(() => hostedTestScope(['--scope=all', '--scope=core']));
});

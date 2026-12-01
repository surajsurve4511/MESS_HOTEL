import test from 'node:test';
import assert from 'node:assert/strict';
import { RequestBudget } from '../tests/business/request-budget.ts';

test('global budget waits before a journey and resumes after the server reset', () => {
  const budget = new RequestBudget();
  assert.equal(budget.delay(1000), 0);
  budget.observe({ 'ratelimit-limit': '1000', 'ratelimit-remaining': '300', 'ratelimit-reset': '60' }, 1000);
  assert.equal(budget.delay(1000), 61000);
  budget.observe({ 'ratelimit-limit': '20', 'ratelimit-remaining': '19', 'ratelimit-reset': '900' }, 1000);
  assert.equal(budget.delay(1000), 61000);
  assert.equal(budget.delay(62000), 0);
  budget.observe({ 'ratelimit-limit': '1000', 'ratelimit-remaining': '999', 'ratelimit-reset': '900' }, 62000);
  assert.equal(budget.delay(62000), 0);
});

test('out-of-order responses cannot restore spent allowance; malformed headers are ignored', () => {
  const budget = new RequestBudget();
  const headers = { 'ratelimit-limit': '1000', 'ratelimit-remaining': '100', 'ratelimit-reset': '60' };
  budget.observe(headers, 1000);
  budget.observe({ ...headers, 'ratelimit-remaining': '800' }, 1000);
  budget.observe({ ...headers, 'ratelimit-reset': 'nonsense' }, 1000);
  assert.equal(budget.delay(1000), 61000);
});

test('server restart replaces the old allowance and ignores late responses from its window', () => {
  const budget = new RequestBudget();
  budget.observe({ 'ratelimit-limit': '1000', 'ratelimit-remaining': '100', 'ratelimit-reset': '60' }, 1000);
  budget.observe({ 'ratelimit-limit': '1000', 'ratelimit-remaining': '999', 'ratelimit-reset': '900' }, 2000);
  budget.observe({ 'ratelimit-limit': '1000', 'ratelimit-remaining': '99', 'ratelimit-reset': '59' }, 2000);
  assert.equal(budget.delay(2000), 0);
});

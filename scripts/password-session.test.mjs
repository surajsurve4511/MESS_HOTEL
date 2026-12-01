/** Mocked recovery-session regressions; no browser, emails or database. Codex, 2026-10-02. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { watchPasswordSession } from '../apps/workspace/src/platform/identity/lib/passwordSession.ts';

const flush = () => new Promise(resolve => setImmediate(resolve));
function client(result) {
  let listener;
  let unsubscribed = false;
  return {
    getUser: async () => result,
    onAuthStateChange: callback => { listener = callback; return { data: { subscription: { unsubscribe: () => { unsubscribed = true; } } } }; },
    emit: (event, session) => listener(event, session),
    isUnsubscribed: () => unsubscribed,
  };
}
test('restored verified session enables save even if recovery event happened before mount', async () => {
  const states = []; const auth = client({ data: { user: { id: 'test-user' } }, error: null });
  const stop = watchPasswordSession(auth, state => states.push(state));
  await flush(); assert.equal(states.at(-1), 'ready'); stop();
});
test('missing or rejected identity never enables save', async () => {
  for (const result of [{ data: { user: null }, error: null }, { data: { user: { id: 'test-user' } }, error: { status: 401 } }, { data: { user: null }, error: { name: 'AuthSessionMissingError' } }]) {
    const states = []; const stop = watchPasswordSession(client(result), state => states.push(state));
    await flush(); assert.equal(states.at(-1), 'unavailable'); assert.ok(!states.includes('ready')); stop();
  }
});
test('network failure disables save', async () => {
  const auth = client(null); auth.getUser = async () => { throw new Error('offline'); };
  const states = []; const stop = watchPasswordSession(auth, state => states.push(state));
  await flush(); assert.equal(states.at(-1), 'error'); stop();
});
test('provider outage is retryable without claiming the reset link expired', async () => {
  const states = []; const stop = watchPasswordSession(client({ data: { user: null }, error: { status: 503 } }), state => states.push(state));
  await flush(); assert.equal(states.at(-1), 'error'); assert.ok(!states.includes('ready')); stop();
});
test('account change invalidates a ready form synchronously', async () => {
  const auth = client({ data: { user: { id: 'account-a' } }, error: null }); const states = [];
  const stop = watchPasswordSession(auth, state => states.push(state)); await flush();
  assert.equal(states.at(-1), 'ready');
  auth.emit('SIGNED_IN', { user: { id: 'account-b' } });
  assert.equal(states.at(-1), 'checking');
  await flush(); assert.equal(states.at(-1), 'unavailable'); stop();
});
test('old identity completion cannot enable save between an event and its deferred check', async () => {
  for (const event of ['INITIAL_SESSION', 'PASSWORD_RECOVERY', 'SIGNED_IN', 'TOKEN_REFRESHED']) {
    let finish; let calls = 0; const auth = client(null); const states = [];
    auth.getUser = () => ++calls === 1 ? new Promise(resolve => { finish = resolve; }) : new Promise(() => {});
    const stop = watchPasswordSession(auth, state => states.push(state));
    // Queue the old promise continuation before the event queues its new verification.
    finish({ data: { user: { id: 'account-a' } }, error: null });
    auth.emit(event, { user: { id: 'account-b' } });
    await flush(); assert.ok(!states.includes('ready'), event); stop();
  }
});
test('signout cancels already queued recovery verification', async () => {
  let calls = 0; const auth = client({ data: { user: null }, error: null });
  auth.getUser = async () => { calls++; return { data: { user: null }, error: null }; };
  const states = []; const stop = watchPasswordSession(auth, state => states.push(state)); await flush();
  auth.emit('PASSWORD_RECOVERY', { user: { id: 'account-a' } }); auth.emit('SIGNED_OUT');
  await flush(); assert.equal(calls, 1); assert.equal(states.at(-1), 'unavailable'); stop();
});
test('rapid events only verify the latest actor', async () => {
  const auth = client({ data: { user: { id: 'account-b' } }, error: null }); const states = [];
  const stop = watchPasswordSession(auth, state => states.push(state)); await flush();
  let calls = 0;
  auth.getUser = async () => { calls++; return { data: { user: { id: 'account-b' } }, error: null }; };
  auth.emit('SIGNED_IN', { user: { id: 'account-a' } }); auth.emit('SIGNED_IN', { user: { id: 'account-b' } });
  await flush(); assert.equal(calls, 1); assert.equal(states.at(-1), 'ready'); stop();
});
test('a sessionless event denies save without trusting a stale identity response', async () => {
  const auth = client({ data: { user: { id: 'account-a' } }, error: null }); const states = [];
  const stop = watchPasswordSession(auth, state => states.push(state)); await flush();
  auth.emit('INITIAL_SESSION', null);
  assert.equal(states.at(-1), 'unavailable'); await flush(); assert.equal(states.at(-1), 'unavailable'); stop();
});
test('an event during listener registration retains its actor binding', async () => {
  const auth = client({ data: { user: { id: 'account-a' } }, error: null }); const states = [];
  auth.onAuthStateChange = callback => {
    callback('INITIAL_SESSION', { user: { id: 'account-b' } });
    return { data: { subscription: { unsubscribe() {} } } };
  };
  const stop = watchPasswordSession(auth, state => states.push(state));
  await flush(); assert.equal(states.at(-1), 'unavailable'); assert.ok(!states.includes('ready')); stop();
});
test('recovery callback verifies outside the callback and supports a later valid session', async () => {
  const auth = client({ data: { user: null }, error: null }); const states = [];
  const stop = watchPasswordSession(auth, state => states.push(state)); await flush();
  let insideCallback = true;
  auth.getUser = async () => { assert.equal(insideCallback, false); return { data: { user: { id: 'test-user' } }, error: null }; };
  auth.emit('PASSWORD_RECOVERY'); insideCallback = false;
  await flush(); assert.equal(states.at(-1), 'ready'); stop();
});
test('signout and cleanup invalidate pending verification results', async () => {
  for (const action of ['signout', 'cleanup']) {
    const auth = client(null); let finish;
    auth.getUser = () => new Promise(resolve => { finish = resolve; });
    const states = []; const stop = watchPasswordSession(auth, state => states.push(state));
    if (action === 'signout') auth.emit('SIGNED_OUT'); else stop();
    finish({ data: { user: { id: 'test-user' } }, error: null }); await flush();
    assert.ok(!states.includes('ready')); stop(); assert.equal(auth.isUnsubscribed(), true);
  }
});

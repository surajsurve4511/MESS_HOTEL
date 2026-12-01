import test from 'node:test';
import assert from 'node:assert/strict';
import { totp } from './browser-totp.mjs';
// Published RFC 6238 Appendix B SHA-1 vectors; this is a synthetic public test key.
for (const [seconds, expected] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']]) {
  test(`TOTP matches RFC 6238 at ${seconds}`, () => {
    assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', seconds, 8), expected);
  });
}
test('invalid enrollment key fails without exposing its contents', () => {
  assert.throws(() => totp('invalid private key!'), /^Error: Invalid test authenticator secret\.$/);
});

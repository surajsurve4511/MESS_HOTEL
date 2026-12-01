import { createHmac } from 'node:crypto';

/** Local test authenticator, RFC 6238 (https://www.rfc-editor.org/rfc/rfc6238). */
export function totp(secret, seconds = Math.floor(Date.now() / 1000), digits = 6) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.toUpperCase().replace(/=+$/, '');
  if (!/^[A-Z2-7]+$/.test(clean)) throw new Error('Invalid test authenticator secret.');
  let bits = '';
  for (const letter of clean) bits += alphabet.indexOf(letter).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(seconds / 30)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).toString().padStart(digits, '0');
}

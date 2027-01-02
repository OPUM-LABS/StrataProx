// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash, randomBytes } from 'node:crypto';

/**
 * SHA-512 crypt (`$6$`), as `mkpasswd --method=sha-512` makes it: what the Proxmox VE installer
 * writes to /etc/shadow as `root-password-hashed`. Ulrich Drepper's specification, 5000 rounds.
 */

const ALPHABET = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ROUNDS = 5000;

const sha512 = (parts: Buffer[]) => {
  const h = createHash('sha512');
  for (const p of parts) h.update(p);
  return h.digest();
};

/** `length` bytes of `digest` repeated. */
const repeat = (digest: Buffer, length: number) =>
  Buffer.concat(Array.from({ length: Math.ceil(length / 64) }, () => digest)).subarray(0, length);

/** The order in which the specification writes the 64 bytes, three at a time. */
const ORDER = [
  [0, 21, 42], [22, 43, 1], [44, 2, 23], [3, 24, 45], [25, 46, 4], [47, 5, 26], [6, 27, 48],
  [28, 49, 7], [50, 8, 29], [9, 30, 51], [31, 52, 10], [53, 11, 32], [12, 33, 54], [34, 55, 13],
  [56, 14, 35], [15, 36, 57], [37, 58, 16], [59, 17, 38], [18, 39, 60], [40, 61, 19],
  [62, 20, 41],
] as const; // prettier-ignore

function encode(bytes: Buffer): string {
  let out = '';
  const put = (value: number, chars: number) => {
    for (let i = 0; i < chars; i++, value >>= 6) out += ALPHABET[value & 63];
  };
  for (const [a, b, c] of ORDER) put((bytes[a]! << 16) | (bytes[b]! << 8) | bytes[c]!, 4);
  put(bytes[63]!, 2);
  return out;
}

export function sha512Crypt(password: string, salt = randomSalt()): string {
  const key = Buffer.from(password, 'utf8');
  const s = Buffer.from(salt.slice(0, 16), 'utf8');
  const b = sha512([key, s, key]);
  const a = createHash('sha512').update(key).update(s).update(repeat(b, key.length));
  for (let n = key.length; n > 0; n >>= 1) a.update(n & 1 ? b : key);
  let digest = a.digest();
  const p = repeat(sha512(Array.from({ length: key.length }, () => key)), key.length);
  const ds = repeat(sha512(Array.from({ length: 16 + digest[0]! }, () => s)), s.length);
  for (let i = 0; i < ROUNDS; i++) {
    const c = createHash('sha512');
    c.update(i & 1 ? p : digest);
    if (i % 3) c.update(ds);
    if (i % 7) c.update(p);
    c.update(i & 1 ? digest : p);
    digest = c.digest();
  }
  return `$6$${s.toString('utf8')}$${encode(digest)}`;
}

function randomSalt(): string {
  return [...randomBytes(16)].map((b) => ALPHABET[b & 63]).join('');
}

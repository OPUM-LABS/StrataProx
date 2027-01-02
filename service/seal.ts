// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
  scrypt,
} from 'node:crypto';

/**
 * The deploy key: made here and kept only encrypted with the passphrase of the deployment
 * (PLAN.md v2.0, decision (c)). Decrypted it goes to an SSH agent, never to a file.
 */

export interface Sealed {
  salt: string;
  iv: string;
  tag: string;
  data: string;
}

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const from = (s: string) => Buffer.from(s, 'base64');

const derive = (passphrase: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      passphrase.normalize('NFKC'),
      salt,
      32,
      { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
      (e, key) => (e ? reject(e) : resolve(key)),
    ),
  );

export async function seal(text: string, passphrase: string): Promise<Sealed> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await derive(passphrase, salt), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return { salt: b64(salt), iv: b64(iv), tag: b64(cipher.getAuthTag()), data: b64(data) };
}

/** null = wrong passphrase. */
export async function unseal(sealed: Sealed, passphrase: string): Promise<string | null> {
  const key = await derive(passphrase, from(sealed.salt));
  const decipher = createDecipheriv('aes-256-gcm', key, from(sealed.iv), { authTagLength: 16 });
  decipher.setAuthTag(from(sealed.tag));
  try {
    return Buffer.concat([decipher.update(from(sealed.data)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

const field = (b: Uint8Array | string) => {
  const data = Buffer.from(b as string);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, data]);
};
const number = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** A new ed25519 key in the format of OpenSSH, which Node cannot write itself. */
export function newSshKey(): { publicKey: string; privateKey: string } {
  const { privateKey } = generateKeyPairSync('ed25519');
  const jwk = createPrivateKey(privateKey.export({ type: 'pkcs8', format: 'pem' })).export({
    format: 'jwk',
  });
  const pub = Buffer.from(jwk.x!, 'base64url');
  const seed = Buffer.from(jwk.d!, 'base64url');
  const blob = Buffer.concat([field('ssh-ed25519'), field(pub)]);
  const check = randomBytes(4);
  let inner = Buffer.concat([
    ...[check, check, field('ssh-ed25519'), field(pub)],
    ...[field(Buffer.concat([seed, pub])), field('strataprox-deploy')],
  ]);
  for (let i = 1; inner.length % 8 !== 0; i++) inner = Buffer.concat([inner, Buffer.from([i])]);
  const all = Buffer.concat([
    ...[Buffer.from('openssh-key-v1\0'), field('none'), field('none'), field('')],
    ...[number(1), field(blob), field(inner)],
  ]);
  const lines = b64(all).match(/.{1,70}/g)!;
  return {
    publicKey: `ssh-ed25519 ${b64(blob)}`,
    privateKey: [
      '-----BEGIN OPENSSH PRIVATE KEY-----',
      ...lines,
      '-----END OPENSSH PRIVATE KEY-----',
      '',
    ].join('\n'),
  };
}

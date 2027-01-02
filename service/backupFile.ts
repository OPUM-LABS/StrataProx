// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
} from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import type { BackupKind, BackupPart } from '../src/lib/backupTypes.ts';
import { seal, unseal, type Sealed } from './seal.ts';
import { ServiceError } from './servers.ts';

/**
 * One backup of StrataProx as one encrypted file.
 *
 * The nightly backup runs without anybody there, so it cannot ask for the passphrase, and keeping
 * it would open every backup to whoever has the data folder. So it is only used once, to seal a
 * private key; the backups are made for the public one. The sealed key is in every file, which
 * therefore needs nothing but the passphrase, also on another computer.
 *
 * A first line, the header as JSON, then pieces of at most 1 MB, each with its length and
 * encrypted with AES-256-GCM. The header counts for each piece, and the last one says that it is
 * the last: nothing can be cut off, swapped or changed without being noticed. Inside, compressed:
 * for each file its name and size, then its bytes.
 */

const MAGIC = 'STRATAPROX-BACKUP 1\n';
const PIECE = 1024 * 1024;
const TAG = 16;
const MAX_HEADER = 64 * 1024;
/** One file of the data folder; a project has 20 MB at most, a read 64. */
const MAX_ENTRY = 200 * 1024 * 1024;

export interface BackupKey {
  id: string;
  since: string;
  /** X25519, base64 of the DER. */
  public: string;
  sealed: Sealed;
}
export interface BackupHeader {
  id: string;
  at: string;
  kind: BackupKind;
  build: string;
  /** Of the data folder (dataFormat.ts): a StrataProx that is too old must not open it. */
  format: number;
  parts: BackupPart[];
  some?: true;
  key: BackupKey;
  /** Used for this file only. */
  once: string;
}
export interface Entry {
  path: string;
  data: Buffer;
}

const b64 = (k: KeyObject) =>
  (k.type === 'private'
    ? k.export({ type: 'pkcs8', format: 'der' })
    : k.export({ type: 'spki', format: 'der' })
  ).toString('base64');
const publicOf = (text: string) =>
  createPublicKey({ key: Buffer.from(text, 'base64'), type: 'spki', format: 'der' });

/** A new pair of keys, its private one sealed with the passphrase. */
export async function newBackupKey(passphrase: string, now: Date): Promise<BackupKey> {
  const { privateKey, publicKey } = generateKeyPairSync('x25519');
  const open = b64(publicKey);
  return {
    id: createHash('sha256').update(open).digest('hex').slice(0, 16),
    since: now.toISOString(),
    public: open,
    sealed: await seal(b64(privateKey), passphrase),
  };
}

const contentKey = (secret: Buffer, once: string, to: string) =>
  Buffer.from(hkdfSync('sha256', secret, `${once} ${to}`, 'strataprox backup 1', 32));

/** The private key of all backups made with a passphrase; null = a wrong one. */
export const openedKey = (key: BackupKey, passphrase: string): Promise<string | null> =>
  unseal(key.sealed, passphrase);

/** The key of one file, from the passphrase; null = a wrong one. */
export async function keyFrom(header: BackupHeader, passphrase: string): Promise<Buffer | null> {
  const text = await openedKey(header.key, passphrase);
  return text === null ? null : keyWith(header, text);
}
export function keyWith(header: BackupHeader, text: string): Buffer {
  const privateKey = createPrivateKey({
    key: Buffer.from(text, 'base64'),
    type: 'pkcs8',
    format: 'der',
  });
  const secret = diffieHellman({ privateKey, publicKey: publicOf(header.once) });
  return contentKey(secret, header.once, header.key.public);
}

const nonce = (n: number, last: boolean) => {
  const b = Buffer.alloc(12);
  b[0] = last ? 1 : 0;
  b.writeUInt32BE(n, 8);
  return b;
};
const length = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** `after` hears the name and the SHA-256 of everything that went in. */
async function* packed(
  entries: Iterable<Entry> | AsyncIterable<Entry>,
  after: (path: string, sha: string) => void,
): AsyncGenerator<Buffer> {
  for await (const { path, data } of entries) {
    const head = Buffer.from(JSON.stringify({ path, size: data.length }));
    yield length(head.length);
    yield head;
    if (data.length > 0) yield data;
    after(path, createHash('sha256').update(data).digest('hex'));
  }
  yield length(0);
}

/**
 * The bytes of a new backup. `key` opens it again as long as this process has it: only so can a
 * nightly one be read back and compared, as nobody is there to enter the passphrase.
 */
export function sealBackup(
  about: Omit<BackupHeader, 'once'>,
  entries: Iterable<Entry> | AsyncIterable<Entry>,
): { bytes: AsyncGenerator<Buffer>; key: Buffer; sums: Map<string, string> } {
  const { privateKey, publicKey } = generateKeyPairSync('x25519');
  const once = b64(publicKey);
  const header: BackupHeader = { ...about, once };
  const secret = diffieHellman({ privateKey, publicKey: publicOf(about.key.public) });
  const key = contentKey(secret, once, about.key.public);
  const sums = new Map<string, string>();
  const line = Buffer.from(`${MAGIC}${JSON.stringify(header)}\n`);
  const bound = createHash('sha256').update(line).digest();
  const piece = (data: Buffer, n: number, last: boolean) => {
    const c = createCipheriv('aes-256-gcm', key, nonce(n, last));
    c.setAAD(bound);
    const body = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
    return Buffer.concat([length(body.length), body]);
  };
  async function* bytes() {
    yield line;
    const source = Readable.from(
      packed(entries, (path, sha) => sums.set(path, sha)),
      { objectMode: false },
    );
    const gzip = createGzip({ chunkSize: 256 * 1024 });
    source.on('error', (e) => gzip.destroy(e));
    source.pipe(gzip);
    let held: Buffer = Buffer.alloc(0);
    let n = 0;
    for await (const chunk of gzip as AsyncIterable<Buffer>) {
      held = held.length ? Buffer.concat([held, chunk]) : chunk;
      // One stays back: only at the end is it known which is the last.
      while (held.length > PIECE) {
        yield piece(held.subarray(0, PIECE), n++, false);
        held = held.subarray(PIECE);
      }
    }
    yield piece(held, n, true);
  }
  return { bytes: bytes(), key, sums };
}

const isHeader = (v: unknown): v is BackupHeader => {
  const h = v as BackupHeader | null;
  return (
    !!h &&
    typeof h === 'object' &&
    typeof h.at === 'string' &&
    !Number.isNaN(Date.parse(h.at)) &&
    typeof h.kind === 'string' &&
    typeof h.once === 'string' &&
    Number.isInteger(h.format) &&
    Array.isArray(h.parts) &&
    typeof h.key?.public === 'string' &&
    typeof h.key.id === 'string' &&
    typeof h.key.since === 'string' &&
    typeof h.key.sealed?.data === 'string'
  );
};

/** What the first line says, which everybody can read; null = this is no backup. */
export async function headerOf(
  path: string,
): Promise<{ header: BackupHeader; line: Buffer } | null> {
  const file = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(MAX_HEADER), 0, MAX_HEADER, 0);
    const start = buffer.subarray(0, bytesRead);
    if (start.toString('latin1', 0, MAGIC.length) !== MAGIC) return null;
    const end = start.indexOf(10, MAGIC.length);
    if (end < 0) return null;
    const header: unknown = JSON.parse(start.toString('utf8', MAGIC.length, end));
    return isHeader(header) ? { header, line: Buffer.from(start.subarray(0, end + 1)) } : null;
  } catch {
    return null;
  } finally {
    await file.close();
  }
}

const broken = () => new ServiceError('backupDamaged');

/** Takes exactly as many bytes as asked for out of a stream. */
class Taker {
  private readonly from: AsyncIterator<Buffer>;
  private held: Buffer = Buffer.alloc(0);
  constructor(source: AsyncIterable<Buffer>) {
    this.from = source[Symbol.asyncIterator]();
  }
  /** null = it ended right before. */
  async take(size: number): Promise<Buffer | null> {
    const parts = [this.held];
    let have = this.held.length;
    while (have < size) {
      const next = await this.from.next();
      if (next.done) {
        if (have === 0) return null;
        throw broken();
      }
      parts.push(next.value);
      have += next.value.length;
    }
    const all = parts.length === 1 ? parts[0]! : Buffer.concat(parts, have);
    this.held = all.subarray(size);
    return all.subarray(0, size);
  }
}

async function* opened(path: string, line: Buffer, key: Buffer): AsyncGenerator<Buffer> {
  const bound = createHash('sha256').update(line).digest();
  const from = new Taker(createReadStream(path, { start: line.length }) as AsyncIterable<Buffer>);
  for (let n = 0, last = false; ; n++) {
    const size = await from.take(4);
    if (!size) {
      if (last) return;
      throw broken();
    }
    // Something after the end.
    if (last) throw broken();
    const want = size.readUInt32BE();
    if (want < TAG || want > PIECE + TAG) throw broken();
    const body = await from.take(want);
    if (!body) throw broken();
    const data = body.subarray(0, -TAG);
    const plain = (end: boolean) => {
      const d = createDecipheriv('aes-256-gcm', key, nonce(n, end), { authTagLength: TAG });
      d.setAAD(bound);
      d.setAuthTag(body.subarray(-TAG));
      try {
        return Buffer.concat([d.update(data), d.final()]);
      } catch {
        return null;
      }
    };
    let out = plain(false);
    if (!out) {
      out = plain(true);
      last = true;
    }
    if (!out) throw broken();
    yield out;
  }
}

/** Names inside: relative, without a way out of the folder they are written to. */
const PATH = /^[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*){0,6}$/;

/** Everything in a backup, one file after the other. Throws `backupDamaged` where it is not whole. */
export async function* entriesOf(path: string, line: Buffer, key: Buffer): AsyncGenerator<Entry> {
  const source = Readable.from(opened(path, line, key), { objectMode: false });
  const gunzip = createGunzip();
  source.on('error', (e) => gunzip.destroy(e));
  source.pipe(gunzip);
  try {
    const from = new Taker(gunzip as AsyncIterable<Buffer>);
    for (;;) {
      const size = (await from.take(4))?.readUInt32BE();
      if (size === undefined || size > 4096) throw broken();
      if (size === 0) {
        // Up to the very end, so that a file cut off after the last entry is noticed too.
        if (await from.take(1)) throw broken();
        return;
      }
      const head = JSON.parse((await from.take(size))!.toString('utf8')) as Entry & {
        size: number;
      };
      if (typeof head.path !== 'string' || !PATH.test(head.path)) throw broken();
      if (!Number.isInteger(head.size) || head.size < 0 || head.size > MAX_ENTRY) throw broken();
      const data = head.size === 0 ? Buffer.alloc(0) : await from.take(head.size);
      if (!data) throw broken();
      yield { path: head.path, data };
    }
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    // Of the decompression, or a header inside that is no JSON.
    throw broken();
  } finally {
    source.destroy();
    gunzip.destroy();
  }
}

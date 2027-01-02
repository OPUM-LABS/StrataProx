// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash, randomBytes } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  entriesOf,
  headerOf,
  keyWith,
  openedKey,
  sealBackup,
  type BackupKey,
} from './backupFile.ts';
import type { Wanted } from './backupParts.ts';
import { DATA_FORMAT } from './dataFormat.ts';
import type { FileStore, KeptFile } from './fileStore.ts';
import { hasRoom } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The files of customers in the backup of StrataProx. A nightly backup with all of them would be
 * large every night, so each file goes once, encrypted, into the folder `files` beside the backups
 * and stays there; a nightly backup only says which there are. One that somebody makes by hand has
 * them inside: it is taken along to another computer.
 *
 * The name has the ID of the key it is encrypted for: with a new passphrase all are made again, and
 * the older ones stay as long as a backup with the older passphrase does.
 */

export const FILES_FOLDER = 'files';
const NAME = /^([0-9a-f]{16})-([0-9a-f]{16})\.spxfile$/;
const PART = /^\.[0-9a-f]+\.part$/;
const nameOf = (id: string, key: BackupKey) => `${id}-${key.id}.spxfile`;

/** What a backup says about them, and with `whole` the files themselves. */
export function fileEntries(
  files: FileStore,
  whole: boolean,
  only: ReadonlySet<string> | null,
): Wanted[] {
  return files
    .list((f) => !only || (f.project !== undefined && only.has(f.project)))
    .flatMap((f): Wanted[] => [
      { path: `files/${f.id}.json`, data: Buffer.from(`${JSON.stringify(f)}\n`) },
      ...(whole ? [{ path: `files/${f.id}`, from: files.path(f.id) }] : []),
    ]);
}

export class FileBackup {
  private readonly folder: () => string;
  private readonly files: FileStore;
  constructor(files: FileStore, folder: () => string) {
    this.files = files;
    this.folder = folder;
  }

  get dir(): string {
    return join(this.folder(), FILES_FOLDER);
  }
  names(): string[] {
    try {
      return readdirSync(this.dir).filter((n) => NAME.test(n));
    } catch {
      return [];
    }
  }
  /** How many of today's files are there for this key. */
  standing(key: BackupKey | null) {
    const there = new Set(this.names());
    const list = this.files.list();
    return {
      count: list.length,
      size: list.reduce((n, f) => n + f.size, 0),
      kept: key ? list.filter((f) => there.has(nameOf(f.id, key))).length : 0,
    };
  }

  /**
   * Adds what is missing. `gone` = since when a name is no longer needed, by day; what was gone for
   * longer than the oldest nightly backup reaches back is deleted. The new `gone`.
   */
  async bring(
    key: BackupKey,
    gone: Record<string, string>,
    today: string,
    build: string,
    reach: number,
  ): Promise<Record<string, string>> {
    if (this.files.folder() === 'missing') throw new ServiceError('filesFolder');
    const list = this.files.list();
    if (list.length === 0 && this.names().length === 0) return {};
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    for (const n of readdirSync(this.dir)) if (PART.test(n)) rmSync(join(this.dir, n), { force: true }); // prettier-ignore
    for (const f of list)
      if (!existsSync(join(this.dir, nameOf(f.id, key)))) await this.one(f, key, build);
    const needed = new Set(list.map((f) => nameOf(f.id, key)));
    const next: Record<string, string> = {};
    for (const n of this.names()) {
      if (needed.has(n)) continue;
      const since = gone[n] ?? today;
      if ((Date.parse(today) - Date.parse(since)) / 86_400_000 > reach)
        rmSync(join(this.dir, n), { force: true });
      else next[n] = since;
    }
    return next;
  }

  private async one(f: KeptFile, key: BackupKey, build: string) {
    const path = this.files.path(f.id);
    if (!existsSync(path)) return;
    if (!hasRoom(this.dir, f.size)) throw new ServiceError('noRoom');
    const data = readFileSync(path);
    // Damaged on the disk: the good one of an earlier night must not be followed by this one.
    if (createHash('sha256').update(data).digest('hex') !== f.sha256)
      throw new ServiceError('backupDamaged');
    const part = join(this.dir, `.${randomBytes(6).toString('hex')}.part`);
    const { bytes, key: open } = sealBackup(
      {
        ...{ id: randomBytes(8).toString('hex'), at: f.at, kind: 'auto', key },
        ...{ build, format: DATA_FORMAT, parts: ['files'] },
      },
      [{ path: `files/${f.id}`, data }],
    );
    try {
      await pipeline(bytes, createWriteStream(part, { mode: 0o600, flags: 'wx' }));
      const back = await contentOf(part, open);
      if (!back?.equals(data)) throw new ServiceError('backupDamaged');
      renameSync(part, join(this.dir, nameOf(f.id, key)));
    } catch (e) {
      rmSync(part, { force: true });
      throw e;
    }
  }

  /** Where one of them lies here, whichever key it was made for. */
  find(id: string): string[] {
    return this.names()
      .filter((n) => n.startsWith(`${id}-`))
      .map((n) => join(this.dir, n));
  }
}

async function contentOf(path: string, key: Buffer): Promise<Buffer | null> {
  const head = await headerOf(path);
  if (!head) return null;
  let data: Buffer | null = null;
  // To the end, so that one that was cut off is noticed.
  for await (const e of entriesOf(path, head.line, key)) data = Buffer.from(e.data);
  return data;
}

/** Opens what is encrypted for the keys of one passphrase; each key is only opened once. */
export class FileOpener {
  private readonly passphrase: string;
  private readonly keys = new Map<string, string | null>();
  constructor(passphrase: string) {
    this.passphrase = passphrase;
  }
  /** null = another passphrase, or damaged. */
  async read(path: string): Promise<Buffer | null> {
    const head = await headerOf(path);
    if (!head) return null;
    const { key } = head.header;
    if (!this.keys.has(key.id)) this.keys.set(key.id, await openedKey(key, this.passphrase));
    const open = this.keys.get(key.id);
    if (!open) return null;
    try {
      return await contentOf(path, keyWith(head.header, open));
    } catch {
      return null;
    }
  }
}

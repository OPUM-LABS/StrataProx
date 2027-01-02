// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Activity, Ended } from './activity.ts';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { IsoState, StoredIso } from '../src/lib/serviceTypes.ts';
import { hasRoom } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The Proxmox VE ISOs the service keeps (PLAN.md v2.0 item 6): downloaded from Proxmox and
 * checked against its SHA-256 list, or uploaded. They stay when a deployment ends, for every
 * project, until removed. The folder can be a volume or bind mount of its own
 * (STRATAPROX_ISOS); an ISO copied into it by hand is checked once, in the background.
 */

export const ISO_SERVER = 'https://enterprise.proxmox.com/iso';
/** The webhook's token came with 9.2. */
const MIN_VERSION = [9, 2] as const;
const NAME = /^proxmox-ve_(\d+)\.(\d+)-(\d+)\.iso$/;
/** What may be a file of the store: no path, no hidden file. */
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.iso$/;
/** An ISO is about 1.6 GB; more is not one. */
const MAX_SIZE = 8 * 1024 ** 3;
const LIST_FOR = 3600_000;

type Offered = { name: string; sha256: string };
interface Meta {
  sha256: string;
  verified: boolean;
  at: string;
}

/** A Proxmox VE ISO for 64-bit Intel/AMD, 9.2 or newer, from a line of SHA256SUMS. */
export function offeredIsos(sums: string): Offered[] {
  return sums
    .split('\n')
    .map((l) => /^([0-9a-f]{64})\s+\*?(\S+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ sha256: m[1]!, name: m[2]!, v: NAME.exec(m[2]!) }))
    .filter(
      (x) =>
        x.v &&
        (Number(x.v[1]) > MIN_VERSION[0] ||
          (Number(x.v[1]) === MIN_VERSION[0] && Number(x.v[2]) >= MIN_VERSION[1])),
    )
    .sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))
    .map(({ name, sha256 }) => ({ name, sha256 }));
}

/** An ISO that is still on its way. */
const PART = /^\.(download|upload)(-\d+)?\.part$/;

export interface StoreFetch {
  fetchText?: (url: string) => Promise<string>;
  fetchFile?: (url: string, signal: AbortSignal) => Promise<{ body: Readable; size: number }>;
}

/** What runs now, with a file of its own: one that was stopped never touches the next one's. */
interface Job {
  shown: NonNullable<IsoState['job']>;
  part: string;
  stop: AbortController;
  ended: Ended;
}

export class IsoStore {
  /** Where it says what it does; none in most tests. */
  activity: Activity | null = null;
  readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly fetchText: (url: string) => Promise<string>;
  private readonly fetchFile: (
    url: string,
    signal: AbortSignal,
  ) => Promise<{ body: Readable; size: number }>;
  private listed: { at: number; isos: Offered[] | null } | null = null;
  private job: Job | null = null;
  private jobs = 0;
  /** ISOs a build is reading, by name: not removed meanwhile. */
  private readonly reading = new Map<string, number>();
  private checking = false;

  constructor(
    dir: string,
    log: (line: string) => void,
    {
      fetchText = async (url) => {
        const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error(`${r.status}`);
        return r.text();
      },
      fetchFile = async (url, signal) => {
        const r = await fetch(url, { signal });
        if (!r.ok || !r.body) throw new Error(`${r.status}`);
        return {
          body: Readable.fromWeb(r.body as import('node:stream/web').ReadableStream),
          size: Number(r.headers.get('content-length') ?? 0),
        };
      },
    }: StoreFetch = {},
  ) {
    this.dir = dir;
    this.log = log;
    this.fetchText = fetchText;
    this.fetchFile = fetchFile;
    // What a download left behind when StrataProx ended in the middle of it.
    try {
      for (const n of readdirSync(dir)) if (PART.test(n)) rmSync(join(dir, n), { force: true });
    } catch {
      // No folder yet.
    }
  }

  /** The ISOs Proxmox offers, newest first; null when the list could not be fetched. */
  async offered(): Promise<Offered[] | null> {
    if (this.listed && Date.now() - this.listed.at < LIST_FOR) return this.listed.isos;
    let isos: Offered[] | null = null;
    try {
      isos = offeredIsos(await this.fetchText(`${ISO_SERVER}/SHA256SUMS`));
    } catch (e) {
      this.log(`ISO list not fetched: ${(e as Error).message}`);
    }
    this.listed = { at: Date.now(), isos };
    return isos;
  }

  private meta(name: string): Meta | null {
    try {
      return JSON.parse(readFileSync(join(this.dir, `${name}.json`), 'utf8')) as Meta;
    } catch {
      return null;
    }
  }

  /** The stored ISOs, newest version first; one copied in by hand is checked in the background. */
  list(): StoredIso[] {
    let names: string[];
    try {
      names = readdirSync(this.dir).filter((f) => FILE.test(f));
    } catch {
      return [];
    }
    const isos = names
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((name) => {
        const m = this.meta(name);
        return {
          name,
          size: statSync(join(this.dir, name)).size,
          sha256: m?.sha256 ?? null,
          verified: m?.verified ?? false,
          at: m?.at ?? statSync(join(this.dir, name)).mtime.toISOString(),
        };
      });
    if (isos.some((i) => i.sha256 === null)) void this.checkUnknown();
    return isos;
  }

  /** Hashes ISOs that came without their record, one after the other. */
  private async checkUnknown() {
    if (this.checking) return;
    this.checking = true;
    try {
      const offered = await this.offered();
      for (const name of readdirSync(this.dir).filter((f) => FILE.test(f))) {
        if (this.meta(name)) continue;
        const hash = createHash('sha256');
        await pipeline(createReadStream(join(this.dir, name)), hash);
        const sha256 = hash.digest('hex');
        const known = offered?.find((o) => o.sha256 === sha256);
        // Named as Proxmox names it, which tells its version.
        let kept = name;
        if (known && known.name !== name && !existsSync(join(this.dir, known.name))) {
          renameSync(join(this.dir, name), join(this.dir, known.name));
          kept = known.name;
        }
        this.record(kept, { sha256, verified: !!known, at: new Date().toISOString() });
        this.log(`ISO ${kept} checked: ${known ? 'on' : 'not on'} Proxmox's list`);
      }
    } catch (e) {
      this.log(`ISO check failed: ${(e as Error).message}`);
    } finally {
      this.checking = false;
    }
  }

  /** Takes an ISO from elsewhere into the store; it is checked and named in the background. */
  adopt(file: string) {
    if (!existsSync(file)) return;
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      renameSync(file, join(this.dir, `proxmox-ve-kept-${Date.now()}.iso`));
    } catch {
      // Another file system: copying 1.6 GB is not worth it, it is downloaded again.
      rmSync(file, { force: true });
    }
  }

  private record(name: string, meta: Meta) {
    writeFileSync(join(this.dir, `${name}.json`), JSON.stringify(meta), { mode: 0o600 });
  }

  /** The file of a stored ISO, for a build; null when there is none of that name. */
  file(name: string): string | null {
    if (!FILE.test(name)) return null;
    const file = join(this.dir, name);
    return existsSync(file) ? file : null;
  }

  /** Keeps an ISO from being removed while `work` reads it. */
  hold(name: string): () => void {
    this.reading.set(name, (this.reading.get(name) ?? 0) + 1);
    return () => {
      const n = (this.reading.get(name) ?? 1) - 1;
      if (n > 0) this.reading.set(name, n);
      else this.reading.delete(name);
    };
  }

  remove(name: string) {
    if (!this.file(name)) throw new ServiceError('notFound');
    if (this.reading.has(name)) throw new ServiceError('busy');
    rmSync(join(this.dir, name), { force: true });
    rmSync(join(this.dir, `${name}.json`), { force: true });
    this.log(`ISO removed: ${name}`);
  }

  state(): Pick<IsoState, 'stored' | 'job'> {
    return { stored: this.list(), job: this.job?.shown ?? null };
  }

  private begin(kind: 'download' | 'upload', name: string | null, total: number): Job {
    const now = this.job?.shown;
    if (now && !now.error && now.done <= now.total) throw new ServiceError('busy');
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (total > 0 && !hasRoom(this.dir, total)) throw new ServiceError('noRoom');
    const job: Job = {
      shown: { kind, name, done: 0, total, error: null },
      part: join(this.dir, `.${kind}-${++this.jobs}.part`),
      stop: new AbortController(),
      ended:
        this.activity?.begin(
          { kind: kind === 'download' ? 'isoDownload' : 'isoUpload', name: name ?? 'ISO' },
          () => (job.shown.total > 0 ? job.shown.done / job.shown.total : null),
        ) ?? (() => undefined),
    };
    this.job = job;
    return job;
  }

  private fail(job: Job, e: unknown) {
    rmSync(job.part, { force: true });
    // Stopped by hand: nobody has to be told.
    if (job.stop.signal.aborted) return job.ended(null);
    job.shown.error = (e as Error).message.slice(0, 300) || 'failed';
    job.ended('failed', job.shown.error);
    this.log(`ISO ${job.shown.kind} failed: ${(e as Error).message}`);
  }

  /** Writes a stream to the file of a job, counting and hashing it. */
  private async receive(from: Readable, job: Job, signal: AbortSignal): Promise<string> {
    const hash = createHash('sha256');
    let size = 0;
    const count = new Transform({
      transform: (chunk: Buffer, _e, done) => {
        size += chunk.length;
        if (size > MAX_SIZE) return done(new Error('too large'));
        hash.update(chunk);
        job.shown.done = size;
        done(null, chunk);
      },
    });
    await pipeline(from, count, createWriteStream(job.part, { mode: 0o600 }), { signal });
    return hash.digest('hex');
  }

  private keep(job: Job, name: string, sha256: string, verified: boolean) {
    job.stop.signal.throwIfAborted();
    renameSync(job.part, join(this.dir, name));
    this.record(name, { sha256, verified, at: new Date().toISOString() });
    job.shown.done = job.shown.total + 1;
    job.ended('done', '', { name });
  }

  /** Downloads one of the offered ISOs and checks its SHA-256; runs on after the request. */
  async download(name: string): Promise<void> {
    const iso = (await this.offered())?.find((x) => x.name === name);
    if (!iso) throw new ServiceError('input');
    if (this.file(iso.name) && this.meta(iso.name)?.sha256 === iso.sha256)
      throw new ServiceError('exists');
    const job = this.begin('download', iso.name, 0);
    const { signal } = job.stop;
    void (async () => {
      try {
        const { body, size } = await this.fetchFile(`${ISO_SERVER}/${iso.name}`, signal);
        job.shown.total = size;
        if (!hasRoom(this.dir, size)) {
          body.destroy();
          throw new Error('not enough room on the disk of StrataProx');
        }
        const sha = await this.receive(body, job, signal);
        if (sha !== iso.sha256) throw new Error('checksum differs from Proxmox’s list');
        this.keep(job, iso.name, sha, true);
        this.log(`ISO downloaded and checked: ${iso.name}`);
      } catch (e) {
        this.fail(job, e);
      }
    })();
  }

  /** An ISO the browser sends; checked against Proxmox's list when it can be fetched. */
  async upload(body: Readable, size: number): Promise<void> {
    if (!(size > 0 && size <= MAX_SIZE)) throw new ServiceError('input');
    const job = this.begin('upload', null, size);
    const signal = AbortSignal.any([job.stop.signal, AbortSignal.timeout(3 * 3600_000)]);
    try {
      const sha = await this.receive(body, job, signal);
      const offered = await this.offered();
      const known = offered?.find((x) => x.sha256 === sha);
      if (offered && !known) throw new ServiceError('unknownIso');
      const name = known?.name ?? `proxmox-ve-upload-${sha.slice(0, 12)}.iso`;
      job.shown.name = name;
      this.keep(job, name, sha, !!known);
      this.log(`ISO uploaded: ${known?.name ?? `unchecked, SHA-256 ${sha}`}`);
    } catch (e) {
      if (e instanceof ServiceError) {
        rmSync(job.part, { force: true });
        job.ended('failed');
        if (this.job === job) this.job = null;
        throw e;
      }
      this.fail(job, e);
    }
  }

  /** Stops a download or an upload. */
  cancel() {
    this.job?.stop.abort();
    this.job = null;
  }
}

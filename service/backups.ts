// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomBytes } from 'node:crypto';
import {
  accessSync,
  closeSync,
  constants,
  createReadStream,
  createWriteStream,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statfsSync,
  statSync,
} from 'node:fs';
import { isAbsolute, join, normalize } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { dayOf } from '../src/engine/readHistory.ts';
import {
  BACKUP_KEEP_DEFAULT,
  BACKUP_KINDS,
  BACKUP_PARTS,
  BACKUP_PASSPHRASE_MIN,
  BACKUP_TIME_DEFAULT,
  type BackupFile,
  type BackupKeep,
  type BackupKind,
  type BackupPart,
  type BackupProblem,
  type BackupResult,
  type BackupStanding,
  type BackupState,
  type BackupTarget,
  type RestoreView,
} from '../src/lib/backupTypes.ts';
import type { Activity } from './activity.ts';
import {
  entriesOf,
  headerOf,
  keyFrom,
  newBackupKey,
  sealBackup,
  type BackupHeader,
  type BackupKey,
} from './backupFile.ts';
import { contents, wantedFiles } from './backupParts.ts';
import {
  CopyFailure,
  copyBackups,
  fetchBackup,
  namesThere,
  targetKey,
  type Target,
} from './backupTarget.ts';
import { DATA_FORMAT } from './dataFormat.ts';
import { FileBackup, fileEntries, FILES_FOLDER, type FileOpener } from './fileBackup.ts';
import type { FileStore } from './fileStore.ts';
import { hasRoom, readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The backups of StrataProx itself: every night by the schedule, by hand, before a restore and
 * before the first start of another version. Each is one encrypted file (backupFile.ts) in one
 * folder, read back after it was written, and copied to another computer when one is set.
 */

const HOUR = 3600_000;
/** After a failure it is tried again this often on the same day. */
const TRIES = 3;
/** Of those made before a restore or an update. */
const KEPT_BEFORE = 3;
const REST = '-(auto|manual|restore|update|upload)(?:-[0-9a-f]{4})?\\.spxbackup$';
/** `strataprox-2026-12-29_00-14-17-manual`: the time as the clock on the wall shows it, as on the page. */
const NAME = new RegExp(`^strataprox-(\\d{4})-(\\d{2})-(\\d{2})_(\\d{2})-(\\d{2})-(\\d{2})${REST}`);
/** Those from before are in UTC: `strataprox-20261228-231417-manual`. */
const OLD_NAME = new RegExp(`^strataprox-(\\d{4})(\\d{2})(\\d{2})-(\\d{2})(\\d{2})(\\d{2})${REST}`);
/** On its way: what a stop in the middle left behind. */
const PART = /^\.strataprox-.*\.part$/;
/** An uploaded one; more than this is none. */
const MAX_UPLOAD = 50 * 1024 ** 3;

interface Stored {
  version: 1;
  on: boolean;
  at: string;
  keep: BackupKeep;
  /** '' = where it is by default. */
  folder: string;
  key: BackupKey | null;
  last: BackupResult | null;
  /** The day it was last made by the schedule, or tried. */
  day: string;
  tries: number;
  /** Which build ran last: another one makes a backup first. */
  build: string;
  target: (Target & { last: BackupResult | null }) | null;
  /** Files of customers in the backup folder that are no longer needed, with the day since. */
  gone: Record<string, string>;
}
/** What of it goes into another StrataProx: how it is made, not what was. */
export type BackupPlan = Pick<Stored, 'on' | 'at' | 'keep' | 'key'>;

const NEW: Stored = {
  ...{ version: 1, on: false, at: BACKUP_TIME_DEFAULT, keep: BACKUP_KEEP_DEFAULT },
  ...{ folder: '', key: null, last: null, day: '', tries: 0, build: '', target: null, gone: {} },
};
const isStored = (v: unknown) => {
  const s = v as Partial<Stored> | null;
  return !!s && typeof s === 'object' && typeof s.on === 'boolean' && typeof s.at === 'string';
};
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const LIMITS: Record<keyof BackupKeep, [number, number]> = { last: [1, 365], weeks: [0, 52], months: [0, 60] }; // prettier-ignore

/** When a backup was made and why, by its name; null = none of StrataProx. */
export function namedBackup(name: string): { at: number; kind: BackupKind } | null {
  const own = NAME.exec(name);
  const m = own ?? OLD_NAME.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number]; // prettier-ignore
  const at = own ? new Date(y, mo - 1, d, h, mi, s).getTime() : Date.UTC(y, mo - 1, d, h, mi, s);
  return { at, kind: m[7] as BackupKind };
}

/** The days since 1970 in the time zone of this process. */
const dayNumber = (at: number) => {
  const d = new Date(at);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
};

/**
 * Which backups go: of those by the schedule the newest ones stay, and the newest of each of the last
 * weeks and months, of those before a restore or an update the newest few. What somebody made or brought here
 * stays until somebody deletes it. Counted by the backups there are, not by the clock: after a year
 * switched off, the old ones are all still there.
 */
export function outdatedBackups(names: readonly string[], keep: BackupKeep): string[] {
  const all = names
    .flatMap((name) => {
      const n = namedBackup(name);
      return n ? [{ name, ...n }] : [];
    })
    .sort((a, b) => b.at - a.at);
  const stay = new Set<string>();
  for (const kind of ['restore', 'update'])
    for (const b of all.filter((x) => x.kind === kind).slice(0, KEPT_BEFORE)) stay.add(b.name);
  const nightly = all.filter((x) => x.kind === 'auto');
  for (const b of nightly.slice(0, keep.last)) stay.add(b.name);
  const slots: [number, (at: number) => string][] = [
    // Monday to Sunday: 1970 began on a Thursday.
    [keep.weeks, (at) => String(Math.floor((dayNumber(at) + 3) / 7))],
    [keep.months, (at) => dayOf(new Date(at)).slice(0, 7)],
  ];
  for (const [count, slotOf] of slots) {
    const seen = new Set<string>();
    for (const b of nightly) {
      const slot = slotOf(b.at);
      if (seen.has(slot) || seen.size >= count) continue;
      seen.add(slot);
      stay.add(b.name);
    }
  }
  return all
    .filter(
      (b) =>
        (b.kind === 'auto' || b.kind === 'restore' || b.kind === 'update') && !stay.has(b.name),
    ) // prettier-ignore
    .map((b) => b.name);
}

const code = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code ?? '';
function problemOf(e: unknown): { problem: BackupProblem; detail?: string } {
  if (e instanceof CopyFailure) return { problem: e.kind, ...(e.message && { detail: e.message }) };
  if (e instanceof ServiceError) {
    if (e.code === 'backupFolder') return { problem: 'folder' };
    if (e.code === 'filesFolder') return { problem: 'files' };
    if (e.code === 'noRoom') return { problem: 'room' };
    if (e.code === 'backupDamaged') return { problem: 'check' };
  }
  if (code(e) === 'ENOSPC' || code(e) === 'EDQUOT') return { problem: 'room' };
  if (['EACCES', 'EROFS', 'ENOENT', 'EPERM', 'EIO', 'ESTALE', 'ENOTDIR'].includes(code(e)))
    return { problem: 'folder', detail: code(e) };
  return { problem: 'failed', detail: String((e as Error | null)?.message ?? e).slice(0, 300) };
}

export interface BackupsOptions {
  now?: () => number;
  /** Where they go unless somebody chose another folder. */
  folder?: string;
  build?: string;
}

export class Backups {
  readonly dataDir: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly byDefault: string;
  readonly build: string;
  private stored: Stored;
  private readonly known = new Map<string, { stamp: string; file: BackupFile | null }>();
  private doing: BackupState['working'] = null;
  activity: Activity | null = null;
  private store: FileStore | null = null;
  private kept: FileBackup | null = null;
  /** The files of customers belong to it as well. */
  withFiles(files: FileStore) {
    this.store = files;
    this.kept = new FileBackup(files, () => this.folder);
  }
  /** Something did not work, and trying again did not help either: somebody has to hear of it. */
  onProblem: (result: BackupResult) => void = () => undefined;

  constructor(
    dataDir: string,
    log: (line: string) => void = () => undefined,
    { now = Date.now, folder = '', build = '' }: BackupsOptions = {},
  ) {
    this.dataDir = dataDir;
    this.log = log;
    this.now = now;
    this.byDefault = folder || join(dataDir, 'backups');
    this.build = build;
    const read = readPrivate(this.file, log, isStored) as Partial<Stored> | null;
    this.stored = { ...NEW, ...read };
    for (const dir of [this.folder, this.byDefault])
      try {
        for (const n of readdirSync(dir)) if (PART.test(n)) rmSync(join(dir, n), { force: true });
      } catch {
        // Not there yet.
      }
  }

  private get file() {
    return join(this.dataDir, 'backup.json');
  }
  private save(change: Partial<Stored>) {
    this.stored = { ...this.stored, ...change };
    writePrivate(this.file, `${JSON.stringify(this.stored)}\n`);
  }
  get folder(): string {
    return this.stored.folder || this.byDefault;
  }
  get key(): BackupKey | null {
    return this.stored.key;
  }
  get plan(): BackupPlan {
    const { on, at, keep, key } = this.stored;
    return { on, at, keep, key };
  }
  /** Of another StrataProx, with the passphrase its backups have. */
  takePlan(given: unknown) {
    const p = given as Partial<BackupPlan> | null;
    if (!p?.key?.public || !p.key.sealed || !TIME.test(p.at ?? '')) throw new ServiceError('input');
    this.save({ on: p.on === true, at: p.at!, keep: this.keepFrom(p.keep), key: p.key });
  }

  /** One thing at a time: a restore must not change what a backup reads. */
  async alone<T>(what: NonNullable<BackupState['working']>, run: () => Promise<T>): Promise<T> {
    if (this.doing) throw new ServiceError('backupBusy');
    this.doing = what;
    try {
      return await run();
    } finally {
      this.doing = null;
    }
  }
  get working() {
    return this.doing;
  }

  private keepFrom(given: unknown): BackupKeep {
    const k = (given ?? {}) as Record<string, unknown>;
    const out = { ...BACKUP_KEEP_DEFAULT };
    for (const [what, [min, max]] of Object.entries(LIMITS) as [
      keyof BackupKeep,
      [number, number],
    ][]) {
      const n = k[what];
      if (!Number.isInteger(n) || (n as number) < min || (n as number) > max)
        throw new ServiceError('input');
      out[what] = n as number;
    }
    return out;
  }

  /** `folder` '' = where they are by default. */
  setPlan(given: Record<string, unknown>) {
    const at = typeof given.at === 'string' ? given.at : '';
    if (!TIME.test(at)) throw new ServiceError('input');
    const on = given.on === true;
    if (on && !this.stored.key) throw new ServiceError('backupKey');
    const keep = this.keepFrom(given.keep);
    let folder = typeof given.folder === 'string' ? given.folder.trim() : this.stored.folder;
    if (folder) {
      folder = normalize(folder).replace(/(?<=.)\/+$/, '');
      if (folder === normalize(this.byDefault)) folder = '';
    }
    // eslint-disable-next-line no-control-regex
    if (folder && (!isAbsolute(folder) || folder.length > 500 || /[\u0000-\u001f]/.test(folder)))
      throw new ServiceError('backupFolder');
    // Among the data it would back itself up, and be lost with it.
    if (folder && `${folder}/`.startsWith(`${normalize(this.dataDir)}/`))
      throw new ServiceError('backupFolder');
    if (folder) this.usable(folder);
    // Switched on or moved to a later hour: the next night, not at once.
    const today = dayOf(new Date(this.now()));
    const begins = on && !this.stored.on && this.due(at) ? { day: today, tries: 0 } : {};
    this.save({ on, at, keep, folder, ...begins });
    this.log(`Backup of StrataProx: ${on ? `every night at ${at}` : 'off'}`);
  }

  /** From now on; older backups keep the passphrase they were made with. */
  async setPassphrase(passphrase: string) {
    if (passphrase.length < BACKUP_PASSPHRASE_MIN || passphrase.length > 256)
      throw new ServiceError('short');
    this.save({ key: await newBackupKey(passphrase, new Date(this.now())) });
    this.log('Backup of StrataProx: new passphrase');
  }

  /** Whether something can be written there; it is made when only its last part is missing. */
  private usable(folder: string) {
    try {
      if (!existsSync(folder)) mkdirSync(folder, { mode: 0o700, recursive: folder === this.byDefault }); // prettier-ignore
      if (!statSync(folder).isDirectory()) throw new ServiceError('backupFolder');
      accessSync(folder, constants.W_OK | constants.X_OK | constants.R_OK);
      const test = join(folder, `.strataprox-${randomBytes(4).toString('hex')}.part`);
      closeSync(openSync(test, 'wx', 0o600));
      rmSync(test);
    } catch {
      throw new ServiceError('backupFolder');
    }
  }

  private due(at = this.stored.at) {
    const now = new Date(this.now());
    const [h, m] = at.split(':').map(Number) as [number, number];
    return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
  }

  /** Asked every minute. One that was missed while StrataProx was off is made up for. */
  async tick(): Promise<void> {
    const { on, key, day, tries, last } = this.stored;
    if (!on || !key || this.doing || !this.due()) return;
    const today = dayOf(new Date(this.now()));
    const again = day === today && last?.problem && tries > 0 && tries < TRIES && this.now() - Date.parse(last.at) >= HOUR; // prettier-ignore
    if (day === today && !again) return;
    const n = day === today ? tries + 1 : 1;
    this.save({ day: today, tries: n });
    const at = () => new Date(this.now()).toISOString();
    try {
      await this.make('auto');
      // That goes wrong for itself: the backup is made, so it is not made again for it.
      const files = await this.bringFiles().then(() => ({ problem: null }), problemOf);
      const last: BackupResult = { at: at(), ...files };
      this.save({ last, tries: 0 });
      if (last.problem) this.onProblem(last);
    } catch (e) {
      const last: BackupResult = { at: at(), ...problemOf(e) };
      this.save({ last });
      this.log(`Backup of StrataProx failed: ${last.problem} ${last.detail ?? ''}`.trim());
      if (n >= TRIES) this.onProblem(last);
      return;
    }
    const copied = await this.copy();
    if (copied?.problem) this.onProblem(copied);
  }

  /** What is new among the files of customers, once and for all backups. */
  private async bringFiles() {
    const { kept } = this;
    const { key, gone, keep } = this.stored;
    if (!kept || !key) return;
    const reach = Math.max(keep.last, keep.weeks * 7, keep.months * 31) + 1;
    const today = dayOf(new Date(this.now()));
    await this.alone('making', async () => {
      this.save({ gone: await kept.bring(key, gone, today, this.build, reach) });
    });
  }

  /** The bytes of a file: from the folder here, else from the other computer; null = nowhere. */
  async fileFrom(id: string, open: FileOpener, scratch: string): Promise<Buffer | null> {
    for (const path of this.kept?.find(id) ?? []) {
      const data = await open.read(path);
      if (data) return data;
    }
    const there = await this.filesThere();
    for (const name of there.filter((n) => n.startsWith(`${id}-`))) {
      const part = join(scratch, name);
      try {
        await fetchBackup(this.dataDir, this.fileTarget!, name, part);
        const data = await open.read(part);
        if (data) return data;
      } catch (e) {
        this.log(`File not fetched from the copy: ${String(e)}`);
      } finally {
        rmSync(part, { force: true });
      }
    }
    return null;
  }
  private get fileTarget(): Target | null {
    const { target } = this.stored;
    return target && { ...target, folder: `${target.folder}/${FILES_FOLDER}` };
  }
  private there: { at: number; names: string[] } | null = null;
  /** Asked once for all of them. */
  async filesThere(): Promise<string[]> {
    const target = this.fileTarget;
    if (!target) return [];
    if (!this.there || this.now() - this.there.at > 10 * 60_000)
      this.there = {
        at: this.now(),
        names: await namesThere(this.dataDir, target).catch(() => []),
      };
    return this.there.names;
  }
  /** Which files can be brought back, without fetching one. */
  async filesKnown(): Promise<Set<string>> {
    const names = [...(this.kept?.names() ?? []), ...(await this.filesThere())];
    return new Set(names.map((n) => n.slice(0, 16)));
  }

  /** The bell shows it until the next one works. */
  trouble(): BackupResult | null {
    const { on, last, target } = this.stored;
    if (on && last?.problem) return last;
    return target?.last?.problem ? target.last : null;
  }

  /**
   * Before the first start of another version, while its data is as the last one left it. That it
   * fails must not keep StrataProx from starting.
   */
  async beforeUpdate(): Promise<void> {
    const { build, key } = this.stored;
    if (!this.build || build === this.build) return;
    if (build && key)
      try {
        this.log(`Another version than before (${build}): a backup of StrataProx first`);
        await this.make('update');
      } catch (e) {
        this.log(`Backup before the update failed: ${problemOf(e).problem}`);
      }
    this.save({ build: this.build });
  }

  /** For “Ready for a loss?”: whether a loss would take StrataProx and its backups together. */
  standing(): BackupStanding {
    const { on, key, last, target } = this.stored;
    if (!on || !key) return 'missing';
    if (this.trouble()) return 'old';
    if (!last) return 'later';
    return target?.last || !this.sameDisk() ? 'ok' : 'here';
  }
  private sameDisk(): boolean {
    try {
      return statSync(this.folder).dev === statSync(this.dataDir).dev;
    } catch {
      // Not there yet; then it is made beside the data.
      return true;
    }
  }

  /** Makes one and reads it back. Its name. */
  make(
    kind: BackupKind,
    {
      parts = BACKUP_PARTS,
      projects = null,
      key = this.stored.key,
    }: {
      parts?: readonly BackupPart[];
      projects?: readonly string[] | null;
      /** Only before a restore, where none may be set yet: that of the open backup. */
      key?: BackupKey | null;
    } = {},
  ): Promise<string> {
    if (!key) return Promise.reject(new ServiceError('backupKey'));
    if (parts.length === 0 || projects?.length === 0)
      return Promise.reject(new ServiceError('input'));
    return this.doing === 'restoring'
      ? this.write(kind, parts, projects, key)
      : this.alone('making', () => this.write(kind, parts, projects, key));
  }

  private async write(
    kind: BackupKind,
    parts: readonly BackupPart[],
    projects: readonly string[] | null,
    key: BackupKey,
  ): Promise<string> {
    const ended = this.activity?.begin({ kind: 'backup', name: '' });
    const { folder } = this;
    const at = new Date(this.now());
    const name = this.freeName(at, kind);
    const part = join(folder, `.${name}.part`);
    try {
      this.usable(folder);
      const some = projects && new Set(projects);
      const files = wantedFiles(this.dataDir, parts, some);
      // By hand it goes to another place, so everything is in it; otherwise they lie beside it.
      if (parts.includes('files') && this.store)
        if (this.store.folder() !== 'missing')
          files.push(...fileEntries(this.store, kind === 'manual', some));
        else if (kind === 'manual') throw new ServiceError('filesFolder');
      const size = files.reduce((n, f) => n + (f.data?.length ?? statSync(f.from ?? join(this.dataDir, f.path), { throwIfNoEntry: false })?.size ?? 0), 0); // prettier-ignore
      // Projects and reads shrink to a tenth; the kept nights are compressed already.
      if (!hasRoom(folder, size / 2)) throw new ServiceError('noRoom');
      const {
        bytes,
        key: open,
        sums,
      } = sealBackup(
        {
          ...{ id: randomBytes(8).toString('hex'), at: at.toISOString(), kind, key },
          ...{ build: this.build, format: DATA_FORMAT, parts: [...parts] },
          ...(projects && { some: true as const }),
        },
        contents(this.dataDir, files),
      );
      await pipeline(bytes, createWriteStream(part, { mode: 0o600, flags: 'wx' }));
      const fd = openSync(part, 'r');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      await this.compare(part, open, sums);
      renameSync(part, join(folder, name));
      for (const old of outdatedBackups(readdirSync(folder), this.stored.keep))
        rmSync(join(folder, old), { force: true });
      this.log(`Backup of StrataProx made: ${name}`);
      ended?.('done');
      return name;
    } catch (e) {
      try {
        rmSync(part, { force: true });
      } catch {
        // The folder itself is gone; why, the first error says.
      }
      ended?.('failed', problemOf(e).detail ?? '');
      throw e;
    }
  }

  private freeName(at: Date, kind: BackupKind): string {
    const two = (n: number) => String(n).padStart(2, '0');
    const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join('-');
    const name = `strataprox-${dayOf(at)}_${time}-${kind}`;
    return existsSync(join(this.folder, `${name}.spxbackup`))
      ? `${name}-${randomBytes(2).toString('hex')}.spxbackup`
      : `${name}.spxbackup`;
  }

  /** What was written has to say the same as what went in. */
  private async compare(path: string, key: Buffer, sums: Map<string, string>) {
    const { createHash } = await import('node:crypto');
    const head = await headerOf(path);
    if (!head) throw new ServiceError('backupDamaged');
    let n = 0;
    for await (const e of entriesOf(path, head.line, key)) {
      if (sums.get(e.path) !== createHash('sha256').update(e.data).digest('hex'))
        throw new ServiceError('backupDamaged');
      n++;
    }
    if (n !== sums.size) throw new ServiceError('backupDamaged');
  }

  path(name: string): string {
    if (!NAME.test(name)) throw new ServiceError('input');
    const path = join(this.folder, name);
    if (!existsSync(path)) throw new ServiceError('notFound');
    return path;
  }
  download(name: string): { size: number; stream: Readable } {
    const path = this.path(name);
    return { size: statSync(path).size, stream: createReadStream(path) };
  }
  remove(name: string) {
    rmSync(this.path(name));
    this.log(`Backup of StrataProx deleted: ${name}`);
  }

  /** One from another place; it is only looked at, as nobody has entered its passphrase yet. */
  async upload(from: Readable, size: number): Promise<string> {
    if (size > MAX_UPLOAD) throw new ServiceError('backupFile');
    return this.alone('copying', async () => {
      this.usable(this.folder);
      if (!hasRoom(this.folder, size)) throw new ServiceError('noRoom');
      const part = join(this.folder, `.strataprox-${randomBytes(4).toString('hex')}.part`);
      try {
        await pipeline(from, createWriteStream(part, { mode: 0o600, flags: 'wx' }));
        return await this.adopt(part);
      } catch (e) {
        rmSync(part, { force: true });
        throw e;
      }
    });
  }

  /** Gives one that came from elsewhere its place in the list, by when it was made. */
  private async adopt(part: string): Promise<string> {
    const head = await headerOf(part);
    if (!head) throw new ServiceError('backupFile');
    const same = (await this.list()).find((f) => f.at === head.header.at && f.size === statSync(part).size && !f.damaged); // prettier-ignore
    if (same) {
      rmSync(part);
      return same.name;
    }
    const name = this.freeName(new Date(head.header.at), 'upload');
    renameSync(part, join(this.folder, name));
    return name;
  }

  async list(): Promise<BackupFile[]> {
    let names: string[];
    try {
      names = readdirSync(this.folder).filter((n) => NAME.test(n));
    } catch {
      return [];
    }
    const out: BackupFile[] = [];
    for (const name of names) {
      const path = join(this.folder, name);
      const s = statSync(path, { throwIfNoEntry: false });
      if (!s) continue;
      const stamp = `${s.size} ${s.mtimeMs}`;
      let known = this.known.get(name);
      if (known?.stamp !== stamp) {
        const head = await headerOf(path).catch(() => null);
        known = { stamp, file: head && this.shown(name, s.size, head.header) };
        this.known.set(name, known);
      }
      const { at, kind } = namedBackup(name)!;
      const other = known.file && this.stored.key?.since !== known.file.passphraseSince;
      out.push(
        known.file
          ? { ...known.file, ...(other && { otherPassphrase: true as const }) }
          : {
              ...{ name, at: new Date(at).toISOString(), kind, size: s.size, parts: [] },
              ...{ passphraseSince: '', build: '', damaged: true as const },
            },
      );
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }
  private shown(name: string, size: number, h: BackupHeader): BackupFile {
    const kind = namedBackup(name)!.kind;
    return {
      ...{ name, at: h.at, kind: BACKUP_KINDS.includes(kind) ? kind : 'upload', size },
      parts: BACKUP_PARTS.filter((p) => h.parts.includes(p)),
      ...(h.some && { some: true as const }),
      ...{ passphraseSince: h.key.since, build: h.build },
    };
  }

  /** The key of one with its passphrase. */
  async unlock(name: string, passphrase: string) {
    const path = this.path(name);
    const head = await headerOf(path);
    if (!head) throw new ServiceError('backupDamaged');
    if (head.header.format > DATA_FORMAT) throw new ServiceError('backupNewer');
    const key = await keyFrom(head.header, passphrase);
    if (!key) throw new ServiceError('passphrase');
    return { path, ...head, key };
  }

  // --------------------------------------------------------------- the other computer

  get target(): BackupTarget | null {
    const t = this.stored.target;
    return (
      t && {
        ...{ address: t.address, user: t.user, folder: t.folder, last: t.last },
        ...{ fingerprint: t.fingerprint, key: targetKey(this.dataDir) },
      }
    );
  }
  setTarget(target: Target | null) {
    this.save({ target: target && { ...target, last: null } });
    this.log(`Copy of the backups: ${target ? `to ${target.address}` : 'off'}`);
  }

  /** Brings over what is missing there; null = there is no other computer. */
  async copy(): Promise<BackupResult | null> {
    const { target, keep } = this.stored;
    if (!target) return null;
    return this.alone('copying', async () => {
      const ended = this.activity?.begin({ kind: 'backupCopy', name: target.address });
      let result: BackupResult = { at: new Date(this.now()).toISOString(), problem: null };
      try {
        const names = readdirSync(this.folder).filter((n) => NAME.test(n));
        await copyBackups(this.dataDir, target, this.folder, names, (there) =>
          outdatedBackups(there, keep),
        );
        const files = this.kept?.names() ?? [];
        if (files.length > 0)
          await copyBackups(this.dataDir, this.fileTarget!, this.kept!.dir, files, (there) =>
            there.filter((n) => !files.includes(n)),
          );
        ended?.('done');
      } catch (e) {
        result = { ...result, ...problemOf(e) };
        this.log(`Copy of the backups failed: ${result.problem} ${result.detail ?? ''}`.trim());
        ended?.('failed', result.detail ?? '');
      }
      if (this.stored.target?.address === target.address)
        this.save({ target: { ...this.stored.target, last: result } });
      return result;
    });
  }

  /** One of those that are only there, to restore it here. */
  fetch(name: string): Promise<string> {
    const { target } = this.stored;
    if (!target || !NAME.test(name)) return Promise.reject(new ServiceError('notFound'));
    return this.alone('copying', async () => {
      if (existsSync(join(this.folder, name))) return name;
      this.usable(this.folder);
      const part = join(this.folder, `.strataprox-${randomBytes(4).toString('hex')}.part`);
      try {
        await fetchBackup(this.dataDir, target, name, part);
        if (!(await headerOf(part))) throw new ServiceError('backupDamaged');
        renameSync(part, join(this.folder, name));
        return name;
      } catch (e) {
        rmSync(part, { force: true });
        throw e instanceof CopyFailure ? new ServiceError('backupCopy') : e;
      }
    });
  }
  get targetStored(): Target | null {
    return this.stored.target;
  }

  async state(opened: RestoreView | null, unlocked: number): Promise<BackupState> {
    const { on, at, keep, key, last } = this.stored;
    const { folder } = this;
    const sameDisk = this.sameDisk();
    let free: number | null = null;
    try {
      const { bavail, bsize } = statfsSync(folder);
      free = bavail * bsize;
    } catch {
      // Not there yet; then it is made beside the data.
    }
    return {
      ...{ on, at, keep, last, folder, sameDisk, free, unlocked, opened },
      passphraseSince: key?.since ?? null,
      files: await this.list(),
      working: this.doing,
      target: this.target,
      kept: this.kept?.standing(key) ?? null,
    };
  }
}

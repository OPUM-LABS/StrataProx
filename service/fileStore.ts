// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash, randomBytes } from 'node:crypto';
import {
  accessSync,
  closeSync,
  constants,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statfsSync,
  statSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  FILE_KINDS,
  FILE_MAX,
  FILE_NAME_MAX,
  FILE_NOTE_MAX,
  FILE_REMOVED_DAYS,
  FILE_WARN,
  FILE_WARNS,
  PLACE_KEY,
  PLACE_NAME_MAX,
  SHOWN_TYPES,
  type FileChange,
  type FileInfo,
  type FilePlace,
  type FileStanding,
  type FolderState,
  type NewFile,
  type ShownType,
} from '../src/lib/fileTypes.ts';
import { hasRoom, readPrivate, writeBinaryPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The files of customers and projects: signed records, delivery notes, what was there before. They
 * lie in one folder, which can be a volume or a network share of its own (STRATAPROX_FILES). Each
 * is `<id>` with `<id>.json` beside it that says what it is, so the folder is whole by itself.
 *
 * A share that is not mounted looks like an empty folder. So the folder has a mark, and the data
 * folder knows it: without it nothing is shown as empty, and nothing is written there. Whose a file
 * is and who may see it is asked before (fileApi.ts).
 */

export interface KeptFile extends FileInfo {
  sha256: string;
}

const ID = /^[0-9a-f]{16}$/;
const CUSTOMER = /^(own|[0-9a-f]{12})$/;
const PROJECT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MARK = 'strataprox-files.json';
/** On its way: what a stop in the middle left behind. */
const PART = /^\.[0-9a-f]{16}\.part$/;
const MAX_FILES = 100_000;
const DAY = 86_400_000;

const isKept = (v: unknown): v is KeptFile => {
  const f = v as Partial<KeptFile> | null;
  return (
    !!f &&
    typeof f === 'object' &&
    ID.test(f.id ?? '') &&
    CUSTOMER.test(f.customer ?? '') &&
    (f.project === undefined || PROJECT.test(f.project)) &&
    typeof f.name === 'string' &&
    Number.isInteger(f.size) &&
    (FILE_KINDS as readonly unknown[]).includes(f.kind) &&
    typeof f.sha256 === 'string' &&
    !Number.isNaN(Date.parse(f.at ?? ''))
  );
};
const isMark = (v: unknown): v is { id: string } =>
  !!v && typeof v === 'object' && ID.test(String((v as { id?: unknown }).id));

/** A name a person reads: no path, nothing invisible that turns it around. */
export function cleanName(name: string): string {
  const clean = name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[/\\]/g, '-')
    .trim();
  if (!clean || clean === '.' || clean === '..') throw new ServiceError('input');
  if (clean.length <= FILE_NAME_MAX) return clean;
  // The ending says what opens it.
  const end = /\.[A-Za-z0-9]{1,8}$/.exec(clean)?.[0] ?? '';
  return `${clean.slice(0, FILE_NAME_MAX - end.length).trim()}${end}`;
}
const cleanNote = (note: string) =>
  note
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, FILE_NOTE_MAX);

/** What a browser may show, by the first bytes and never by the name. */
export function shownType(start: Buffer): ShownType | undefined {
  const hex = start.toString('hex', 0, 8);
  const text = start.toString('latin1', 0, 12);
  if (text.startsWith('%PDF-')) return 'pdf';
  if (hex === '89504e470d0a1a0a') return 'png';
  if (hex.startsWith('ffd8ff')) return 'jpeg';
  if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return 'webp';
  return /^GIF8[79]a/.test(text) ? 'gif' : undefined;
}
const startOf = (path: string) => {
  const fd = openSync(path, 'r');
  try {
    const start = Buffer.alloc(16);
    return start.subarray(0, readSync(fd, start, 0, 16, 0));
  } finally {
    closeSync(fd);
  }
};

/** A day there is, not only something that looks like one. */
const isDay = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().startsWith(v);
function cleanPlace({ key, name }: FilePlace): FilePlace {
  if (!PLACE_KEY.test(key)) throw new ServiceError('input');
  return { key, name: cleanNote(name).replace(/\n/g, ' ').slice(0, PLACE_NAME_MAX) };
}

export class FileStore {
  readonly dir: string;
  private readonly dataDir: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  /** What the folder holds; null = not read yet, or it was not there. */
  private files: Map<string, KeptFile> | null = null;

  constructor(
    dataDir: string,
    log: (line: string) => void = () => undefined,
    { dir = '', now = Date.now }: { dir?: string | undefined; now?: () => number } = {},
  ) {
    this.dataDir = dataDir;
    this.dir = dir || join(dataDir, 'files');
    this.log = log;
    this.now = now;
    this.moveHere();
    if (this.folder() !== 'ok') return;
    for (const n of this.names()) if (PART.test(n)) rmSync(join(this.dir, n), { force: true });
    this.clear();
  }

  // ------------------------------------------------------------------- the folder

  private get known(): string {
    const v = readPrivate(join(this.dataDir, 'files-folder.json'), this.log, isMark);
    return (v as { id: string } | null)?.id ?? '';
  }
  private markIn(dir: string): string {
    try {
      const v: unknown = JSON.parse(readFileSync(join(dir, MARK), 'utf8'));
      return isMark(v) ? v.id : '';
    } catch {
      return '';
    }
  }
  private names(): string[] {
    try {
      return readdirSync(this.dir);
    } catch {
      return [];
    }
  }

  /** Whether the folder is the one the files are in. */
  folder(): FolderState {
    const { known } = this;
    const mark = this.markIn(this.dir);
    // Another StrataProx, or this one after a loss: the folder says what it is.
    if (mark && !known) this.remember(mark);
    if (known ? mark !== known : !mark && this.names().some((n) => ID.test(n))) {
      this.files = null;
      return 'missing';
    }
    try {
      // Nothing was ever kept: it is made with the first file.
      const dir = existsSync(this.dir) ? this.dir : dirname(this.dir);
      accessSync(dir, constants.R_OK | constants.W_OK | constants.X_OK);
      return 'ok';
    } catch {
      return 'denied';
    }
  }
  private remember(id: string) {
    writePrivate(join(this.dataDir, 'files-folder.json'), `${JSON.stringify({ id })}\n`);
  }
  private marked() {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (this.markIn(this.dir)) return;
    const id = this.known || randomBytes(8).toString('hex');
    writePrivate(join(this.dir, MARK), `${JSON.stringify({ id })}\n`);
    this.remember(id);
  }

  /** Somebody says that this folder is the right one from now on, with whatever is in it. */
  begin() {
    if (this.folder() !== 'missing') return;
    const mark = this.markIn(this.dir) || randomBytes(8).toString('hex');
    try {
      writePrivate(join(this.dir, MARK), `${JSON.stringify({ id: mark })}\n`);
    } catch {
      throw new ServiceError('filesFolder');
    }
    this.remember(mark);
    this.files = null;
    this.log(`Files: the folder ${this.dir} is used from now on`);
  }

  /** They were in the data folder, and now there is a folder of its own: they go along. */
  private moveHere() {
    const old = join(this.dataDir, 'files');
    if (old === this.dir || this.markIn(this.dir)) return;
    const mark = this.markIn(old);
    if (!mark || mark !== this.known || this.names().some((n) => ID.test(n))) return;
    const names = readdirSync(old).filter((n) => n !== MARK && !n.startsWith('.'));
    const copied: string[] = [];
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      for (const n of names) {
        copyFileSync(join(old, n), join(this.dir, n), constants.COPYFILE_EXCL);
        copied.push(n);
      }
      for (const n of names)
        if (statSync(join(this.dir, n)).size !== statSync(join(old, n)).size)
          throw new Error(`${n} differs`);
      writePrivate(join(this.dir, MARK), `${JSON.stringify({ id: mark })}\n`);
      rmSync(old, { recursive: true, force: true });
      this.log(`Files: ${names.length / 2} moved from the data folder to ${this.dir}`);
    } catch (e) {
      // Those in the data folder are untouched; the page says that the folder is not the right one.
      for (const n of copied) rmSync(join(this.dir, n), { force: true });
      this.log(`Files not moved to ${this.dir}: ${(e as Error).message}`);
    }
  }

  /** Everything there is; empty when the folder is not there. */
  private all(): Map<string, KeptFile> {
    if (this.folder() === 'missing') return new Map();
    if (!this.files) {
      this.files = new Map();
      for (const n of this.names()) {
        if (!ID.test(n)) continue;
        try {
          const v: unknown = JSON.parse(readFileSync(join(this.dir, `${n}.json`), 'utf8'));
          if (isKept(v) && v.id === n) this.files.set(n, v);
          else this.log(`Files: nothing says what ${n} is`);
        } catch {
          this.log(`Files: nothing says what ${n} is`);
        }
      }
    }
    return this.files;
  }

  /** The newest first. */
  list(of: (f: KeptFile) => boolean = () => true): KeptFile[] {
    return [...this.all().values()].filter(of).sort((a, b) => b.at.localeCompare(a.at));
  }
  get(id: string): KeptFile {
    const f = this.all().get(id);
    if (!f) throw new ServiceError('notFound');
    return f;
  }
  nameOf = (id: string): string => this.all().get(id)?.name ?? '';
  path(id: string): string {
    return join(this.dir, this.get(id).id);
  }

  standing(): FileStanding {
    const state = this.folder();
    const list = this.list();
    let free: number | null = null;
    try {
      const { bavail, bsize } = statfsSync(this.dir);
      free = bavail * bsize;
    } catch {
      // Not there.
    }
    const size = list.reduce((n, f) => n + f.size, 0);
    return { state, folder: this.dir, count: list.length, size, free };
  }

  // ------------------------------------------------------------------- changes

  private ready() {
    if (this.folder() !== 'ok') throw new ServiceError('filesFolder');
  }
  private write(f: KeptFile) {
    writePrivate(join(this.dir, `${f.id}.json`), `${JSON.stringify(f)}\n`);
    this.all().set(f.id, f);
  }

  /** Keeps what the browser sends; `size` = what it says. */
  async add(from: Readable, size: number, about: NewFile, by = ''): Promise<KeptFile> {
    if (!Number.isInteger(size) || size <= 0) throw new ServiceError('input');
    if (size > FILE_MAX) throw new ServiceError('fileSize');
    const name = cleanName(about.name);
    if (!FILE_KINDS.includes(about.kind) || !CUSTOMER.test(about.customer))
      throw new ServiceError('input');
    const of = about.of && about.project ? cleanPlace(about.of) : undefined;
    this.ready();
    this.marked();
    if (this.all().size >= MAX_FILES || !hasRoom(this.dir, size)) throw new ServiceError('noRoom');
    const id = randomBytes(8).toString('hex');
    const part = join(this.dir, `.${id}.part`);
    const hash = createHash('sha256');
    let got = 0;
    const count = new Transform({
      transform: (chunk: Buffer, _e, done) => {
        got += chunk.length;
        if (got > size) return done(new ServiceError('input'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(from, count, createWriteStream(part, { mode: 0o600, flags: 'wx' }));
      if (got !== size) throw new ServiceError('input');
      return this.take(part, {
        ...{ id, name, size, kind: about.kind, customer: about.customer },
        ...(about.project && { project: about.project }),
        ...(about.record && about.project && { record: true as const }),
        ...(of && { of }),
        ...{ at: new Date(this.now()).toISOString(), ...(by && { by }) },
        sha256: hash.digest('hex'),
      });
    } catch (e) {
      rmSync(part, { force: true });
      throw e;
    }
  }

  /** Gives a file that lies whole beside the others its place. */
  private take(part: string, f: Omit<KeptFile, 'type'>): KeptFile {
    const fd = openSync(part, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    const type = shownType(startOf(part));
    const kept: KeptFile = { ...f, ...(type && { type }) };
    // First what it is: a file nothing is known about would stay for ever.
    writePrivate(join(this.dir, `${f.id}.json`), `${JSON.stringify(kept)}\n`);
    renameSync(part, join(this.dir, f.id));
    this.all().set(f.id, kept);
    return kept;
  }

  change({ id, was, name, kind, note, project, of, until, warn, settled }: FileChange) {
    this.ready();
    const next = { ...this.get(id) };
    // Somebody else was faster: theirs must not go without a word.
    if (was && next.removed) throw new ServiceError('fileGone');
    if (was && (was.name !== next.name || was.note !== (next.note ?? '')))
      throw new ServiceError('fileNewer');
    if (name !== undefined) next.name = cleanName(name);
    if (kind !== undefined) {
      if (!FILE_KINDS.includes(kind)) throw new ServiceError('input');
      next.kind = kind;
    }
    if (note !== undefined) {
      const text = cleanNote(note);
      if (text) next.note = text;
      else delete next.note;
    }
    if (project !== undefined && project !== (next.project ?? '')) {
      if (project && !PROJECT.test(project)) throw new ServiceError('input');
      // It is the record of the one it was signed for.
      delete next.record;
      delete next.of;
      if (project) next.project = project;
      else delete next.project;
    }
    if (of !== undefined) {
      if (of && next.project) next.of = cleanPlace(of);
      else delete next.of;
    }
    if (until !== undefined && until !== (next.until ?? '')) {
      if (until && !isDay(until)) throw new ServiceError('input');
      delete next.settled;
      if (until) next.until = until;
      else delete next.until;
    }
    if (warn !== undefined) {
      if (!FILE_WARNS.includes(warn)) throw new ServiceError('input');
      if (warn === FILE_WARN) delete next.warn;
      else next.warn = warn;
    }
    if (settled !== undefined) {
      if (settled && next.until) next.settled = true;
      else delete next.settled;
    }
    this.write(next);
  }

  remove(id: string, by = '') {
    this.ready();
    const at = new Date(this.now()).toISOString();
    this.write({ ...this.get(id), removed: { at, ...(by && { by }) } });
  }
  back(id: string) {
    this.ready();
    const next = { ...this.get(id) };
    delete next.removed;
    this.write(next);
  }
  purge(id: string) {
    this.ready();
    this.get(id);
    // The bytes first: what is left then is only a note about nothing.
    rmSync(join(this.dir, id), { force: true });
    rmSync(join(this.dir, `${id}.json`), { force: true });
    this.all().delete(id);
  }
  /** What was removed long enough ago goes for good. */
  clear() {
    const until = this.now() - FILE_REMOVED_DAYS * DAY;
    for (const f of this.list((x) => !!x.removed && Date.parse(x.removed.at) < until)) {
      this.purge(f.id);
      this.log(`Files: one that was removed ${FILE_REMOVED_DAYS} days ago is deleted`);
    }
  }

  /** The project belongs to another customer now, and its files with it. */
  follow(project: string, customer: string) {
    if (this.folder() === 'missing') throw new ServiceError('filesFolder');
    const mine = this.list((f) => f.project === project && f.customer !== customer);
    if (mine.length > 0) this.ready();
    for (const f of mine) this.write({ ...f, customer });
  }
  /** The project is deleted for good; what was kept for it stays with the customer. */
  detach(project: string) {
    if (this.folder() !== 'ok') return;
    for (const f of this.list((x) => x.project === project)) this.change({ id: f.id, project: '' });
  }
  /** The customer leaves. */
  forget(customer: string) {
    const mine = this.list((f) => f.customer === customer);
    // Not there: they would come back with the folder.
    if (this.folder() !== 'ok' && this.known) throw new ServiceError('filesFolder');
    for (const f of mine) this.purge(f.id);
  }

  open(id: string): { file: KeptFile; stream: () => Readable; type: string | null } {
    const file = this.get(id);
    const path = join(this.dir, id);
    if (!existsSync(path)) throw new ServiceError('notFound');
    const type = file.type ? SHOWN_TYPES[file.type] : null;
    return { file, type, stream: () => createReadStream(path) };
  }

  // ------------------------------------------------------------------- out of a backup

  static read(text: string): KeptFile | null {
    try {
      const v: unknown = JSON.parse(text);
      return isKept(v) ? v : null;
    } catch {
      return null;
    }
  }
  /** Brings one back, with its bytes; one that is here and not removed stays as it is. */
  takeBack(f: KeptFile, data: Buffer) {
    this.ready();
    if (createHash('sha256').update(data).digest('hex') !== f.sha256 || data.length !== f.size)
      throw new ServiceError('backupDamaged');
    const here = this.all().get(f.id);
    if (here) return here.removed ? this.back(f.id) : undefined;
    this.marked();
    if (!hasRoom(this.dir, data.length)) throw new ServiceError('noRoom');
    const part = join(this.dir, `.${f.id}.part`);
    writeBinaryPrivate(part, data);
    const kept: KeptFile = { ...f, name: cleanName(f.name) };
    delete kept.type;
    delete kept.removed;
    this.take(part, kept);
  }
}

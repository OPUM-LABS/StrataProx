// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { DeletedProject, ProjectInfo, StoredProject } from '../src/lib/serviceTypes.ts';
import type { RestoreState } from '../src/lib/backupTypes.ts';
import { nothingIn, isEmptyProject } from '../src/lib/emptyProject.ts';
import type { Locale } from '../src/i18n/types.ts';
import { completeTasks, nightReport, type NightItem } from '../src/lib/nightly.ts';
import { handDevices, lookAgain } from '../src/engine/handDevices.ts';
import { machinesChanged } from '../src/engine/otherCluster.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { applyRead } from '../src/engine/applyRead.ts';
import { dayOf, same, type DaySummary } from '../src/engine/readHistory.ts';
import type { HandDevice } from '../src/model/schema.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { setAside, writePrivate } from './privateFile.ts';
import type { Night } from './nightText.ts';
import { ServiceError } from './servers.ts';

/**
 * The projects of the self-hosted edition (PLAN.md v2.0, decision (a)): kept here, so every
 * browser that signs in sees the same ones. The page keeps only a copy.
 *
 * Each project is a project file (the export format) with a revision that goes up with every
 * save. A save names the revision it was based on; one based on an older revision is refused,
 * so a browser never writes over what another one saved in between. Older revisions are kept,
 * fewer the older they are, and a deleted project is moved aside, not removed.
 *
 * Every revision also has a tag, and a project knows the tags of those before it. After a
 * backup of the data folder was put back, the numbers start over; the tags tell the browsers
 * that their copy is not an older one of the same line.
 */

/** Of the revisions kept: the newest ones, whenever they were saved. */
export const KEPT_NEWEST = 5;
/** Those before a reset, a restore, the end of a change or other servers. */
export const KEPT_MARKED = 20;
/** Those somebody saved on purpose, with a name. */
export const KEPT_NAMED = 50;
const MINUTE = 60_000;
/** Then the last one of every ten minutes for three hours, of every hour for a day, of every day. */
const KEPT_STEPS = [
  { every: 10 * MINUTE, for: 180 * MINUTE },
  { every: 60 * MINUTE, for: 24 * 60 * MINUTE },
  { every: 24 * 60 * MINUTE, for: 30 * 24 * 60 * MINUTE },
];
/** Tags of older revisions a project remembers. */
const KEPT_TAGS = 500;
/** Deleted projects kept, the oldest go first. */
/** How many IDs are remembered of what was deleted for good. */
const KEPT_PURGED = 2000;
const KEPT_DELETED = 50;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A deleted project's folder: when, then its id. */
const DELETED = /^[0-9TZ-]{20,30}-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

interface Saved {
  revision: number;
  savedAt: string;
  text: string;
  /** Saved by the nightly read, not by someone. */
  byRead?: true;
  /** Who saved it, when several people can sign in. */
  by?: string;
  /** It is an older version put back: when that one was saved. */
  back?: string;
  /** The state before a reset, a restore, the end of a change or other servers: kept longer. */
  marked?: true;
  /** What somebody called this version, to find it again: it stays longest. */
  label?: string;
  /** One tag per revision so far, this one's last; missing = saved before there were tags. */
  tags?: string[];
}

export class Projects {
  private readonly dir: string;
  private readonly history: string;
  private readonly deleted: string;
  /** IDs of what was deleted for good, nothing else: a browser that has a copy drops it. */
  private readonly purged: string;
  private index = new Map<string, ProjectInfo>();
  /** By project, the connections it uses. */
  private readonly uses = new Map<string, string[]>();
  /**
   * Whether this connection may tell something about this project. A project says itself what it
   * uses; that a project of one customer reads the servers of another one must never happen.
   */
  belongs: (project: string, server: string) => boolean = () => true;
  /** The kept revisions of a project, newest first, once they were asked for. */
  private readonly older = new Map<string, ProjectInfo[]>();
  private last = '';
  /** Made once with the data: the page tells by it that it still talks to the same service. */
  private readonly service: string;
  /** Changes with every save and every start, so a page takes the list only when it changed. */
  private readonly started = randomBytes(4).toString('hex');
  private changes = 0;

  private readonly log: (line: string) => void;

  private readonly now: () => number;

  constructor(
    dataDir: string,
    log: (line: string) => void = () => undefined,
    now: () => number = Date.now,
  ) {
    this.log = log;
    this.now = now;
    this.dir = join(dataDir, 'projects');
    this.history = join(this.dir, 'history');
    this.deleted = join(this.dir, 'deleted');
    this.purged = join(this.dir, 'purged');
    for (const d of [this.dir, this.history, this.deleted])
      mkdirSync(d, { recursive: true, mode: 0o700 });
    const idFile = join(this.dir, 'service-id');
    if (!existsSync(idFile)) writePrivate(idFile, `${randomBytes(8).toString('hex')}\n`);
    this.service = readFileSync(idFile, 'utf8').trim();
    for (const name of readdirSync(this.dir)) {
      const id = name.replace(/\.json$/, '');
      if (!ID.test(id) || name === id) continue;
      const saved = this.read(id) ?? this.repair(id);
      if (saved) this.put(id, saved);
    }
  }

  private put(id: string, saved: Saved) {
    this.index.set(id, infoOf(id, saved));
    this.uses.set(id, connectionsIn(saved.text));
  }

  ids = (): string[] => [...this.index.keys()];
  /** The projects that use a connection. */
  using = (server: string): string[] =>
    this.ids().filter((id) => this.uses.get(id)?.includes(server));
  connections = (id: string): string[] => this.uses.get(id) ?? [];
  nameOf = (id: string): string => this.index.get(id)?.name ?? '';

  /** A damaged project: its file is set aside, and the newest kept revision takes its place. */
  private repair(id: string): Saved | null {
    setAside(this.file(id), this.log);
    const dir = join(this.history, id);
    const names = existsSync(dir) ? readdirSync(dir).filter((n) => REVISION.test(n)) : [];
    for (const name of names.sort().reverse()) {
      const kept = this.readKept(id, name);
      if (!kept) continue;
      // Past the lost one, whose number a browser may know.
      const saved: Saved = { ...kept, revision: kept.revision + 2, tags: tagged(kept.tags) };
      writePrivate(this.file(id), JSON.stringify(saved));
      this.log(`Project ${id}: its version of ${kept.savedAt} took the place of the damaged one`);
      return saved;
    }
    this.log(`Project ${id}: no older version to put in its place`);
    return null;
  }

  private file(id: string) {
    return join(this.dir, `${id}.json`);
  }

  private read(id: string): Saved | null {
    try {
      const saved = JSON.parse(readFileSync(this.file(id), 'utf8')) as Saved;
      return typeof saved.text === 'string' && Number.isInteger(saved.revision) ? saved : null;
    } catch {
      return null;
    }
  }

  /** A kept revision by its file name; null when it cannot be read. */
  private readKept(id: string, name: string): Saved | null {
    try {
      const saved = JSON.parse(readFileSync(join(this.history, id, name), 'utf8')) as Saved;
      return typeof saved.text === 'string' && Number.isInteger(saved.revision) ? saved : null;
    } catch {
      return null;
    }
  }

  /**
   * Every project, newest change first, and the version of this list. `deleted` names those
   * someone deleted: a project that is only missing here is not one of them.
   */
  list(): {
    service: string;
    version: string;
    projects: ProjectInfo[];
    deleted: string[];
    purged: string[];
  } {
    const projects = [...this.index.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    const version = `${this.started}:${this.changes}`;
    const deleted = readdirSync(this.deleted).flatMap((key) => {
      const id = DELETED.exec(key)?.[1];
      return id && !this.index.has(id) ? [id] : [];
    });
    return {
      ...{ service: this.service, version, projects, deleted: [...new Set(deleted)] },
      purged: this.gone().filter((id) => !this.index.has(id)),
    };
  }
  private gone = (): string[] =>
    existsSync(this.purged)
      ? readFileSync(this.purged, 'utf8')
          .split('\n')
          .filter((id) => ID.test(id))
      : [];

  get(id: string): StoredProject {
    if (!ID.test(id)) throw new ServiceError('input');
    const saved = this.read(id);
    if (!saved) throw new ServiceError('notFound');
    return stored(id, saved);
  }

  /**
   * Saves a project. `base` is the revision the page changed, null for a new project, and `tag`
   * that revision's tag. The new revision, or 'conflict' with the current one when someone
   * saved in between.
   */
  save(
    id: string,
    base: number | null,
    text: string,
    {
      byRead = false,
      tag = '',
      by = '',
      back = '',
    }: { byRead?: boolean; tag?: string; by?: string; back?: string } = {},
  ): { revision: number; tag: string } | { conflict: StoredProject } {
    if (!ID.test(id)) throw new ServiceError('input');
    const parsed = parseProjectFile(text);
    if (!parsed.ok) throw new ServiceError('input');
    const now = this.read(id);
    const same = now && sameProject(now.text, text);
    const current = tagOf(now);
    if ((now?.revision ?? null) !== base || (tag && current && tag !== current)) {
      // The page took the same read as the nightly run or “Read now” did here: no conflict.
      if (same) return { revision: now.revision, tag: current };
      if (now) return { conflict: stored(id, now) };
      // Deleted elsewhere, or never there: a save based on a revision cannot bring it back.
      throw new ServiceError('notFound');
    }
    if (same) return { revision: now.revision, tag: current };
    // One night's read replaces the one before, so the reads push no one's work out of the
    // kept revisions.
    if (now && !(byRead && now.byRead)) this.keep(id, now, landmark(now.text, text));
    // A damaged file nobody has set aside yet.
    if (!now && existsSync(this.file(id))) setAside(this.file(id), this.log);
    const saved: Saved = {
      revision: (now?.revision ?? 0) + 1,
      savedAt: this.stamp(),
      text,
      ...(byRead && { byRead: true as const }),
      ...(by && { by }),
      ...(back && { back }),
      tags: tagged(now?.tags),
    };
    writePrivate(this.file(id), JSON.stringify(saved));
    this.put(id, saved);
    this.changes++;
    if (!now) this.log(`Project added: ${parsed.project.config.meta.name}`);
    return { revision: saved.revision, tag: tagOf(saved) };
  }

  /**
   * A good read of a server: every project that follows it takes the facts of its servers, as
   * a new revision, so it can be undone. The plan itself stays as it is.
   */
  takeRead(server: string, text: string): string[] {
    const updated: string[] = [];
    for (const id of this.index.keys()) {
      const now = this.read(id);
      if (!now || !now.text.includes(server)) continue;
      const parsed = parseProjectFile(now.text);
      if (!parsed.ok) continue;
      // A state somebody kept shows how it was then.
      if (parsed.project.config.meta.kept) continue;
      const { follows, followsBackup } = parsed.project;
      if (follows !== server && followsBackup !== server) continue;
      if (!this.belongs(id, server)) continue;
      const read = applyRead(parsed.project, text);
      const next = completeTasks(read ?? parsed.project, new Date(this.now())) ?? read;
      if (!next) continue;
      const r = this.save(id, now.revision, serializeProject(next), { byRead: true });
      if ('revision' in r) {
        updated.push(id);
        this.log(`Project updated from the read: ${parsed.project.config.meta.name}`);
      }
    }
    return updated;
  }

  /** What the projects that follow a server say after the nightly read. */
  nightReports(
    locale: Locale,
    days: (server: string) => DaySummary[] = () => [],
    /** Holes in what is installed on all it is connected to, when they are looked for. */
    holes: (servers: string[], byHand: HandDevice[]) => NightItem[] = () => [],
  ): Night[] {
    const out: Night[] = [];
    const show = (day: string) =>
      new Date(`${day}T00:00:00Z`).toLocaleDateString(locale === 'de' ? 'de-CH' : 'en-GB', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      });
    for (const { id } of this.list().projects) {
      const now = this.read(id);
      const parsed = now && parseProjectFile(now.text);
      if (!parsed?.ok || parsed.project.config.meta.kept) continue;
      const { devices } = parsed.project;
      const mine = (s: string | undefined) => (s && this.belongs(id, s) ? s : undefined);
      const follows = mine(parsed.project.follows);
      const connected = this.connections(id).filter((s) => this.belongs(id, s));
      const byHand = handDevices(devices);
      const found = holes(connected, byHand);
      const look = lookAgain(byHand, dayOf(new Date(this.now())), locale);
      if (!follows) {
        // Without the servers nothing else is known of it.
        const project = parsed.project.config.meta.name;
        if (found.length + look.length > 0)
          out.push({ id, project, problems: found, due: look, stalled: [], ready: [], done: [] });
        continue;
      }
      const kept = (() => {
        try {
          return days(follows);
        } catch {
          // The connection is gone; the project does not know yet.
          return [];
        }
      })();
      const report = nightReport(parsed.project, new Date(this.now()), locale, show, kept);
      out.push({
        ...{ id, ...report },
        problems: [...report.problems, ...found],
        due: [...report.due, ...look],
      });
    }
    return out;
  }

  /** Moves a project aside, with its revisions. `base` as for a save. */
  remove(id: string, base: number): { ok: true } | { conflict: StoredProject } {
    const now = this.get(id);
    if (now.revision !== base) return { conflict: now };
    const name = this.index.get(id)?.name ?? id;
    const into = join(this.deleted, `${this.stamp().replace(/[:.]/g, '-')}-${id}`);
    mkdirSync(into, { mode: 0o700 });
    writePrivate(join(into, 'deleted.json'), JSON.stringify({ deletedAt: this.stamp() }));
    renameSync(this.file(id), join(into, 'project.json'));
    if (existsSync(join(this.history, id)))
      renameSync(join(this.history, id), join(into, 'history'));
    this.index.delete(id);
    this.uses.delete(id);
    this.older.delete(id);
    this.changes++;
    this.log(`Project deleted: ${name}`);
    this.prune(this.deleted, KEPT_DELETED);
    return { ok: true };
  }

  /** The revision before a save, kept so a bad change can be undone. */
  private keep(id: string, saved: Saved, marked: boolean) {
    const dir = join(this.history, id);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    // The tags are with the current one.
    // It can have been named while it was the current one.
    const label = saved.label ?? this.readKept(id, fileOf(saved.revision))?.label;
    const kept: Saved = {
      ...{ ...saved, ...(marked && { marked: true as const }), ...(label && { label }) },
      tags: undefined,
    };
    writePrivate(join(dir, fileOf(saved.revision)), JSON.stringify(kept));
    const all = [
      infoOf(id, kept),
      ...this.revisions(id).filter((r) => r.revision !== saved.revision),
    ].sort((a, b) => b.revision - a.revision);
    const stay = keptRevisions(all, this.now());
    for (const r of all)
      if (!stay.has(r.revision)) rmSync(join(dir, fileOf(r.revision)), { force: true });
    this.older.set(
      id,
      all.filter((r) => stay.has(r.revision)),
    );
  }

  /** Keeps the project as it is now under a name, to come back to it. */
  mark(id: string, name: string): { revision: number } {
    if (!ID.test(id)) throw new ServiceError('input');
    const label = name.trim();
    // eslint-disable-next-line no-control-regex
    if (!label || label.length > 80 || /[\u0000-\u001f]/.test(label))
      throw new ServiceError('input');
    const now = this.read(id);
    if (!now) throw new ServiceError('notFound');
    this.keep(id, { ...now, label }, false);
    this.log(`Version ${now.revision} kept: ${this.nameOf(id)}`);
    return { revision: now.revision };
  }

  /** A time that sorts as text and stays unique, unless the clock was far off. */
  private stamp(): string {
    const at = this.now();
    const last = Date.parse(this.last);
    this.last = new Date(at <= last && last - at < 60_000 ? last + 1 : at).toISOString();
    return this.last;
  }

  /** Keeps the newest `count` entries of a folder; their names sort by age. */
  private prune(dir: string, count: number) {
    const names = readdirSync(dir)
      .filter((n) => !n.endsWith('.new'))
      .sort();
    for (const n of names.slice(0, Math.max(0, names.length - count)))
      rmSync(join(dir, n), { recursive: true, force: true });
  }

  /** The kept revisions of a project, newest first, without the current one. */
  revisions(id: string): ProjectInfo[] {
    if (!ID.test(id)) throw new ServiceError('input');
    const known = this.older.get(id);
    if (known) return known;
    const dir = join(this.history, id);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
    const all = readdirSync(dir)
      .filter((n) => REVISION.test(n))
      .sort()
      .reverse()
      .flatMap((n) => {
        // One that cannot be read hides none of the others.
        const saved = this.readKept(id, n);
        return saved ? [infoOf(id, saved)] : [];
      });
    this.older.set(id, all);
    return all;
  }

  /** A kept revision of a project. */
  revision(id: string, revision: number): StoredProject {
    if (!ID.test(id) || !Number.isInteger(revision) || revision < 1)
      throw new ServiceError('input');
    const saved = this.readKept(id, fileOf(revision));
    if (!saved) throw new ServiceError('notFound');
    return stored(id, saved);
  }

  /**
   * Makes a kept revision the current one, as a new revision: the current one is kept as well,
   * so restoring can itself be undone. `base` as for a save.
   */
  restore(
    id: string,
    base: number,
    revision: number,
    by = '',
  ): { revision: number } | { conflict: StoredProject } {
    const old = this.revision(id, revision);
    const now = this.read(id);
    const r = this.save(id, base, old.text, {
      by,
      back: this.readKept(id, fileOf(revision))?.savedAt ?? '',
    });
    // Whatever was restored over stays findable.
    if ('revision' in r && now && now.revision !== r.revision) this.keep(id, now, true);
    if ('revision' in r)
      this.log(`Project restored: ${this.index.get(id)?.name ?? id}, ${revision}`);
    return r;
  }

  /** What a backup of StrataProx has of a project, next to what is here (restore.ts). */
  besides(id: string, file: string): { state: RestoreState; name: string; savedAt: string } | null {
    const theirs = savedIn(file);
    if (!ID.test(id) || !theirs) return null;
    const { name, savedAt } = infoOf(id, theirs);
    const now = this.read(id);
    const state = ((): RestoreState => {
      if (!now) return this.wasDeleted(id) || this.gone().includes(id) ? 'gone' : 'new';
      if (sameProject(now.text, theirs.text)) return 'same';
      const [mine, other] = [tagOf(now), tagOf(theirs)];
      if (other && now.tags?.includes(other)) return 'older';
      return mine && theirs.tags?.includes(mine) ? 'newer' : 'different';
    })();
    return { state, name, savedAt };
  }

  /**
   * Takes a project out of a backup: `file` is its file there, `history` the folder with its older
   * versions. One that is here gets it as its newest version, so the one of now can be put back.
   */
  takeBack(id: string, file: string, history: string, by = '', change = (text: string) => text) {
    const theirs = savedIn(file);
    if (!ID.test(id) || !theirs) throw new ServiceError('input');
    const text = change(theirs.text);
    const now = this.read(id);
    if (now) {
      const r = this.save(id, now.revision, text, { by });
      if ('revision' in r && now.revision !== r.revision) this.keep(id, now, true);
      return;
    }
    if (!parseProjectFile(text).ok) throw new ServiceError('input');
    const into = join(this.history, id);
    rmSync(into, { recursive: true, force: true });
    for (const n of existsSync(history)
      ? readdirSync(history).filter((x) => REVISION.test(x))
      : []) {
      const kept = savedIn(join(history, n));
      if (!kept) continue;
      mkdirSync(into, { recursive: true, mode: 0o700 });
      writePrivate(join(into, n), JSON.stringify({ ...kept, text: change(kept.text) }));
    }
    // Past every number a browser may still know it by.
    const saved: Saved = {
      ...theirs,
      text,
      revision: theirs.revision + 1,
      tags: tagged(theirs.tags),
    };
    writePrivate(this.file(id), JSON.stringify(saved));
    this.older.delete(id);
    this.put(id, saved);
    this.changes++;
    this.log(`Project taken from a backup: ${this.index.get(id)!.name}`);
  }

  /** The same beside the one that is here, under another name; it follows no server. Its new ID. */
  takeBeside(file: string, suffix: string, by = ''): string {
    const theirs = savedIn(file);
    const parsed = theirs && parseProjectFile(theirs.text);
    if (!parsed?.ok) throw new ServiceError('input');
    const { project } = parsed;
    const { meta } = project.config;
    meta.name = `${meta.name.slice(0, 80 - suffix.length - 1).trim()} ${suffix}`;
    // Two would take the same reads and send the same messages.
    delete project.follows;
    delete project.followsBackup;
    const id = randomUUID();
    this.save(id, null, serializeProject(project), { by });
    return id;
  }

  /** Whether nobody has put anything into it: the first one of every StrataProx begins like that. */
  empty = (id: string): boolean => {
    const saved = this.read(id);
    const parsed = saved && parseProjectFile(saved.text);
    return !!parsed?.ok && isEmptyProject(parsed.project);
  };
  allEmpty = (): boolean => this.ids().every(this.empty);

  /** Deleted projects that are still kept, the newest first. */
  deletedProjects(): DeletedProject[] {
    const out: DeletedProject[] = [];
    for (const key of readdirSync(this.deleted).sort().reverse()) {
      const id = DELETED.exec(key)?.[1];
      if (!id) continue;
      try {
        const saved = JSON.parse(
          readFileSync(join(this.deleted, key, 'project.json'), 'utf8'),
        ) as Saved;
        const { deletedAt } = JSON.parse(
          readFileSync(join(this.deleted, key, 'deleted.json'), 'utf8'),
        ) as { deletedAt: string };
        out.push({ ...infoOf(id, saved), key, deletedAt });
      } catch {
        // Half moved, or from before deleted.json: not offered.
      }
    }
    return out;
  }

  /** Which project a deleted one was; null = no such name. */
  deletedId = (key: string): string | null => DELETED.exec(key)?.[1] ?? null;

  /** Whether a deleted project of this ID is still kept, readable or not. */
  wasDeleted = (id: string): boolean =>
    readdirSync(this.deleted).some((key) => DELETED.exec(key)?.[1] === id);

  /** Deletes for good: the project and every version of it, everything kept under its id. */
  purge(id: string) {
    if (!ID.test(id)) throw new ServiceError('input');
    if (this.index.has(id)) throw new ServiceError('exists');
    for (const key of readdirSync(this.deleted))
      if (DELETED.exec(key)?.[1] === id)
        rmSync(join(this.deleted, key), { recursive: true, force: true });
    rmSync(join(this.history, id), { recursive: true, force: true });
    writePrivate(this.purged, [...this.gone().slice(-KEPT_PURGED), id, ''].join('\n'));
    this.changes++;
    this.log(`Project deleted for good: ${id}`);
  }

  /** Brings a deleted project back, with its revisions. */
  undelete(key: string): { id: string } {
    const id = DELETED.exec(key)?.[1];
    if (!id) throw new ServiceError('input');
    const from = join(this.deleted, key);
    if (!existsSync(join(from, 'project.json'))) throw new ServiceError('notFound');
    if (this.index.has(id)) throw new ServiceError('exists');
    if (existsSync(join(from, 'history')))
      renameSync(join(from, 'history'), join(this.history, id));
    renameSync(join(from, 'project.json'), this.file(id));
    rmSync(from, { recursive: true, force: true });
    this.older.delete(id);
    const saved = this.read(id)!;
    this.put(id, saved);
    this.changes++;
    this.log(`Project brought back: ${this.index.get(id)!.name}`);
    return { id };
  }
}

/** A saved project in a file; null when it cannot be read. */
function savedIn(file: string): Saved | null {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Saved;
    return typeof saved.text === 'string' && Number.isInteger(saved.revision) && typeof saved.savedAt === 'string' ? saved : null; // prettier-ignore
  } catch {
    return null;
  }
}

const REVISION = /^\d{8}\.json$/;
const fileOf = (revision: number) => `${String(revision).padStart(8, '0')}.json`;
const tagOf = (saved: Saved | null | undefined) => saved?.tags?.at(-1) ?? '';
/** The tags with one more, for a new revision. */
const tagged = (tags: string[] = []) => [
  ...tags.slice(1 - KEPT_TAGS),
  randomBytes(6).toString('hex'),
];
const stored = (id: string, saved: Saved): StoredProject => ({
  id,
  revision: saved.revision,
  text: saved.text,
  ...(saved.tags && { tags: saved.tags }),
  ...(saved.by && !saved.byRead && { by: saved.by }),
  ...(saved.byRead && { byRead: true as const }),
  ...(saved.back && { back: saved.back }),
});

/**
 * Which revisions stay. An evening of clicking must not push out yesterday's design, so of the
 * older ones only the last of every step of time stays.
 */
export function keptRevisions(
  all: readonly Pick<ProjectInfo, 'revision' | 'savedAt' | 'marked' | 'label'>[],
  now: number,
): Set<number> {
  const newest = [...all].sort((a, b) => b.revision - a.revision);
  const stay = new Set(newest.slice(0, KEPT_NEWEST).map((r) => r.revision));
  for (const r of newest.filter((x) => x.marked).slice(0, KEPT_MARKED)) stay.add(r.revision);
  for (const r of newest.filter((x) => x.label).slice(0, KEPT_NAMED)) stay.add(r.revision);
  // How it was at the very beginning, such as right after an import.
  const first = newest.at(-1);
  if (first) stay.add(first.revision);
  for (const step of KEPT_STEPS) {
    const seen = new Set<number>();
    for (const r of newest) {
      const at = Date.parse(r.savedAt);
      if (now - at > step.for) continue;
      const slot = Math.floor(at / step.every);
      if (!seen.has(slot)) stay.add(r.revision);
      seen.add(slot);
    }
  }
  return stay;
}

/**
 * Whether a save replaces the design as a whole, ends a change, or is about other servers than
 * before: the state before it matters.
 */
function landmark(before: string, after: string): boolean {
  // An empty one is nothing to go back to: a reset is saved in two goes, and only the first counts.
  const was = parseProjectFile(before);
  if (was.ok && nothingIn(was.project)) return false;
  const of = (text: string) => {
    const { project } = JSON.parse(text) as {
      project?: Partial<Pick<ProjectData, 'follows' | 'followsBackup' | 'servers' | 'history'>> & {
        config?: { meta?: { createdAt?: string } };
      };
    };
    return {
      made: project?.config?.meta?.createdAt,
      changes: project?.history?.length ?? 0,
      reads: `${project?.follows ?? ''} ${project?.followsBackup ?? ''}`,
      servers: project?.servers ?? {},
    };
  };
  try {
    const [a, b] = [of(before), of(after)];
    return (
      a.made !== b.made ||
      a.changes !== b.changes ||
      a.reads !== b.reads ||
      machinesChanged(a.servers, b.servers)
    );
  } catch {
    return false;
  }
}

/** The same project, whenever it was exported. */
function sameProject(a: string, b: string): boolean {
  const project = (t: string) => (JSON.parse(t) as { project?: unknown }).project;
  try {
    return same(project(a), project(b));
  } catch {
    return false;
  }
}

/** The connections a project says it uses. */
export function connectionsIn(text: string): string[] {
  try {
    const p = (
      JSON.parse(text) as {
        project?: {
          follows?: unknown;
          followsBackup?: unknown;
          devices?: { connection?: unknown }[];
        };
      }
    ).project;
    const all = [p?.follows, p?.followsBackup, ...(p?.devices ?? []).map((d) => d.connection)];
    return [...new Set(all.filter((c): c is string => typeof c === 'string'))];
  } catch {
    return [];
  }
}

function infoOf(id: string, saved: Saved): ProjectInfo {
  let name = id;
  let change = '';
  try {
    const { project } = JSON.parse(saved.text) as {
      project?: { config?: { meta?: { name?: unknown } }; change?: { name?: unknown } };
    };
    const meta = project?.config?.meta;
    if (typeof meta?.name === 'string') name = meta.name;
    if (typeof project?.change?.name === 'string') change = project.change.name;
  } catch {
    // Checked when it was saved.
  }
  return {
    id,
    name,
    revision: saved.revision,
    savedAt: saved.savedAt,
    ...(saved.byRead && { byRead: true }),
    ...(saved.by && { by: saved.by }),
    ...(saved.marked && { marked: true }),
    ...(saved.label && { label: saved.label }),
    ...(change && { change }),
    ...(saved.tags && { tag: tagOf(saved) }),
  };
}

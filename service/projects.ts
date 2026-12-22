import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { DeletedProject, ProjectInfo, StoredProject } from '../src/lib/serviceTypes.ts';
import type { Locale } from '../src/i18n/types.ts';
import { completeTasks, nightReport } from '../src/lib/nightly.ts';
import { applyRead, same } from '../src/engine/readHistory.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { writePrivate } from './privateFile.ts';
import type { Night } from './mail.ts';
import { ServiceError } from './servers.ts';

/**
 * The projects of the self-hosted edition (PLAN.md v2.0, decision (a)): kept here, so every
 * browser that signs in sees the same ones. The page keeps only a copy.
 *
 * Each project is a project file (the export format) with a revision that goes up with every
 * save. A save names the revision it was based on; one based on an older revision is refused,
 * so a browser never writes over what another one saved in between. The last revisions of
 * every project are kept, and a deleted project is moved aside, not removed.
 */

/** Revisions kept per project, besides the current one. */
export const KEPT_REVISIONS = 20;
/** Deleted projects kept, the oldest go first. */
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
}

export class Projects {
  private readonly dir: string;
  private readonly history: string;
  private readonly deleted: string;
  private index = new Map<string, ProjectInfo>();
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
    for (const d of [this.dir, this.history, this.deleted])
      mkdirSync(d, { recursive: true, mode: 0o700 });
    const idFile = join(this.dir, 'service-id');
    if (!existsSync(idFile)) writePrivate(idFile, `${randomBytes(8).toString('hex')}\n`);
    this.service = readFileSync(idFile, 'utf8').trim();
    for (const name of readdirSync(this.dir)) {
      const id = name.replace(/\.json$/, '');
      if (!ID.test(id) || name === id) continue;
      const saved = this.read(id);
      if (saved) this.index.set(id, infoOf(id, saved));
    }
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

  /** Every project, newest change first, and the version of this list. */
  list(): { service: string; version: string; projects: ProjectInfo[] } {
    const projects = [...this.index.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    return { service: this.service, version: `${this.started}:${this.changes}`, projects };
  }

  get(id: string): StoredProject {
    if (!ID.test(id)) throw new ServiceError('input');
    const saved = this.read(id);
    if (!saved) throw new ServiceError('notFound');
    return { id, revision: saved.revision, text: saved.text };
  }

  /**
   * Saves a project. `base` is the revision the page changed, null for a new project. The new
   * revision, or 'conflict' with the current one when someone saved in between.
   */
  save(
    id: string,
    base: number | null,
    text: string,
    byRead = false,
  ): { revision: number } | { conflict: StoredProject } {
    if (!ID.test(id)) throw new ServiceError('input');
    const parsed = parseProjectFile(text);
    if (!parsed.ok) throw new ServiceError('input');
    const now = this.read(id);
    if ((now?.revision ?? null) !== base) {
      // The page took the same read as the nightly run or “Read now” did here: no conflict.
      if (now && sameProject(now.text, text)) return { revision: now.revision };
      if (now) return { conflict: { id, revision: now.revision, text: now.text } };
      // Deleted elsewhere, or never there: a save based on a revision cannot bring it back.
      throw new ServiceError('notFound');
    }
    if (now && sameProject(now.text, text)) return { revision: now.revision };
    // One night's read replaces the one before, so the reads push no one's work out of the
    // kept revisions.
    if (now && !(byRead && now.byRead)) this.keep(id, now);
    const saved: Saved = {
      revision: (now?.revision ?? 0) + 1,
      savedAt: stamp(),
      text,
      ...(byRead && { byRead: true as const }),
    };
    writePrivate(this.file(id), JSON.stringify(saved));
    this.index.set(id, infoOf(id, saved));
    this.changes++;
    if (!now) this.log(`Project added: ${parsed.project.config.meta.name}`);
    return { revision: saved.revision };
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
      if (!parsed.ok || parsed.project.follows !== server) continue;
      const read = applyRead(parsed.project, text);
      const next = completeTasks(read ?? parsed.project, new Date(this.now())) ?? read;
      if (!next) continue;
      const r = this.save(id, now.revision, serializeProject(next), true);
      if ('revision' in r) {
        updated.push(id);
        this.log(`Project updated from the read: ${parsed.project.config.meta.name}`);
      }
    }
    return updated;
  }

  /** What the projects that follow a server say after the nightly read. */
  nightReports(locale: Locale): Night[] {
    const out: Night[] = [];
    const show = (day: string) =>
      new Date(`${day}T00:00:00Z`).toLocaleDateString(locale === 'de' ? 'de-CH' : 'en-GB', {
        timeZone: 'UTC',
      });
    for (const { id } of this.list().projects) {
      const now = this.read(id);
      const parsed = now && parseProjectFile(now.text);
      if (!parsed?.ok || !parsed.project.follows) continue;
      out.push({ id, ...nightReport(parsed.project, new Date(this.now()), locale, show) });
    }
    return out;
  }

  /** Moves a project aside, with its revisions. `base` as for a save. */
  remove(id: string, base: number): { ok: true } | { conflict: StoredProject } {
    const now = this.get(id);
    if (now.revision !== base) return { conflict: now };
    const name = this.index.get(id)?.name ?? id;
    const into = join(this.deleted, `${stamp().replace(/[:.]/g, '-')}-${id}`);
    mkdirSync(into, { mode: 0o700 });
    writePrivate(join(into, 'deleted.json'), JSON.stringify({ deletedAt: stamp() }));
    renameSync(this.file(id), join(into, 'project.json'));
    if (existsSync(join(this.history, id)))
      renameSync(join(this.history, id), join(into, 'history'));
    this.index.delete(id);
    this.changes++;
    this.log(`Project deleted: ${name}`);
    this.prune(this.deleted, KEPT_DELETED);
    return { ok: true };
  }

  /** The revision before a save, kept so a bad change can be undone. */
  private keep(id: string, saved: Saved) {
    const dir = join(this.history, id);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writePrivate(
      join(dir, `${String(saved.revision).padStart(8, '0')}.json`),
      JSON.stringify(saved),
    );
    this.prune(dir, KEPT_REVISIONS);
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
    const dir = join(this.history, id);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
    return readdirSync(dir)
      .filter((n) => /^\d{8}\.json$/.test(n))
      .map((n) => infoOf(id, JSON.parse(readFileSync(join(dir, n), 'utf8')) as Saved))
      .reverse();
  }

  /** A kept revision of a project. */
  revision(id: string, revision: number): StoredProject {
    if (!ID.test(id) || !Number.isInteger(revision) || revision < 1)
      throw new ServiceError('input');
    try {
      const file = join(this.history, id, `${String(revision).padStart(8, '0')}.json`);
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Saved;
      return { id, revision: saved.revision, text: saved.text };
    } catch {
      throw new ServiceError('notFound');
    }
  }

  /**
   * Makes a kept revision the current one, as a new revision: the current one is kept as well,
   * so restoring can itself be undone. `base` as for a save.
   */
  restore(
    id: string,
    base: number,
    revision: number,
  ): { revision: number } | { conflict: StoredProject } {
    const old = this.revision(id, revision);
    const r = this.save(id, base, old.text);
    if ('revision' in r)
      this.log(`Project restored: ${this.index.get(id)?.name ?? id}, ${revision}`);
    return r;
  }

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
    const saved = this.read(id)!;
    this.index.set(id, infoOf(id, saved));
    this.changes++;
    this.log(`Project brought back: ${this.index.get(id)!.name}`);
    return { id };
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

function infoOf(id: string, saved: Saved): ProjectInfo {
  let name = id;
  try {
    const meta = (
      JSON.parse(saved.text) as { project?: { config?: { meta?: { name?: unknown } } } }
    ).project?.config?.meta;
    if (typeof meta?.name === 'string') name = meta.name;
  } catch {
    // Checked when it was saved.
  }
  return {
    id,
    name,
    revision: saved.revision,
    savedAt: saved.savedAt,
    ...(saved.byRead && { byRead: true }),
  };
}

/** A time that sorts as text and stays unique within one service. */
let last = '';
function stamp(): string {
  let now = new Date().toISOString();
  if (now <= last) now = new Date(Date.parse(last) + 1).toISOString();
  last = now;
  return now;
}

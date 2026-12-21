import type { StateStorage } from 'zustand/middleware';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import type { ProjectInfo, StoredProject } from '../lib/serviceTypes.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import type { ProjectData } from '../model/schema.ts';
import { projectKey, type ProjectLibrary } from './projectLibrary.ts';

/**
 * The projects of the self-hosted edition (PLAN.md v2.0, decision (a)): the service keeps
 * them, every browser shows the same ones. The project list of the browser stays as it is
 * and becomes a copy: this module sends its changes to the service and takes the service's.
 *
 * The service's copy wins. A save names the revision it was based on; when someone saved in
 * between, the service refuses it, the browser takes the newer copy and keeps its own as a
 * variant, so nothing is lost. While the service cannot be reached, changes wait here.
 *
 * Projects this browser had before it knew the service are not sent by themselves: the page
 * asks which to move in. Several tabs share one state in local storage and take turns.
 */

export const SYNC_KEY = `${STORAGE_PREFIX}:sync`;
/** How often the page asks whether anything changed. */
export const SYNC_EVERY_MS = 5_000;
/** How long the page waits after a change before it sends it. */
export const SEND_AFTER_MS = 1_000;

export interface ProjectList {
  /** Who keeps them: made once with the service's data. */
  service: string;
  version: string;
  projects: ProjectInfo[];
}

export interface ProjectApi {
  list(): Promise<ProjectList>;
  get(id: string): Promise<StoredProject>;
  save(
    id: string,
    base: number | null,
    text: string,
  ): Promise<{ revision: number } | { conflict: StoredProject } | { gone: true }>;
  remove(
    id: string,
    base: number,
  ): Promise<{ ok: true } | { conflict: StoredProject } | { gone: true }>;
  /** Makes a kept revision the current one, as a new revision. */
  restore(
    id: string,
    base: number,
    revision: number,
  ): Promise<{ revision: number } | { conflict: StoredProject } | { gone: true }>;
  /** Brings a deleted project back. */
  undelete(key: string): Promise<{ id: string }>;
}

interface Known {
  revision: number;
  /** Of the project as last sent or taken: a different one means changed here. */
  hash: string;
}
interface SyncState {
  known: Record<string, Known>;
  /** Projects only in this browser, until they are moved in. */
  local: string[];
  /** The list's version as last taken. */
  version: string;
  /**
   * The service this state is for. Another one (its data replaced, or another container at
   * the same address) knows none of these projects: they are asked about again, not deleted.
   */
  service: string;
}

export type SyncStatus = 'starting' | 'synced' | 'offline' | 'signedOut';
export interface SyncNotice {
  /** `conflict`: changed elsewhere, this browser's changes kept as `variant`. `deleted`: deleted elsewhere, kept as `variant`. */
  kind: 'conflict' | 'deleted';
  name: string;
  variant: string;
}
export interface SyncView {
  status: SyncStatus;
  local: string[];
  notices: SyncNotice[];
}

/** A short, stable fingerprint of a project. */
export function hashOf(project: ProjectData): string {
  const text = JSON.stringify(project);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const untouched = (p: ProjectData) => p.config.meta.createdAt === p.config.meta.updatedAt;

export class Offline extends Error {}
export class SignedOut extends Error {}

export function createProjectSync({
  library,
  storage,
  api,
  variantName,
  lock = (run) => run(),
}: {
  library: ProjectLibrary;
  storage: StateStorage;
  api: ProjectApi;
  /** The name of a project kept from this browser. */
  variantName: (name: string) => string;
  /** Lets one tab sync at a time. */
  lock?: (run: () => Promise<void>) => Promise<void>;
}) {
  let view: SyncView = { status: 'starting', local: [], notices: [] };
  const listeners = new Set<() => void>();
  const show = (next: Partial<SyncView>) => {
    view = { ...view, ...next };
    listeners.forEach((l) => l());
  };

  function readState(): SyncState | null {
    try {
      const raw = storage.getItem(SYNC_KEY);
      const s = typeof raw === 'string' ? (JSON.parse(raw) as SyncState) : null;
      return s && typeof s.known === 'object' && Array.isArray(s.local) ? s : null;
    } catch {
      return null;
    }
  }
  function writeState(s: SyncState) {
    storage.setItem(SYNC_KEY, JSON.stringify(s));
    if (s.local.join() !== view.local.join()) show({ local: [...s.local] });
  }

  const parse = (p: StoredProject): ProjectData => {
    const r = parseProjectFile(p.text);
    if (!r.ok) throw new Error(r.errors.join('; '));
    return r.project;
  };
  const textOf = (p: ProjectData) => serializeProject(p, new Date(p.config.meta.updatedAt));
  const ids = () => library.list().map((p) => p.id);

  /** Fingerprints of the projects not open, by their stored text: read only when it changed. */
  const seen = new Map<string, { raw: string; hash: string }>();
  /** The fingerprint of a project, and its data when needed. */
  function current(id: string): { hash: string; data: () => ProjectData | null } | null {
    const data = () => library.read(id);
    if (id !== library.getIndex().activeId) {
      const raw = storage.getItem(projectKey(id));
      if (typeof raw === 'string') {
        const before = seen.get(id);
        if (before?.raw === raw) return { hash: before.hash, data };
        const read = data();
        if (!read) return null;
        const hash = hashOf(read);
        seen.set(id, { raw, hash });
        return { hash, data: () => read };
      }
    }
    const read = data();
    return read ? { hash: hashOf(read), data: () => read } : null;
  }

  /** Takes the service's copy of a project. */
  function take(s: SyncState, p: StoredProject) {
    const r = library.put(p.id, parse(p));
    if (!r.ok) throw new Error(r.error);
    s.known[p.id] = { revision: p.revision, hash: current(p.id)!.hash };
  }

  /** Keeps what this browser changed as a project of its own, sent with the next pass. */
  function keepVariant(data: ProjectData, kind: SyncNotice['kind']) {
    const name = variantName(data.config.meta.name);
    const copy = structuredClone(data);
    copy.config.meta.name = name;
    const r = library.keep(copy);
    if (!r.ok) throw new Error(r.error);
    show({ notices: [...view.notices, { kind, name: data.config.meta.name, variant: name }] });
  }

  /** The first pass of a browser: its projects are not sent before the page asks. */
  async function begin({ service, projects }: ProjectList): Promise<SyncState> {
    const s: SyncState = { known: {}, local: [], version: '', service };
    const drop: string[] = [];
    for (const id of ids()) {
      const data = library.read(id);
      if (!data) continue;
      if (projects.some((p) => p.id === id)) continue;
      // An empty project of its own is sent only to an empty service, as its first project.
      if (!untouched(data)) s.local.push(id);
      else if (projects.length > 0 || ids().length > 1) drop.push(id);
    }
    for (const p of projects) take(s, await api.get(p.id));
    for (const id of drop) library.drop(id);
    writeState(s);
    return s;
  }

  async function send(s: SyncState) {
    for (const id of ids()) {
      if (s.local.includes(id)) continue;
      const now = current(id);
      if (!now) continue;
      const { hash } = now;
      const k = s.known[id];
      if (k && k.hash === hash) continue;
      const data = now.data()!;
      const r = await api.save(id, k ? k.revision : null, textOf(data));
      if ('revision' in r) s.known[id] = { revision: r.revision, hash };
      else if ('conflict' in r) {
        keepVariant(data, 'conflict');
        take(s, r.conflict);
      } else {
        keepVariant(data, 'deleted');
        delete s.known[id];
        library.drop(id);
      }
      writeState(s);
    }
    const here = new Set(ids());
    for (const [id, k] of Object.entries(s.known)) {
      if (here.has(id)) continue;
      const r = await api.remove(id, k.revision);
      if ('conflict' in r) take(s, r.conflict);
      else delete s.known[id];
      writeState(s);
    }
  }

  async function fetchChanges(s: SyncState) {
    const { version, projects } = await api.list();
    if (version === s.version) return;
    for (const p of projects) {
      const k = s.known[p.id];
      if (k && k.revision >= p.revision) continue;
      const now = current(p.id);
      // Changed here as well: the next send finds out, and keeps this browser's copy.
      if (k && now && now.hash !== k.hash) continue;
      if (!k && now) continue;
      take(s, await api.get(p.id));
    }
    for (const [id, k] of Object.entries(s.known)) {
      if (projects.some((p) => p.id === id)) continue;
      const now = current(id);
      if (now && now.hash !== k.hash) continue;
      delete s.known[id];
      library.drop(id);
    }
    s.version = version;
    writeState(s);
  }

  let running: Promise<void> | null = null;
  let again = false;
  /** One pass: send what changed here, then take what changed elsewhere. */
  function pass(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = lock(async () => {
      try {
        const list = await api.list();
        const before = readState();
        const s = before?.service === list.service ? before : await begin(list);
        if (s.local.join() !== view.local.join()) show({ local: [...s.local] });
        await send(s);
        await fetchChanges(s);
        show({ status: 'synced' });
      } catch (e) {
        if (e instanceof SignedOut) show({ status: 'signedOut' });
        else if (e instanceof Offline) show({ status: 'offline' });
        else throw e;
      }
    }).finally(() => {
      running = null;
      if (again) {
        again = false;
        void pass();
      }
    });
    return running;
  }

  return {
    pass,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    view: () => view,

    /**
     * Makes an older revision of a project the current one. What changed here is sent first,
     * so it is kept among the revisions too. False when the project changed elsewhere in
     * between: it then shows that version, and nothing was restored.
     */
    async restore(id: string, revision: number): Promise<boolean> {
      await pass();
      let restored = false;
      await lock(async () => {
        const s = readState();
        const k = s?.known[id];
        if (!s || !k) return;
        const r = await api.restore(id, k.revision, revision);
        if ('conflict' in r) take(s, r.conflict);
        else if ('revision' in r) {
          restored = true;
          take(s, await api.get(id));
        }
        writeState(s);
      });
      return restored;
    },

    /** Brings a deleted project back; it shows with the next pass. */
    async undelete(key: string): Promise<string> {
      const { id } = await api.undelete(key);
      await pass();
      return id;
    },

    /** Sends projects that were only in this browser. */
    moveIn(id: string) {
      const s = readState();
      if (!s) return;
      writeState({ ...s, local: s.local.filter((l) => l !== id) });
      void pass();
    },
    /** Deletes a project that was only in this browser. */
    discard(id: string) {
      const s = readState();
      if (!s) return;
      const r = library.drop(id);
      if (r.ok) writeState({ ...s, local: s.local.filter((l) => l !== id) });
      return r;
    },
    dismissNotices() {
      show({ notices: [] });
    },
  };
}

export type ProjectSync = ReturnType<typeof createProjectSync>;

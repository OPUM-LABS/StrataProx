import { isEmptyProject } from './newProject.ts';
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
 * A copy goes only when the service says that the project was deleted. One that is just missing
 * there (a damaged file, an older backup put back) stays here and is asked about.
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
  /** Projects someone deleted. */
  deleted: string[];
  /** Which build of the page the service hands out; '' = not told. */
  build?: string;
}

export interface ProjectApi {
  list(): Promise<ProjectList>;
  get(id: string): Promise<StoredProject>;
  save(
    id: string,
    base: number | null,
    text: string,
    tag: string,
  ): Promise<
    | { revision: number; tag?: string }
    | { conflict: StoredProject }
    | { gone: true }
    /** It does not take this project: something in it is out of range. */
    | { refused: true }
  >;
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
  /** Of that revision; missing = the service does not tell. */
  tag?: string;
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

/** `outdated`: the page is of another build than the service. `failed`: see `problem`. */
export type SyncStatus = 'starting' | 'synced' | 'offline' | 'signedOut' | 'outdated' | 'failed';
export interface SyncNotice {
  /**
   * `conflict`: changed elsewhere, this browser's changes kept as `variant`. `deleted`: deleted
   * elsewhere, kept as `variant`. `gone`: deleted elsewhere while it was open here. `missing`:
   * the service has it no more, though nobody deleted it. `older`: the service went back to an
   * older version, this browser's newer one kept as `variant`. `repaired`: the copy here was
   * damaged and is the service's again; `variant` when an older one was open meanwhile.
   */
  kind: 'conflict' | 'deleted' | 'gone' | 'missing' | 'older' | 'repaired';
  name: string;
  variant: string;
}
export interface SyncView {
  status: SyncStatus;
  /** Why the last pass ended early (English), with `failed`. */
  problem: string;
  local: string[];
  notices: SyncNotice[];
  /** Names of projects the service has and this page cannot read. */
  unreadable: string[];
  /** Names of projects of this browser that the service does not take. */
  refused: string[];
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

export class Offline extends Error {}
export class SignedOut extends Error {}

export function createProjectSync({
  library,
  storage,
  api,
  variantName,
  lock = (run) => run(),
  build = '',
  onGone = () => undefined,
  readOnly = false,
}: {
  library: ProjectLibrary;
  storage: StateStorage;
  api: ProjectApi;
  /** The name of a project kept from this browser. */
  variantName: (name: string) => string;
  /** Lets one tab sync at a time. */
  lock?: (run: () => Promise<void>) => Promise<void>;
  /** The build of this page; '' = not known. */
  build?: string;
  /** The open project was deleted elsewhere, and another one took its place. */
  onGone?: () => void;
  /**
   * Someone who only looks: nothing is sent. What they change in a project of the service goes
   * back to what the service has; projects they make stay in their browser.
   */
  readOnly?: boolean;
}) {
  let view: SyncView = {
    status: 'starting',
    problem: '',
    local: [],
    notices: [],
    unreadable: [],
    refused: [],
  };
  const notice = (n: SyncNotice) => show({ notices: [...view.notices, n] });
  /** By project, the version it cannot be read or is not taken in. */
  const unreadable = new Map<string, { name: string; at: string }>();
  const refused = new Map<string, { name: string; at: string }>();
  const showProblems = () => {
    const names = (m: typeof refused) => [...m.values()].map((x) => x.name);
    show({ unreadable: names(unreadable), refused: names(refused) });
  };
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

  /**
   * Takes the service's copy of a project. False when this page cannot read it, as it is of a
   * newer StrataProx: the others go on.
   */
  function take(s: SyncState, p: StoredProject): boolean {
    const read = parseProjectFile(p.text);
    if (!read.ok) {
      const name = library.list().find((x) => x.id === p.id)?.name ?? nameIn(p.text) ?? p.id;
      unreadable.set(p.id, { name, at: `${p.revision}` });
      return false;
    }
    unreadable.delete(p.id);
    const r = library.put(p.id, read.project);
    if (!r.ok) throw new Error(r.error);
    const tag = p.tags?.at(-1);
    s.known[p.id] = { revision: p.revision, hash: current(p.id)!.hash, ...(tag && { tag }) };
    return true;
  }

  /**
   * Keeps what this browser changed as a project of its own, sent with the next pass; `here`:
   * only in this browser, until it is moved in.
   */
  function keepVariant(
    s: SyncState,
    data: ProjectData,
    kind: SyncNotice['kind'],
    here = false,
    as = data.config.meta.name,
  ) {
    const name = variantName(data.config.meta.name);
    const copy = structuredClone(data);
    copy.config.meta.name = name;
    const before = new Set(ids());
    const r = library.keep(copy);
    if (!r.ok) throw new Error(r.error);
    if (here) s.local.push(...ids().filter((id) => !before.has(id)));
    notice({ kind, name: as, variant: name });
  }

  /** The service has it no more, and nobody deleted it: it stays here, to be moved in. */
  function keepHere(s: SyncState, id: string) {
    const name = library.list().find((p) => p.id === id)?.name ?? '';
    delete s.known[id];
    if (!s.local.includes(id)) s.local.push(id);
    notice({ kind: 'missing', name, variant: '' });
  }

  /** Takes away a project someone deleted elsewhere. */
  function dropGone(s: SyncState, id: string) {
    const open = library.getIndex().activeId === id;
    const name = library.list().find((p) => p.id === id)?.name ?? '';
    delete s.known[id];
    library.drop(id);
    if (!open) return;
    notice({ kind: 'gone', name, variant: '' });
    onGone();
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
      if (!isEmptyProject(data)) s.local.push(id);
      else if (projects.length > 0 || ids().length > 1) drop.push(id);
    }
    for (const p of projects) {
      const stored = await api.get(p.id);
      // Work this browser has not sent, or the service lost: kept before the other is taken.
      const mine = current(p.id);
      const theirs = parseProjectFile(stored.text);
      if (mine && theirs.ok && hashOf(theirs.project) !== mine.hash) {
        const data = mine.data();
        if (data && !isEmptyProject(data)) keepVariant(s, data, 'older', true);
      }
      take(s, stored);
    }
    for (const id of drop) library.drop(id);
    writeState(s);
    return s;
  }

  /**
   * Projects whose copy here could not be read: the service's is the good one, whatever stands
   * in its place, and must never be written over by that.
   */
  async function repair(s: SyncState, { projects }: ProjectList) {
    for (const id of library.damaged()) {
      delete s.known[id];
      s.version = looked = '';
      if (!projects.some((p) => p.id === id)) continue;
      const stored = await api.get(id);
      const theirs = parseProjectFile(stored.text);
      const mine = current(id);
      const data = mine?.data();
      const { activeId } = library.getIndex();
      const other = data && theirs.ok && hashOf(theirs.project) !== mine!.hash;
      if (other) keepVariant(s, data, 'repaired', true, theirs.project.config.meta.name);
      if (!take(s, stored)) continue;
      const name = library.list().find((p) => p.id === id)?.name ?? '';
      if (!other) notice({ kind: 'repaired', name, variant: '' });
      // The empty project that stood in for it.
      const stand = activeId !== id && !s.known[activeId] ? library.read(activeId) : null;
      if (stand && isEmptyProject(stand) && library.switchTo(id).ok) library.drop(activeId);
      writeState(s);
    }
  }

  async function send(s: SyncState, deleted: string[]) {
    for (const id of ids()) {
      if (s.local.includes(id)) continue;
      const now = current(id);
      if (!now) continue;
      const { hash } = now;
      const k = s.known[id];
      if (k && k.hash === hash) continue;
      if (refused.get(id)?.at === hash) continue;
      const data = now.data()!;
      const r = await api.save(id, k ? k.revision : null, textOf(data), k?.tag ?? '');
      if ('refused' in r) {
        refused.set(id, { name: data.config.meta.name, at: hash });
        continue;
      }
      refused.delete(id);
      // What was typed meanwhile counts too.
      const latest = () => current(id)?.data() ?? data;
      if ('revision' in r)
        s.known[id] = { revision: r.revision, hash, ...(r.tag && { tag: r.tag }) };
      else if ('conflict' in r) {
        keepVariant(s, latest(), 'conflict');
        take(s, r.conflict);
      } else if (deleted.includes(id)) {
        keepVariant(s, latest(), 'deleted');
        dropGone(s, id);
      } else keepHere(s, id);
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
    const { version, projects, deleted = [] } = await api.list();
    if (version === s.version || version === looked) return;
    let whole = true;
    for (const p of projects) {
      const k = s.known[p.id];
      // The same number can stand for another version, after an older backup was put back.
      const same = k && (k.tag && p.tag ? k.tag === p.tag : k.revision >= p.revision);
      if (same) continue;
      // Changed here as well: the next send finds out, and keeps this browser's copy.
      const untouched = () => {
        const now = current(p.id);
        return now ? k !== undefined && now.hash === k.hash : true;
      };
      if (!untouched()) {
        whole = false;
        continue;
      }
      const stored = await api.get(p.id);
      // Edited while it was on its way.
      if (!untouched()) {
        whole = false;
        continue;
      }
      const mine = k?.tag && stored.tags && !stored.tags.includes(k.tag) ? current(p.id) : null;
      if (mine) {
        const theirs = parseProjectFile(stored.text);
        const data = mine.data();
        if (data && theirs.ok && hashOf(theirs.project) !== mine.hash)
          keepVariant(s, data, 'older', true);
      }
      if (!take(s, stored)) whole = false;
    }
    for (const id of unreadable.keys())
      if (!projects.some((p) => p.id === id)) unreadable.delete(id);
    for (const [id, k] of Object.entries(s.known)) {
      if (projects.some((p) => p.id === id)) continue;
      const now = current(id);
      if (now && now.hash !== k.hash) continue;
      if (deleted.includes(id) || !now) dropGone(s, id);
      else keepHere(s, id);
    }
    // After an update this page may read what it could not: then it asks again.
    looked = version;
    if (whole) s.version = version;
    writeState(s);
  }

  /** What was put back, so that a page that changes something by itself is not fought with. */
  const putBack = new Map<string, string>();
  async function undo(s: SyncState) {
    for (const [id, k] of Object.entries(s.known)) {
      const now = current(id);
      if (now && (now.hash === k.hash || putBack.get(id) === now.hash)) continue;
      if (now) putBack.set(id, now.hash);
      take(s, await api.get(id));
      writeState(s);
    }
    const mine = ids().filter((id) => !s.known[id] && !s.local.includes(id));
    if (mine.length > 0) writeState({ ...s, local: (s.local = [...s.local, ...mine]) });
  }

  /** The list this page has worked through, with what it could not take. */
  let looked = '';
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
        // A page of before an update would cut off what the new one stores.
        if (build && list.build && list.build !== build) return show({ status: 'outdated' });
        const before = readState();
        const known = before?.service === list.service;
        if (known) await repair(before, list);
        const s = known ? before : await begin(list);
        library.repaired();
        if (s.local.join() !== view.local.join()) show({ local: [...s.local] });
        if (readOnly) await undo(s);
        else await send(s, list.deleted ?? []);
        await fetchChanges(s);
        showProblems();
        show({ status: 'synced', problem: '' });
      } catch (e) {
        showProblems();
        if (e instanceof SignedOut) show({ status: 'signedOut' });
        else if (e instanceof Offline) show({ status: 'offline' });
        else show({ status: 'failed', problem: e instanceof Error ? e.message : String(e) });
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

/** The name in a project file this page cannot read otherwise. */
function nameIn(text: string): string | null {
  try {
    const { project } = JSON.parse(text) as {
      project?: { config?: { meta?: { name?: unknown } } };
    };
    const name = project?.config?.meta?.name;
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

export type ProjectSync = ReturnType<typeof createProjectSync>;

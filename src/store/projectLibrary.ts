import { useSyncExternalStore } from 'react';
import type { StateStorage } from 'zustand/middleware';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { isEmptyProject, newProject } from './newProject.ts';
import { freeName } from '../lib/projectCard.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import type { ProjectData } from '../model/schema.ts';
import { pickProjectData, projectStore, STORAGE_KEY, type ProjectStore } from './projectStore.ts';

/**
 * Several projects in local storage (PLAN.md v1.5 item 6).
 *
 * The open project stays where it always was: in the project store, saved under
 * `strataprox:project`. An index (`strataprox:projects`) lists every project; the others
 * are kept as project files (the JSON export format) under `strataprox:projects:<id>`, so
 * they go through the same migration and validation as an import when opened.
 *
 * Nothing is lost on a switch: the open project is written to its own key first, and the
 * other one is checked before it replaces anything. A failure leaves everything as it was.
 * A project saved before this existed becomes the first entry of the list.
 */

export const LIBRARY_KEY = `${STORAGE_PREFIX}:projects`;
export const projectKey = (id: string) => `${LIBRARY_KEY}:${id}`;

export interface ProjectEntry {
  id: string;
  /** Name and last change as of the last save; the open project shows its live values. */
  name: string;
  updatedAt: string;
}

export interface LibraryIndex {
  activeId: string;
  projects: ProjectEntry[];
}

export type LibraryResult = { ok: true } | { ok: false; error: string };

const fail = (error: unknown): LibraryResult => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error),
});

export function createProjectLibrary(
  store: ProjectStore,
  storage: StateStorage,
  newId: () => string = () => crypto.randomUUID(),
  now: () => Date = () => new Date(),
) {
  const listeners = new Set<() => void>();
  let index: LibraryIndex = load();

  function entryOf(id: string, data: ProjectData): ProjectEntry {
    return { id, name: data.config.meta.name, updatedAt: data.config.meta.updatedAt };
  }

  function load(): LibraryIndex {
    const live = pickProjectData(store.getState());
    const stored = readIndex();
    if (stored) return stored;
    // First start with the list (or a broken index): the open project is the first entry,
    // plus every project still found under its own key. After a broken index the open
    // project may then be listed twice (its older copy too): never guess which copy is
    // which, as reusing the wrong key would overwrite another project.
    const found: ProjectEntry[] = [];
    for (const key of keysOf(storage)) {
      if (!key.startsWith(`${LIBRARY_KEY}:`)) continue;
      const pid = key.slice(LIBRARY_KEY.length + 1);
      const read = readProject(pid);
      if (read.ok) found.push(entryOf(pid, read.project));
    }
    let id = newId();
    while (found.some((f) => f.id === id)) id = newId();
    const next = { activeId: id, projects: [entryOf(id, live), ...found] };
    writeIndex(next);
    return next;
  }

  /** The saved index, or null when there is none or it is broken. */
  function readIndex(): LibraryIndex | null {
    try {
      const raw = storage.getItem(LIBRARY_KEY);
      const parsed = typeof raw === 'string' ? (JSON.parse(raw) as LibraryIndex) : null;
      if (
        parsed &&
        typeof parsed.activeId === 'string' &&
        Array.isArray(parsed.projects) &&
        parsed.projects.some((p) => p.id === parsed.activeId)
      )
        return parsed;
    } catch {
      // A broken index is rebuilt by load(); the projects' own keys stay untouched.
    }
    return null;
  }

  function writeIndex(next: LibraryIndex) {
    storage.setItem(LIBRARY_KEY, JSON.stringify(next));
  }

  function commit(next: LibraryIndex) {
    writeIndex(next);
    index = next;
    listeners.forEach((l) => l());
  }

  function readProject(
    id: string,
  ): { ok: true; project: ProjectData } | { ok: false; error: string } {
    const raw = storage.getItem(projectKey(id));
    if (typeof raw !== 'string') return { ok: false, error: `No saved data for project ${id}` };
    const parsed = parseProjectFile(raw);
    return parsed.ok
      ? { ok: true, project: parsed.project }
      : { ok: false, error: parsed.errors.join('; ') };
  }

  /** Writes the open project to its own key and refreshes its entry. */
  function saveActive(): ProjectData {
    const data = pickProjectData(store.getState());
    storage.setItem(projectKey(index.activeId), serializeProject(data, now()));
    return data;
  }

  /** Projects with the open one's live name and date. */
  function withLive(i: LibraryIndex): ProjectEntry[] {
    const data = pickProjectData(store.getState());
    return i.projects.map((p) => (p.id === i.activeId ? entryOf(p.id, data) : p));
  }

  /** Saves the open project, then opens `project` under `id` (new or existing entry). */
  function open(id: string, project: ProjectData, isNew: boolean): LibraryResult {
    try {
      saveActive();
      if (isNew) storage.setItem(projectKey(id), serializeProject(project, now()));
      const projects = withLive(index);
      const entry = entryOf(id, project);
      commit({
        activeId: id,
        projects: isNew ? [...projects, entry] : projects.map((p) => (p.id === id ? entry : p)),
      });
      store.getState().loadProject(project);
      return { ok: true };
    } catch (e) {
      return fail(e);
    }
  }

  /** A copy with a name and dates of its own. */
  function renewed(project: ProjectData, name: string): ProjectData {
    const data = structuredClone(project);
    const at = now().toISOString();
    data.config.meta = { ...data.config.meta, name, createdAt: at, updatedAt: at };
    return data;
  }

  function switchTo(id: string): LibraryResult {
    if (id === index.activeId) return { ok: true };
    const read = readProject(id);
    if (!read.ok) return read;
    return open(id, read.project, false);
  }

  return {
    /**
     * Another tab changed the storage (the browser's `storage` event; `key` null = cleared).
     * This tab takes over the list and the open project from there, so it never writes an
     * older or another project over what that tab saved. Every change is saved at once, so
     * nothing of this tab is lost by it.
     */
    externalChange(key: string | null) {
      if (key === null || key === LIBRARY_KEY) {
        const stored = readIndex();
        if (stored) {
          index = stored;
          listeners.forEach((l) => l());
        }
      }
      if (key === null || key === STORAGE_KEY) void store.persist.rehydrate();
    },

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getIndex: () => index,
    /** Every project, the open one with its live name. */
    list: () => withLive(index),

    /** Opens project `id`. Its saved data is checked first; on failure nothing changes. */
    switchTo,

    /** A new, empty project with a name of its own, opened right away. */
    create(): LibraryResult {
      const project = newProject(now());
      const { meta } = project.config;
      meta.name = freeName(
        meta.name,
        withLive(index).map((p) => p.name),
      );
      return open(newId(), project, true);
    },

    /** `name`, or with a number when a project has it; the empty one that is open does not count. */
    freeName(name: string): string {
      const empty = isEmptyProject(pickProjectData(store.getState()));
      return freeName(
        name,
        withLive(index).flatMap((p) => (empty && p.id === index.activeId ? [] : [p.name])),
      );
    },

    /**
     * Opens a project made from an import, a sample or the start page: in the place of the open
     * one while that is still empty, else as one of its own.
     */
    begin(project: ProjectData): LibraryResult {
      if (!isEmptyProject(pickProjectData(store.getState()))) return this.add(project);
      try {
        store.getState().loadProject(project);
        saveActive();
        commit({ ...index, projects: withLive(index) });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /** Adds a project (import, sample) as a new entry and opens it; the open one is kept. */
    add(project: ProjectData): LibraryResult {
      return open(newId(), project, true);
    },

    /** Adds a project as a new entry without opening it (the state before a change). */
    keep(project: ProjectData): LibraryResult {
      try {
        const id = newId();
        storage.setItem(projectKey(id), serializeProject(project, now()));
        commit({ ...index, projects: [...withLive(index), entryOf(id, project)] });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /**
     * Ends the open change (v1.8 item 4): the target stays the open project, and the project
     * as it was before is kept as its own entry under `beforeName`.
     */
    finishChange(beforeName: string, open = 0): LibraryResult {
      const before = store.getState().finishChange(beforeName, open);
      if (!before) return { ok: false, error: 'No change is open' };
      return this.keep(before);
    },

    /** A copy of the open project under `name` (a variant to compare), opened right away. */
    duplicate(name: string): LibraryResult {
      return open(newId(), renewed(pickProjectData(store.getState()), name), true);
    },

    /** A copy of project `id` under `name`; the open project stays open. */
    copy(id: string, name: string): LibraryResult {
      const data = this.read(id);
      return data ? this.keep(renewed(data, name)) : fail(`No saved data for project ${id}`);
    },

    /** Renames a project that is not open (the open one is renamed in the top bar). */
    rename(id: string, name: string): LibraryResult {
      if (id === index.activeId) {
        store.getState().updateMeta({ name });
        return { ok: true };
      }
      const read = readProject(id);
      if (!read.ok) return read;
      try {
        read.project.config.meta.name = name;
        storage.setItem(projectKey(id), serializeProject(read.project, now()));
        commit({
          ...index,
          projects: index.projects.map((p) => (p.id === id ? { ...p, name } : p)),
        });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /** Deletes a project; the open one only after switching to another. The last one stays. */
    remove(id: string): LibraryResult {
      if (index.projects.length <= 1)
        return { ok: false, error: 'The last project cannot be deleted' };
      if (id === index.activeId) {
        const other = index.projects.find((p) => p.id !== id)!;
        const switched = switchTo(other.id);
        if (!switched.ok) return switched;
      }
      try {
        commit({ ...index, projects: index.projects.filter((p) => p.id !== id) });
        storage.removeItem(projectKey(id));
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /**
     * Takes a project as the self-hosted service has it (decision (a)): a new entry, or the
     * newer copy of a known one. The open project is replaced in the app as well.
     */
    put(id: string, project: ProjectData): LibraryResult {
      try {
        const entry = entryOf(id, project);
        if (id === index.activeId) {
          store.getState().loadProject(project);
          saveActive();
          commit({ ...index, projects: withLive(index) });
          return { ok: true };
        }
        storage.setItem(projectKey(id), serializeProject(project, now()));
        const known = index.projects.some((p) => p.id === id);
        commit({
          ...index,
          projects: known
            ? index.projects.map((p) => (p.id === id ? entry : p))
            : [...withLive(index), entry],
        });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /**
     * Takes away a project, also one the service deleted. Unlike `remove`, the last one may go: a
     * new, empty project then takes its place.
     */
    drop(id: string): LibraryResult {
      if (!index.projects.some((p) => p.id === id)) return { ok: true };
      if (index.projects.length <= 1) {
        const made = this.create();
        if (!made.ok) return made;
      }
      return this.remove(id);
    },

    /** A project's data for reading (comparison): the open one live, others from storage. */
    read(id: string): ProjectData | null {
      if (id === index.activeId) return pickProjectData(store.getState());
      const read = readProject(id);
      return read.ok ? read.project : null;
    },
  };
}

/** Keys of a storage that can list them (localStorage, or a test double with `keys`). */
function keysOf(storage: StateStorage): string[] {
  const s = storage as Partial<Storage> & { keys?: () => string[] };
  if (typeof s.keys === 'function') return s.keys();
  if (typeof s.length === 'number' && typeof s.key === 'function') {
    const out: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k) out.push(k);
    }
    return out;
  }
  return [];
}

export type ProjectLibrary = ReturnType<typeof createProjectLibrary>;

let instance: ProjectLibrary | null = null;
/** The app's library, created on first use (after the project store has loaded). */
export function projectLibrary(): ProjectLibrary {
  if (!instance) {
    const lib = createProjectLibrary(projectStore, localStorage);
    // Fired only in the other tabs of the same browser when one of them saves.
    window.addEventListener('storage', (e) => {
      if (e.storageArea === localStorage) lib.externalChange(e.key);
    });
    instance = lib;
  }
  return instance;
}

/** React hook: the list of projects and which one is open. */
export function useLibraryIndex(): LibraryIndex {
  const lib = projectLibrary();
  return useSyncExternalStore(lib.subscribe, lib.getIndex);
}

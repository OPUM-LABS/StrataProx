// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { sayFromTab } from './taken.ts';
import { omit } from '../lib/omit.ts';
import { asTemplate } from '../lib/inUse.ts';
import { useSyncExternalStore } from 'react';
import type { StateStorage } from 'zustand/middleware';
import { LIBRARY_KEY, moveOut, OLD_KEY, OPENED_KEY, projectKey, TAB_KEY } from './place.ts';
import { isEmptyProject, newProject } from './newProject.ts';
import { isUntouched } from '../lib/emptyProject.ts';
import { freeName } from '../lib/projectCard.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import type { ProjectData } from '../model/schema.ts';
import { pickProjectData, projectStore, tabStorage, type ProjectStore } from './projectStore.ts';

/**
 * Several projects in local storage (PLAN.md v1.5 item 6).
 *
 * An index (`strataprox:projects`) lists every project. Each is kept as a project file (the JSON
 * export format) under `strataprox:projects:<id>`, the open one as well: the project store writes
 * there. So all go through the same migration and validation as an import when opened. Which one is
 * open is a matter of each tab; the index names the one that was opened last.
 *
 * Nothing is lost on a switch: the other project is checked before it replaces anything, and the
 * list changes last. A failure, such as a full storage, leaves everything as it was.
 * A project saved before this existed becomes the first entry of the list.
 */

export { LIBRARY_KEY, projectKey } from './place.ts';

export interface ProjectEntry {
  id: string;
  /** Name and last change as of the last save; the open project shows its live values. */
  name: string;
  updatedAt: string;
  /** Whose it is, settled when it was made: the service is only told a moment later. */
  customer?: string;
  /** Nobody made it: there only has to be one while no other is left. */
  standsIn?: true;
}

export interface LibraryIndex {
  activeId: string;
  projects: ProjectEntry[];
  /** Projects whose copy could not be read; what the service has of them is the good one. */
  damaged?: string[];
  /** Projects somebody deleted here, until the service knows it: only those are deleted there. */
  removed?: string[];
  /** Those that went away lately, by hand or because the service has them no more. */
  away?: string[];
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
  /** The storage of this tab alone. */
  tab?: StateStorage,
) {
  const listeners = new Set<() => void>();
  /** The project of this tab was deleted elsewhere: whoever is typing has to be told. */
  let taken: (name: string, id: string) => void = () => undefined;
  let changed: (name: string, id: string) => void = () => undefined;
  /** Whose a new project is; `of`: the one it is a copy of. Undefined = nobody can tell yet. */
  let whose: (of?: string) => string | undefined = () => undefined;
  let index: LibraryIndex = load();
  settle();
  if (store.getState().restoreError !== null) recover();
  else remember();

  /** From now on this tab writes to the place of its own project. */
  function settle() {
    if (store.place.key === null) {
      const { activeId } = index;
      // Without room for it, all stays in the old place, as before.
      if (!moveOut(storage, activeId)) return;
      store.place.key = projectKey(activeId);
      // The store may have begun with nothing, as the old place is empty: never write that there.
      if (typeof storage.getItem(store.place.key) === 'string') void store.persist.rehydrate();
    } else {
      const id = store.place.key.slice(projectKey('').length);
      if (index.projects.some((p) => p.id === id)) index = { ...index, activeId: id };
      else {
        store.place.key = projectKey(index.activeId);
        void store.persist.rehydrate();
      }
    }
    tab?.setItem(TAB_KEY, index.activeId);
  }

  /** The open project as it is now, for when its own copy cannot be read one day. */
  function remember() {
    try {
      const raw = storage.getItem(projectKey(index.activeId));
      if (typeof raw === 'string') storage.setItem(OPENED_KEY, JSON.stringify({ id: index.activeId, raw })); // prettier-ignore
    } catch {
      // No room for a second copy: the first one is what counts.
    }
  }
  function remembered(id: string) {
    try {
      const kept = JSON.parse(String(storage.getItem(OPENED_KEY))) as { id: string; raw: string };
      return kept.id === id ? parseProjectFile(kept.raw) : null;
    } catch {
      return null;
    }
  }

  /**
   * The open project could not be read, and the store started with an empty one: that must
   * never stand under the project's id. Its own key has a copy of the last time another project
   * was opened; without one, an empty project of its own takes its place.
   */
  function recover() {
    const id = index.activeId;
    const reason = store.getState().restoreError;
    const damaged = [...new Set([...(index.damaged ?? []), id])];
    const copy = remembered(id) ?? { ok: false as const };
    try {
      if (copy.ok) {
        store.getState().loadProject(copy.project);
        commit({ ...index, projects: withLive(index), damaged });
      } else {
        const stand = newId();
        const projects = index.projects.filter((p) => p.id !== id);
        const live = pickProjectData(store.getState());
        // Its own place from the first moment: nothing of it ever stands in that of the damaged one.
        store.place.key = projectKey(stand);
        tab?.setItem(TAB_KEY, stand);
        storage.setItem(projectKey(stand), compact(live));
        commit({
          ...index,
          activeId: stand,
          projects: [entryOf(stand, live), ...projects],
          damaged,
        });
        storage.removeItem(projectKey(id));
      }
    } catch {
      // Storage full: nothing here is saved then, and the page says so.
    }
    store.setState({
      restoreError: reason,
      restoredFrom: copy.ok ? updatedAt(copy.project) : null,
    });
  }

  function entryOf(id: string, data: ProjectData, customer?: string): ProjectEntry {
    const { name, updatedAt } = data.config.meta;
    return { id, name, updatedAt, ...(customer && { customer }) };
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
    // They are all there, each in its place: only the list was gone.
    if (found.length > 0 && isUntouched(live) && typeof storage.getItem(OLD_KEY) !== 'string') {
      const mine = tab?.getItem(TAB_KEY);
      const last = found.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]!;
      const activeId = found.some((f) => f.id === mine) ? String(mine) : last.id;
      store.place.key = projectKey(activeId);
      void store.persist.rehydrate();
      const rebuilt = { activeId, projects: found };
      writeIndex(rebuilt);
      return rebuilt;
    }
    let id = newId();
    while (found.some((f) => f.id === id)) id = newId();
    // An empty one is nobody's: it is there because one has to be open.
    const first = {
      ...entryOf(id, live),
      ...(isUntouched(live) && { standsIn: true as const }),
    };
    const next = { activeId: id, projects: [first, ...found] };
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

  function updatedAt(project: ProjectData): string {
    return project.config.meta.updatedAt;
  }

  /** Whether the open project is saved; the store itself never throws. */
  function saved() {
    if (store.saving.failed()) throw new Error('QuotaExceededError');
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
    storage.setItem(projectKey(index.activeId), compact(data));
    return data;
  }

  /** Projects with the open one's live name and date. */
  function withLive(i: LibraryIndex): ProjectEntry[] {
    const data = pickProjectData(store.getState());
    return i.projects.map(({ standsIn, ...p }) => {
      if (p.id !== i.activeId) return { ...p, ...(standsIn && { standsIn }) };
      // Once somebody works in it, it is a project like the others.
      const still = standsIn && isUntouched(data);
      return { ...p, ...entryOf(p.id, data, p.customer), ...(still && { standsIn }) };
    });
  }

  /**
   * Saves the open project, then opens `project` under `id` (new or existing entry); `of`: the one
   * a new one is a copy of.
   */
  function open(
    id: string,
    project: ProjectData,
    isNew: boolean,
    of?: string,
    nobodys = false,
  ): LibraryResult {
    const before = pickProjectData(store.getState());
    const customer = nobodys
      ? undefined
      : isNew
        ? whose(of)
        : index.projects.find((p) => p.id === id)?.customer;
    // An empty one that nobody made goes as soon as another is open.
    const left = index.activeId;
    const all = withLive(index);
    const projects = all.filter((p) => p.id === id || p.id !== left || !p.standsIn);
    try {
      saveActive();
      if (isNew) storage.setItem(projectKey(id), compact(project));
      store.place.key = projectKey(id);
      store.getState().loadProject(project);
      saved();
      const entry: ProjectEntry = {
        ...entryOf(id, project, customer),
        ...(nobodys && { standsIn: true }),
      };
      commit({
        ...index,
        activeId: id,
        projects: isNew ? [...projects, entry] : projects.map((p) => (p.id === id ? entry : p)),
      });
      if (projects.length < all.length) storage.removeItem(projectKey(left));
      tab?.setItem(TAB_KEY, id);
      remember();
      return { ok: true };
    } catch (e) {
      // The room for it was there before.
      if (isNew) storage.removeItem(projectKey(id));
      store.place.key = projectKey(left);
      store.getState().loadProject(before);
      return fail(e);
    }
  }

  /**
   * A copy with a name and dates of its own. One of a cluster that is set up is a plan for another
   * one: nothing of what was done on the servers is true of it.
   */
  function renewed(project: ProjectData, name: string): ProjectData {
    const data = structuredClone(asTemplate(project));
    const at = now().toISOString();
    data.config.meta = { ...data.config.meta, name, createdAt: at, updatedAt: at };
    // A copy is there to go on with.
    delete data.config.meta.kept;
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
     * Another tab changed the storage (the browser's `storage` event; `key` null = cleared). This
     * tab takes over the list, and keeps its own project: that one is taken from there only when the
     * other tab has the same one open. Every change is saved at once, so nothing of this tab is lost.
     */
    externalChange(key: string | null) {
      if (store.place.closed) return;
      const mine = index.activeId;
      if (key === null || key === LIBRARY_KEY) {
        const stored = readIndex();
        const entry = index.projects.find((p) => p.id === mine);
        if (stored?.projects.some((p) => p.id === mine)) index = { ...stored, activeId: mine };
        else if (stored?.away?.includes(mine)) {
          // What is half typed belongs to the one that is gone, and to no other.
          // An empty one that only stood in is nobody's loss.
          if (!isUntouched(pickProjectData(store.getState()))) taken(store.getState().config.meta.name, mine); // prettier-ignore
          storage.removeItem(projectKey(mine));
          index = stored;
          store.place.key = projectKey(stored.activeId);
          tab?.setItem(TAB_KEY, stored.activeId);
          void store.persist.rehydrate();
        } else if (stored && entry) {
          // The storage was cleared and begun anew: this one is still here.
          index = stored;
          try {
            storage.setItem(projectKey(mine), compact(pickProjectData(store.getState())));
            commit({ ...stored, activeId: mine, projects: [...stored.projects, entry] });
          } catch {
            index = { ...stored, activeId: mine, projects: [...stored.projects, entry] };
          }
        }
        if (stored) listeners.forEach((l) => l());
      }
      // The name and the date of one that another tab works on.
      const other = key?.startsWith(projectKey('')) ? key.slice(projectKey('').length) : mine;
      if (other !== mine && index.projects.some((p) => p.id === other)) {
        const read = readProject(other);
        if (read.ok) {
          const projects = index.projects.map((p) => (p.id === other ? { ...p, ...entryOf(other, read.project, p.customer) } : p)); // prettier-ignore
          index = { ...index, projects };
          listeners.forEach((l) => l());
        }
      }
      if (
        index.activeId === mine &&
        (key === projectKey(mine) || (key === null && storage.getItem(projectKey(mine)) !== null))
      )
      // prettier-ignore
      {
          const text = storage.getItem(projectKey(mine));
          if (isEdit(text, compact(pickProjectData(store.getState())))) changed(store.getState().config.meta.name, mine);
          void store.persist.rehydrate();
        }
    },
    /** Who tells it when the project of this tab was deleted in another one. */
    whenTaken(tell: typeof taken) {
      taken = tell;
    },
    /** Who tells it when another tab has changed the project that is open here. */
    whenChanged(tell: typeof changed) {
      changed = tell;
    },

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getIndex: () => index,
    /** Who tells whose a new project is (with the service, which knows the customers). */
    askWhose(tell: typeof whose) {
      whose = tell;
    },
    /** Settles whose a project is that only waits here. */
    belongsTo(id: string, customer: string) {
      const projects = withLive(index).map((p) => (p.id === id ? { ...p, customer } : p));
      commit({ ...index, projects });
    },
    /** Projects whose copy here could not be read, until the service's copy took its place. */
    damaged: (): string[] => index.damaged ?? [],
    repaired() {
      if (!index.damaged) return;
      commit(omit(index, 'damaged'));
    },
    /** Somebody signed out, here or in another tab: from now on this page writes nothing. */
    close() {
      store.place.closed = true;
    },
    /** Every project this browser has a copy of, also one that is in no list. */
    copies: (): string[] => [
      ...new Set([
        ...index.projects.map((p) => p.id),
        ...keysOf(storage).flatMap((k) => (k.startsWith(projectKey('')) ? [k.slice(projectKey('').length)] : [])), // prettier-ignore
      ]),
    ],
    /**
     * Takes the copies out of this browser, all but those in `stay`. Nothing is deleted anywhere else:
     * that is `remove`.
     */
    leave(stay: readonly string[]) {
      this.close();
      const projects = withLive(index).filter((p) => stay.includes(p.id));
      for (const id of this.copies()) if (!stay.includes(id)) storage.removeItem(projectKey(id));
      for (const key of [OPENED_KEY, OLD_KEY]) storage.removeItem(key);
      if (projects.length === 0) return storage.removeItem(LIBRARY_KEY);
      const activeId = projects.find((p) => p.id === index.activeId)?.id ?? projects[0]!.id;
      writeIndex({ activeId, projects, ...(index.removed && { removed: index.removed }) });
    },

    /** Every project, the open one with its live name. */
    list: () => withLive(index),

    /** Opens project `id`. Its saved data is checked first; on failure nothing changes. */
    switchTo,

    /**
     * A new, empty project with a name of its own, opened right away. `standsIn`: nobody asked for
     * it, there only has to be one; it is no customer's.
     */
    create(standsIn = false): LibraryResult {
      const project = newProject(now());
      const { meta } = project.config;
      meta.name = freeName(
        meta.name,
        withLive(index).map((p) => p.name),
      );
      return open(newId(), project, true, undefined, standsIn);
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
      const { activeId } = index;
      const customer = whose();
      const now = whose(activeId);
      if (customer && now && customer !== now) {
        // The empty one is of another customer: this one must not become theirs.
        const added = this.add(project);
        return added.ok ? this.remove(activeId) : added;
      }
      try {
        store.getState().loadProject(project);
        saveActive();
        // Somebody made this one, however little is in it yet.
        const projects = withLive(index).map(
          ({ standsIn, ...p }) =>
          p.id === activeId ? { ...p, ...(customer && { customer }) } : { ...p, ...(standsIn && { standsIn }) }, // prettier-ignore
        );
        commit({ ...index, projects });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /** The name for a project that comes in: with a number when its customer has one called so. */
    nameFor(name: string): string {
      const mine = whose();
      return freeName(
        name,
        withLive(index).flatMap((p) => (p.standsIn || whose(p.id) !== mine ? [] : [p.name])),
      );
    },

    /** Adds a project (import, sample) as a new entry and opens it; the open one is kept. */
    add(project: ProjectData): LibraryResult {
      return open(newId(), project, true);
    },

    /**
     * Adds a project as a new entry without opening it: the state before a change, a copy or a
     * version of project `of`, whose customer it stays with.
     */
    keep(project: ProjectData, of: string): LibraryResult {
      try {
        const id = newId();
        const customer = whose(of);
        storage.setItem(projectKey(id), compact(project));
        commit({ ...index, projects: [...withLive(index), entryOf(id, project, customer)] });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /**
     * Ends the open change (v1.8 item 4): the target stays the open project, and the project
     * as it was before is kept as its own entry under `beforeName`.
     */
    finishChange(
      beforeName: string,
      open = 0,
      facts: string[] = [],
      undone: string[] = [],
      unseen: string[] = [],
    ): LibraryResult {
      // prettier-ignore
      const before = store.getState().finishChange(beforeName, open, facts, undone, unseen);
      if (!before) return { ok: false, error: 'No change is open' };
      return this.keep(before, index.activeId);
    },

    /** A copy of the open project under `name` (a variant to compare), opened right away. */
    duplicate(name: string): LibraryResult {
      return open(newId(), renewed(pickProjectData(store.getState()), name), true, index.activeId);
    },

    /** A copy of project `id` under `name`; the open project stays open. */
    copy(id: string, name: string): LibraryResult {
      const data = this.read(id);
      return data ? this.keep(renewed(data, name), id) : fail(`No saved data for project ${id}`);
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
        storage.setItem(projectKey(id), compact(read.project));
        commit({
          ...index,
          projects: index.projects.map((p) => (p.id === id ? { ...p, name } : p)),
        });
        return { ok: true };
      } catch (e) {
        return fail(e);
      }
    },

    /** What somebody deleted here and the service has not been told yet. */
    removed: (): string[] => index.removed ?? [],
    /** The service knows it now. */
    told(id: string) {
      if (!index.removed?.includes(id)) return;
      const left = index.removed.filter((x) => x !== id);
      commit(left.length > 0 ? { ...index, removed: left } : omit(index, 'removed'));
    },

    /**
     * Deletes a project; the open one only after switching to another. The last one stays.
     * `byHand`: somebody wants it gone, so it goes from the service as well.
     */
    remove(id: string, byHand = true): LibraryResult {
      if (!index.projects.some((p) => p.id === id)) return { ok: true };
      if (index.projects.length <= 1)
        return { ok: false, error: 'The last project cannot be deleted' };
      if (id === index.activeId) {
        const other = index.projects.find((p) => p.id !== id)!;
        const switched = switchTo(other.id);
        if (!switched.ok) return switched;
      }
      try {
        const removed = byHand ? [...new Set([...(index.removed ?? []), id])].slice(-200) : index.removed; // prettier-ignore
        const away = [...new Set([...(index.away ?? []), id])].slice(-50);
        commit({ ...index, projects: index.projects.filter((p) => p.id !== id), away, ...(removed && { removed }) }); // prettier-ignore
        storage.removeItem(projectKey(id));
        // There is room again: what the browser did not take before is saved now.
        if (store.saving.failed()) store.setState({});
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
          saved();
          saveActive();
          commit({ ...index, projects: withLive(index) });
          return { ok: true };
        }
        storage.setItem(projectKey(id), compact(project));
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
    drop(id: string, byHand = false): LibraryResult {
      if (!index.projects.some((p) => p.id === id)) return { ok: true };
      if (index.projects.length <= 1) {
        const made = this.create(true);
        if (!made.ok) return made;
      }
      return this.remove(id, byHand);
    },

    /** A project's data for reading (comparison): the open one live, others from storage. */
    read(id: string): ProjectData | null {
      if (id === index.activeId) return pickProjectData(store.getState());
      const read = readProject(id);
      return read.ok ? read.project : null;
    },
  };
}

/** A project file without the spaces that make one readable: browsers keep only so much. */
const compact = (project: ProjectData) =>
  JSON.stringify(JSON.parse(serializeProject(project, new Date(project.config.meta.updatedAt))));

/**
 * Whether somebody edited it there. A read that came in there is none: it was told at every one of
 * them while a second tab was open (round 32).
 */
export const isEdit = (stored: unknown, shown: string): boolean => {
  if (stored === shown) return false;
  if (typeof stored !== 'string') return true;
  const edited = (text: string) => {
    const file = JSON.parse(text) as { project?: Record<string, unknown> };
    const all = { ...(file.project ?? (file as Record<string, unknown>)) };
    for (const k of ['servers', 'backupServer', 'exportedAt']) delete all[k];
    return JSON.stringify(all);
  };
  try {
    return edited(stored) !== edited(shown);
  } catch {
    return true;
  }
};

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
    const lib = createProjectLibrary(
      projectStore,
      localStorage,
      undefined,
      undefined,
      tabStorage(),
    );
    // Fired only in the other tabs of the same browser when one of them saves.
    window.addEventListener('storage', (e) => {
      if (e.storageArea === localStorage) lib.externalChange(e.key);
    });
    lib.whenChanged((name, id) => sayFromTab({ what: 'changed', id, name }));
    lib.whenTaken((name, id) => {
      // What stands in a field is still about the one that is gone, so it goes there.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.location.hash = '#/projects';
      window.scrollTo({ top: 0 });
      sayFromTab({ what: 'deleted', id, name });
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

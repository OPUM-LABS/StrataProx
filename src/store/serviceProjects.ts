// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { oneTabAtATime } from '../lib/tabLock.ts';
import { useSyncExternalStore } from 'react';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { toHash } from '../lib/hashNav.ts';
import { hasService, madeFor, me, tellOther, toLogin } from '../lib/service.ts';
import { calledNow } from '../lib/recordedBy.ts';
import { customerForNew, setAccess } from './access.ts';
import type { DeletedProject, ProjectInfo, StoredProject } from '../lib/serviceTypes.ts';
import { projectLibrary } from './projectLibrary.ts';
import { OTHER_IN_KEY, WAS_OPEN_KEY } from './browserKeys.ts';
import { projectStore, tabStorage } from './projectStore.ts';
import {
  createProjectSync,
  Offline,
  Refused,
  SEND_AFTER_MS,
  SignedOut,
  SYNC_EVERY_MS,
  SYNC_KEY,
  type ProjectApi,
  type ProjectList,
  type ProjectSync,
  type SyncView,
} from './projectSync.ts';

/** The projects of the self-hosted edition, kept by the service (see projectSync.ts). */

/** The largest projects take a second or two. */
const ANSWER_MS = 30_000;

async function ask(path: string, body?: unknown): Promise<{ status: number; value: unknown }> {
  let r: Response;
  try {
    r = await fetch(`./api/projects${path}`, {
      cache: 'no-store',
      // One that never ends would hold up every tab: then it counts as not reached, and is tried again.
      signal: AbortSignal.timeout(ANSWER_MS),
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
  } catch {
    throw new Offline();
  }
  if (r.status === 401) throw new SignedOut();
  const value: unknown = await r.json().catch((e: unknown) => {
    // Cut off in the middle by the time limit: that is no answer.
    if (e instanceof DOMException) throw new Offline();
    return null;
  });
  if (r.ok || r.status === 409 || r.status === 404) return { status: r.status, value };
  // The service is there and says no: that is not being offline.
  if (r.status === 400 || r.status === 403 || r.status === 413) return { status: r.status, value };
  throw new Offline();
}

const conflictOf = (value: unknown) => ({
  conflict: (value as { project: StoredProject }).project,
});

export const serviceProjectApi: ProjectApi = {
  async list(open) {
    return (await ask(open ? `?open=${open}` : '')).value as ProjectList;
  },
  async get(id) {
    const r = await ask(`/${id}`);
    if (r.status !== 200) throw new Offline();
    return r.value as StoredProject;
  },
  async revision(id, revision) {
    const r = await ask(`/${id}/revisions/${revision}`);
    return r.status === 200 ? (r.value as StoredProject) : null;
  },
  async save(id, base, text, tag, customer) {
    const r = await ask(`/${id}`, { base, text, tag, ...(customer && { customer }) });
    if (r.status === 404) return { gone: true };
    if (r.status === 400 || r.status === 403 || r.status === 413) return { refused: true };
    return r.status === 409 ? conflictOf(r.value) : (r.value as { revision: number });
  },
  async remove(id, base) {
    const r = await ask(`/${id}/remove`, { base });
    if (r.status === 404) return { gone: true };
    if (r.status === 400 || r.status === 403) throw new Error('refused');
    return r.status === 409 ? conflictOf(r.value) : { ok: true };
  },

  async restore(id, base, revision) {
    const r = await ask(`/${id}/restore`, { base, revision });
    if (r.status === 404) return { gone: true };
    if (r.status === 403) throw new Refused();
    if (r.status === 400) throw new Error('refused');
    return r.status === 409 ? conflictOf(r.value) : (r.value as { revision: number });
  },
  async undelete(key) {
    const r = await ask(`/deleted/${key}/restore`, {});
    if (r.status !== 200) throw new Offline();
    return r.value as { id: string };
  },
};

/** The kept revisions of a project, newest first. */
export const projectRevisions = async (id: string) =>
  ((await ask(`/${id}/revisions`)).value as { revisions: ProjectInfo[] }).revisions;
/** A kept revision, as a project file. */
export const projectRevision = async (id: string, revision: number) => {
  const r = await ask(`/${id}/revisions/${revision}`);
  if (r.status !== 200) throw new Offline();
  return r.value as StoredProject;
};
/** Keeps the project as it is now under a name. */
export const nameVersion = async (id: string, name: string) => {
  const r = await ask(`/${id}/mark`, { name });
  if (r.status !== 200) throw new Offline();
};
/** Deleted projects the service still keeps. */
export const deletedProjects = async () =>
  ((await ask('/deleted')).value as { deleted: DeletedProject[] }).deleted;

/** This page was made for somebody else; if the next one is again, loading it for ever helps nobody. */
function reloadOnce(): void {
  const key = `${STORAGE_PREFIX}:other-login`;
  const last = Number(tabStorage()?.getItem(key) ?? 0);
  // Again and again somebody else: then whoever sits here says who they are.
  if (Date.now() - last < 30_000) return toLogin();
  tabStorage()?.setItem(OTHER_IN_KEY, '1');
  tabStorage()?.setItem(key, String(Date.now()));
  window.location.reload();
}

let instance: ProjectSync | null = null;

/** Starts keeping the projects with the service; only where the page comes from one. */
export function serviceProjects(): ProjectSync | null {
  if (!hasService) return null;
  if (instance) return instance;
  const library = projectLibrary();
  const sync = createProjectSync({
    library,
    storage: localStorage,
    api: serviceProjectApi,
    variantName: (name) => MESSAGES[currentLocale()].projects.sync.variant(name),
    lock: (run) => oneTabAtATime(run),
    self: madeFor,
    onStranger: reloadOnce,
    tellTabs: async () => {
      tellOther();
      await new Promise((done) => window.setTimeout(done, 200));
    },
    build: document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '',
    onAccess: setAccess,
    customerForNew: () => customerForNew(library.getIndex().activeId),
    changedHands: () => {
      const was = tabStorage()?.getItem(OTHER_IN_KEY) === '1';
      tabStorage()?.removeItem(OTHER_IN_KEY);
      return was;
    },
    wasOpen: () => {
      const id = tabStorage()?.getItem(WAS_OPEN_KEY) ?? null;
      tabStorage()?.removeItem(WAS_OPEN_KEY);
      return id;
    },
    onRenumbered: ({ from, to }) => {
      // Whoever is on its page stays with it.
      if (window.location.hash === toHash({ view: 'guests', guest: from }))
        window.location.replace(toHash({ view: 'guests', guest: to }));
    },
    onGone: () => {
      // Pages about all projects stay: the one of the customers may be telling what was deleted.
      if (!/^#\/(customers|projects|access)\b/.test(window.location.hash))
        window.location.hash = toHash({ view: 'projects' });
    },
  });
  instance = sync;
  sync.subscribe(() => calledNow(sync.view().me));
  let timer = 0;
  const soon = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void sync.pass(), SEND_AFTER_MS);
  };
  library.subscribe(soon);
  projectStore.subscribe(soon);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void sync.pass();
  }, SYNC_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync.pass();
  });
  void sync.pass();
  return sync;
}

/** The copies in this browser are of somebody else: nothing of them is shown, not for a moment. */
export function copiesOfOthers(): boolean {
  if (!hasService) return false;
  try {
    const { user } = JSON.parse(String(localStorage.getItem(SYNC_KEY))) as { user?: string };
    return !!user && user !== me.name;
  } catch {
    return false;
  }
}

const NONE: SyncView = {
  status: 'synced',
  problem: '',
  local: [],
  notices: [],
  unreadable: [],
  refused: [],
  me: '',
};
const nothing = () => () => undefined;

/** React hook: how keeping the projects with the service goes; nothing on the GitHub page. */
export function useProjectSync(): SyncView {
  const sync = serviceProjects();
  return useSyncExternalStore(sync?.subscribe ?? nothing, sync?.view ?? (() => NONE));
}

import { useSyncExternalStore } from 'react';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { hasService } from '../lib/service.ts';
import type { ProjectInfo, StoredProject } from '../lib/serviceTypes.ts';
import { projectLibrary } from './projectLibrary.ts';
import { projectStore } from './projectStore.ts';
import {
  createProjectSync,
  Offline,
  SEND_AFTER_MS,
  SignedOut,
  SYNC_EVERY_MS,
  type ProjectApi,
  type ProjectSync,
  type SyncView,
} from './projectSync.ts';

/** The projects of the self-hosted edition, kept by the service (see projectSync.ts). */

async function ask(path: string, body?: unknown): Promise<{ status: number; value: unknown }> {
  let r: Response;
  try {
    r = await fetch(`./api/projects${path}`, {
      cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
  } catch {
    throw new Offline();
  }
  if (r.status === 401) throw new SignedOut();
  const value: unknown = await r.json().catch(() => null);
  if (r.ok || r.status === 409 || r.status === 404) return { status: r.status, value };
  throw new Offline();
}

const conflictOf = (value: unknown) => ({
  conflict: (value as { project: StoredProject }).project,
});

export const serviceProjectApi: ProjectApi = {
  async list() {
    return (await ask('')).value as { version: string; projects: ProjectInfo[] };
  },
  async get(id) {
    const r = await ask(`/${id}`);
    if (r.status !== 200) throw new Offline();
    return r.value as StoredProject;
  },
  async save(id, base, text) {
    const r = await ask(`/${id}`, { base, text });
    if (r.status === 404) return { gone: true };
    return r.status === 409 ? conflictOf(r.value) : (r.value as { revision: number });
  },
  async remove(id, base) {
    const r = await ask(`/${id}/remove`, { base });
    if (r.status === 404) return { gone: true };
    return r.status === 409 ? conflictOf(r.value) : { ok: true };
  },
};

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
    lock: (run) =>
      typeof navigator !== 'undefined' && 'locks' in navigator
        ? navigator.locks.request('strataprox-sync', run)
        : run(),
  });
  instance = sync;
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

const NONE: SyncView = { status: 'synced', local: [], notices: [] };
const nothing = () => () => undefined;

/** React hook: how keeping the projects with the service goes; nothing on the GitHub page. */
export function useProjectSync(): SyncView {
  const sync = serviceProjects();
  return useSyncExternalStore(sync?.subscribe ?? nothing, sync?.view ?? (() => NONE));
}

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KEPT_REVISIONS, Projects } from '../service/projects.ts';
import { ServiceError } from '../service/servers.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, Offline, type ProjectApi } from '../src/store/projectSync.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function service() {
  const dir = mkdtempSync(join(tmpdir(), 'spx-projects-'));
  dirs.push(dir);
  return { dir, projects: new Projects(dir) };
}

/** The service's project store as the page reaches it; `down` makes it unreachable. */
function apiOf(p: Projects) {
  const net = { down: false };
  const up = () => {
    if (net.down) throw new Offline();
  };
  const api: ProjectApi = {
    list: async () => (up(), p.list()),
    get: async (id) => (up(), p.get(id)),
    save: async (id, base, text) => {
      up();
      try {
        const r = p.save(id, base, text);
        return 'conflict' in r ? { conflict: r.conflict } : r;
      } catch (e) {
        if (e instanceof ServiceError && e.code === 'notFound') return { gone: true };
        throw e;
      }
    },
    remove: async (id, base) => {
      up();
      try {
        return p.remove(id, base);
      } catch (e) {
        if (e instanceof ServiceError && e.code === 'notFound') return { gone: true };
        throw e;
      }
    },
  };
  return { api, net };
}

/** A browser of its own: storage, open project, list and sync. */
function browser(api: ProjectApi) {
  const data: Record<string, string> = {};
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
    keys: () => Object.keys(data),
  };
  let tick = Date.parse('2026-12-21T12:00:00Z');
  const now = () => new Date((tick += 1000));
  const store = createProjectStore(storage, now);
  const lib = createProjectLibrary(store, storage, () => crypto.randomUUID(), now);
  const sync = createProjectSync({
    library: lib,
    storage,
    api,
    variantName: (n) => `${n} (from this browser)`,
  });
  const names = () =>
    lib
      .list()
      .map((p) => p.name)
      .sort();
  return { store, lib, sync, names };
}

describe('projects kept by the service', () => {
  it('shows the same projects in every browser, and their changes', async () => {
    const { projects } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    a.store.getState().updateMeta({ name: 'Lab' });
    await a.sync.pass();
    // A project of its own from before is asked about, not sent.
    expect(a.sync.view().local).toHaveLength(1);
    expect(projects.list().projects).toHaveLength(0);
    a.sync.moveIn(a.sync.view().local[0]!);
    await a.sync.pass();
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Lab']);

    // A new browser takes them, and drops its own untouched project.
    const b = browser(api);
    await b.sync.pass();
    expect(b.names()).toEqual(['Lab']);
    expect(b.sync.view().local).toEqual([]);
    b.lib.switchTo(b.lib.list()[0]!.id);
    b.store.getState().updateCluster({ nodeCount: 5 });
    await b.sync.pass();
    await a.sync.pass();
    expect(a.store.getState().config.cluster.nodeCount).toBe(5);

    // New, renamed and deleted projects go both ways.
    expect(a.lib.create().ok).toBe(true);
    a.store.getState().updateMeta({ name: 'Second' });
    await a.sync.pass();
    await b.sync.pass();
    expect(b.names()).toEqual(['Lab', 'Second']);
    const second = b.lib.list().find((p) => p.name === 'Second')!.id;
    expect(b.lib.remove(second).ok).toBe(true);
    await b.sync.pass();
    await a.sync.pass();
    expect(a.names()).toEqual(['Lab']);
    expect(projects.list().projects).toHaveLength(1);
  });

  it('sends an empty project only as the first one of an empty service', async () => {
    const { projects } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    a.store.getState().updateMeta({ name: 'Real' });
    expect(a.lib.create().ok).toBe(true);
    await a.sync.pass();
    expect(a.names()).toEqual(['Real']);
    expect(a.sync.view().local).toHaveLength(1);
    expect(projects.list().projects).toEqual([]);
  });

  it('keeps the changes of a browser that was behind as a variant', async () => {
    const { projects } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    const b = browser(api);
    await a.sync.pass();
    // An untouched project in an empty service is sent without asking.
    expect(projects.list().projects).toHaveLength(1);
    await b.sync.pass();
    a.store.getState().updateMeta({ name: 'Plan' });
    await a.sync.pass();
    await b.sync.pass();
    expect(b.store.getState().config.meta.name).toBe('Plan');

    // Both change it; b sends first.
    b.store.getState().updateCluster({ nodeCount: 4 });
    a.store.getState().updateCluster({ nodeCount: 6 });
    await b.sync.pass();
    await a.sync.pass();
    expect(a.store.getState().config.cluster.nodeCount).toBe(4);
    expect(a.sync.view().notices).toEqual([
      { kind: 'conflict', name: 'Plan', variant: 'Plan (from this browser)' },
    ]);
    await a.sync.pass();
    await b.sync.pass();
    expect(b.names()).toEqual(['Plan', 'Plan (from this browser)']);
    const variant = b.lib.list().find((p) => p.name.endsWith('browser)'))!.id;
    expect(b.lib.read(variant)!.config.cluster.nodeCount).toBe(6);
  });

  it('keeps changes while the service is away, and sends them later', async () => {
    const { projects } = service();
    const { api, net } = apiOf(projects);
    const a = browser(api);
    await a.sync.pass();
    net.down = true;
    a.store.getState().updateMeta({ name: 'Offline' });
    await a.sync.pass();
    expect(a.sync.view().status).toBe('offline');
    net.down = false;
    await a.sync.pass();
    expect(a.sync.view().status).toBe('synced');
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Offline']);
  });

  it('keeps the last revisions and moves deleted projects aside', async () => {
    const { projects, dir } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    await a.sync.pass();
    for (let i = 0; i < KEPT_REVISIONS + 3; i++) {
      a.store.getState().updateCluster({ nodeCount: (i % 5) + 2 });
      await a.sync.pass();
    }
    const id = projects.list().projects[0]!.id;
    expect(projects.revisions(id)).toHaveLength(KEPT_REVISIONS);
    expect(projects.revisions(id)[0]!.revision).toBe(projects.get(id).revision - 1);
    // A save with an older revision is refused and names the current one.
    const old = projects.get(id);
    expect(projects.save(id, old.revision - 1, old.text)).toMatchObject({
      conflict: { revision: old.revision },
    });
    expect(() => projects.save(id, old.revision, '{"not":"a project"}')).toThrow();
    expect(() => projects.get('../../etc/passwd')).toThrow();
    // The same project again is no new revision.
    expect(projects.save(id, old.revision, old.text)).toEqual({ revision: old.revision });
    expect(a.lib.create().ok).toBe(true);
    a.store.getState().updateMeta({ name: 'Other' });
    await a.sync.pass();
    a.lib.remove(id);
    await a.sync.pass();
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Other']);
    expect(readdirSync(join(dir, 'projects/deleted'))).toHaveLength(1);
    // A new start reads them again.
    expect(new Projects(dir).list().projects.map((p) => p.name)).toEqual(['Other']);
  });
});

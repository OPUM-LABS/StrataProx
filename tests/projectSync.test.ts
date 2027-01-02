// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { KEPT_NEWEST, Projects } from '../service/projects.ts';
import { ServiceError } from '../service/servers.ts';
import { createProjectLibrary, LIBRARY_KEY, projectKey } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, Offline, SYNC_KEY, type ProjectApi } from '../src/store/projectSync.ts';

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
    save: async (id, base, text, tag) => {
      up();
      try {
        const r = p.save(id, base, text, { tag });
        return 'conflict' in r ? { conflict: r.conflict } : r;
      } catch (e) {
        if (e instanceof ServiceError && e.code === 'notFound') return { gone: true };
        throw e;
      }
    },
    restore: async (id, base, revision) => (up(), p.restore(id, base, revision)),
    undelete: async (key) => (up(), p.undelete(key)),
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
  return { store, lib, sync, names, storage };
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
    // Nobody made the empty one: it stays here.
    expect(projects.list().projects).toHaveLength(0);
    a.store.getState().updateMeta({ name: 'Plan' });
    await a.sync.pass();
    expect(projects.list().projects).toHaveLength(1);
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

  it('says so when somebody went back to an older version', async () => {
    const { projects } = service();
    const of = (who: string): ProjectApi => {
      const { api } = apiOf(projects);
      return {
        ...api,
        save: async (id, base, text, tag) => {
          const r = projects.save(id, base, text, { tag, by: who });
          return 'conflict' in r ? { conflict: r.conflict } : r;
        },
        restore: async (id, base, revision) => projects.restore(id, base, revision, who),
      };
    };
    const [a, b] = [browser(of('Nora')), browser(of('Kim'))];
    await a.sync.pass();
    a.store.getState().updateCluster({ nodeCount: 5 });
    await a.sync.pass();
    const id = a.lib.getIndex().activeId;
    await b.sync.pass();
    b.lib.switchTo(id);
    a.store.getState().updateCluster({ nodeCount: 7 });
    await a.sync.pass();
    await b.sync.pass();
    expect(b.sync.view().notices.at(-1)).toMatchObject({ kind: 'theirs', by: 'Nora' });
    expect(b.sync.view().notices.at(-1)!.back).toBeUndefined();
    await a.sync.restore(id, projects.revisions(id).at(-1)!.revision);
    await b.sync.pass();
    expect(b.store.getState().config.cluster.nodeCount).toBe(5);
    expect(b.sync.view().notices.at(-1)!.back).toMatch(/^20\d\d-/);
    // The next edit is one like any other again.
    a.store.getState().updateCluster({ nodeCount: 6 });
    await a.sync.pass();
    await b.sync.pass();
    expect(b.sync.view().notices.at(-1)!.back).toBeUndefined();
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
    for (let i = 0; i < KEPT_NEWEST + 3; i++) {
      a.store.getState().updateCluster({ nodeCount: (i % 5) + 2 });
      await a.sync.pass();
    }
    const id = projects.list().projects[0]!.id;
    // Within ten minutes: the newest ones.
    // … and the very first one.
    expect(projects.revisions(id)).toHaveLength(KEPT_NEWEST + 1);
    expect(projects.revisions(id).at(-1)!.revision).toBe(1);
    expect(projects.revisions(id)[0]!.revision).toBe(projects.get(id).revision - 1);
    // A save with an older revision is refused and names the current one.
    const old = projects.get(id);
    const other = old.text.replace(/"nodeCount": ?\d+/, '"nodeCount":7');
    expect(other).not.toBe(old.text);
    expect(projects.save(id, old.revision - 1, other)).toMatchObject({
      conflict: { revision: old.revision },
    });
    // With the same content nothing is lost, so it is no conflict and no new revision.
    expect(projects.save(id, old.revision - 1, old.text)).toMatchObject({ revision: old.revision });
    expect(() => projects.save(id, old.revision, '{"not":"a project"}')).toThrow();
    expect(() => projects.get('../../etc/passwd')).toThrow();
    // The same project again is no new revision.
    expect(projects.save(id, old.revision, old.text)).toMatchObject({ revision: old.revision });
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

  it('restores an older version as a new one, and brings a deleted project back', async () => {
    const { projects } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    const b = browser(api);
    a.store.getState().updateMeta({ name: 'Plan' });
    await a.sync.pass();
    a.sync.moveIn(a.sync.view().local[0]!);
    await a.sync.pass();
    const id = a.lib.getIndex().activeId;
    a.store.getState().updateCluster({ nodeCount: 5 });
    await a.sync.pass();
    a.store.getState().updateCluster({ nodeCount: 7 });
    await a.sync.pass();
    expect(projects.revisions(id).map((r) => r.revision)).toEqual([2, 1]);
    // Changed here and not sent yet: kept among the versions as well.
    a.store.getState().updateMeta({ name: 'Plan, edited' });
    expect(await a.sync.restore(id, 2)).toBe(true);
    expect(a.store.getState().config.meta.name).toBe('Plan');
    expect(a.store.getState().config.cluster.nodeCount).toBe(5);
    expect(projects.get(id).revision).toBe(5);
    expect(projects.revisions(id)[0]).toMatchObject({ revision: 4, name: 'Plan, edited' });
    await b.sync.pass();
    expect(b.names()).toEqual(['Plan']);

    // Based on an older revision: refused, and the browser shows the newer one.
    b.lib.switchTo(id);
    b.store.getState().updateCluster({ nodeCount: 4 });
    await b.sync.pass();
    expect(await a.sync.restore(id, 1)).toBe(true);
    expect(a.store.getState().config.cluster.nodeCount).not.toBe(4);
    expect(projects.restore(id, 1, 2)).toMatchObject({ conflict: {} });

    // Deleted elsewhere and brought back, with its versions.
    await b.sync.pass();
    expect(b.lib.create().ok).toBe(true);
    b.lib.remove(id);
    await b.sync.pass();
    await a.sync.pass();
    expect(a.lib.list().some((p) => p.id === id)).toBe(false);
    const [gone] = projects.deletedProjects();
    expect(gone).toMatchObject({ id, name: 'Plan' });
    expect(await a.sync.undelete(gone!.key)).toBe(id);
    expect(a.lib.list().some((p) => p.id === id)).toBe(true);
    expect(projects.revisions(id).length).toBeGreaterThan(3);
    expect(projects.deletedProjects()).toEqual([]);
    expect(() => projects.undelete('../x')).toThrow();
  });

  it('asks again instead of deleting, when the service was replaced', async () => {
    const first = service();
    const link = { api: apiOf(first.projects).api };
    const api: ProjectApi = {
      list: () => link.api.list(),
      get: (id) => link.api.get(id),
      save: (id, base, text, tag) => link.api.save(id, base, text, tag),
      remove: (id, base) => link.api.remove(id, base),
      restore: (id, base, r) => link.api.restore(id, base, r),
      undelete: (key) => link.api.undelete(key),
    };
    const a = browser(api);
    a.store.getState().updateMeta({ name: 'Kept' });
    await a.sync.pass();
    a.sync.moveIn(a.sync.view().local[0]!);
    await a.sync.pass();
    expect(first.projects.list().projects).toHaveLength(1);
    // The same address, but its data is gone.
    link.api = apiOf(service().projects).api;
    await a.sync.pass();
    expect(a.names()).toEqual(['Kept']);
    expect(a.sync.view().local).toHaveLength(1);
    // After a reload, the page still lists it.
    const again = createProjectSync({
      library: a.lib,
      storage: a.storage,
      api,
      variantName: (n) => n,
    });
    await again.pass();
    expect(again.view().local).toHaveLength(1);
  });
});

describe('a browser that has lost something', () => {
  /** A project with work in it that the service keeps, and a browser that has it. */
  async function kept() {
    const { projects } = service();
    const { api } = apiOf(projects);
    const a = browser(api);
    a.store.getState().updateMeta({ name: 'Main' });
    a.store.getState().updateCluster({ nodeCount: 5 });
    await a.sync.pass();
    a.sync.moveIn(a.sync.view().local[0]!);
    await a.sync.pass();
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Main']);
    return { projects, api, a };
  }
  /** The page is opened again in the same browser, with what its storage still has. */
  const again = (api: ProjectApi, storage: ReturnType<typeof browser>['storage']) => {
    const store = createProjectStore(storage);
    const lib = createProjectLibrary(store, storage);
    return { store, lib, sync: createProjectSync({ library: lib, storage, api, variantName: (n) => `${n} (here)` }) }; // prettier-ignore
  };
  const nodesIn = (projects: Projects) =>
    projects.list().projects.map((p) => JSON.parse(projects.get(p.id).text).project.config.cluster.nodeCount as number); // prettier-ignore

  it('never deletes a project on the service because its own list is broken', async () => {
    const { projects, api, a } = await kept();
    const id = projects.list().projects[0]!.id;
    a.storage.setItem(LIBRARY_KEY, '{broken');
    const b = again(api, a.storage);
    await b.sync.pass();
    await b.sync.pass();
    expect(projects.list().projects.map((p) => p.id)).toContain(id);
    expect(projects.list().deleted).toEqual([]);
    expect(b.lib.list().map((p) => p.id)).toContain(id);
  });

  it.each([
    ['its projects', (k: string) => k !== LIBRARY_KEY && k !== SYNC_KEY],
    ['its projects and their list', (k: string) => k !== SYNC_KEY],
  ])('never empties or deletes a project because it has lost %s', async (_, lost) => {
    const { projects, api, a } = await kept();
    for (const k of a.storage.keys()) if (lost(k)) a.storage.removeItem(k);
    const b = again(api, a.storage);
    await b.sync.pass();
    await b.sync.pass();
    expect(nodesIn(projects)).toContain(5);
    expect(b.lib.list().map((p) => p.name)).toContain('Main');
  });

  it('makes no copy when only a read or a new version has touched the project', async () => {
    const { projects, api, a } = await kept();
    const id = projects.list().projects[0]!.id;
    // The nightly read ticks a task and notes it, on the service.
    const now = projects.get(id);
    const night = JSON.parse(now.text);
    night.project.checklistState = { ...night.project.checklistState, 'operate.updates': true };
    night.project.taskLog = [{ task: 'operate.updates', title: '', day: '2026-12-31', who: '', result: 'ok', note: '', by: 'read' }]; // prettier-ignore
    projects.save(id, now.revision, JSON.stringify(night), { byRead: true });
    // And the new version of the page counts its own copy as another one.
    const state = JSON.parse(a.storage.getItem(SYNC_KEY)!);
    state.known[id].hash = 'before-the-update';
    a.storage.setItem(SYNC_KEY, JSON.stringify(state));
    const b = again(api, a.storage);
    await b.sync.pass();
    await b.sync.pass();
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Main']);
    expect(b.lib.list().map((p) => p.name)).toEqual(['Main']);
    expect(b.lib.read(id)!.checklistState['operate.updates']).toBe(true);
  });

  it('still keeps what was edited here when nobody can put the two together', async () => {
    const { projects, api, a } = await kept();
    const id = projects.list().projects[0]!.id;
    const now = projects.get(id);
    const other = JSON.parse(now.text);
    other.project.config.cluster.nodeCount = 7;
    other.project.config.meta.updatedAt = '2026-12-31T20:00:00.000Z';
    projects.save(id, now.revision, JSON.stringify(other));
    a.store.getState().updateCluster({ nodeCount: 4 });
    const b = again(api, a.storage);
    await b.sync.pass();
    await b.sync.pass();
    expect(nodesIn(projects).sort()).toEqual([4, 7]);
  });

  it('fetches a project again whose place in the browser is empty, also one that is not open', async () => {
    const { projects, api, a } = await kept();
    const id = projects.list().projects[0]!.id;
    a.lib.create();
    a.store.getState().updateMeta({ name: 'Other' });
    await a.sync.pass();
    a.storage.removeItem(projectKey(id));
    const b = again(api, a.storage);
    expect(b.lib.read(id)).toBeNull();
    await b.sync.pass();
    expect(b.lib.read(id)!.config.cluster.nodeCount).toBe(5);
    expect(b.lib.list().map((p) => p.name).sort()).toEqual(['Main', 'Other']); // prettier-ignore
    expect(projects.list().projects).toHaveLength(2);
  });

  it('leaves no empty project behind once the others are back', async () => {
    const { projects, api, a } = await kept();
    // The storage was cleared, and another tab has written its state again.
    for (const k of a.storage.keys()) if (k !== SYNC_KEY) a.storage.removeItem(k);
    const b = again(api, a.storage);
    await b.sync.pass();
    await b.sync.pass();
    expect(b.lib.list().map((p) => p.name)).toEqual(['Main']);
    expect(b.sync.view().local).toEqual([]);
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Main']);
  });

  it('still deletes what somebody deletes, also when the service was away', async () => {
    const { projects, api, a } = await kept();
    a.lib.create();
    a.store.getState().updateMeta({ name: 'Other' });
    await a.sync.pass();
    const main = projects.list().projects.find((p) => p.name === 'Main')!.id;
    a.lib.drop(main, true);
    // The page is closed before it could say so.
    const b = again(api, a.storage);
    await b.sync.pass();
    expect(projects.list().projects.map((p) => p.name)).toEqual(['Other']);
    expect(projects.deletedProjects().map((d) => d.name)).toEqual(['Main']);
  });
});

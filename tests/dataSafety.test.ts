// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Deployments } from '../service/deployments.ts';
import { IsoStore } from '../service/isoStore.ts';
import { keptRevisions, Projects } from '../service/projects.ts';
import { ServiceError, Servers } from '../service/servers.ts';
import { certificate } from '../service/tls.ts';
import { renderCreateScript } from '../src/engine/guestCreate.ts';
import { factsOf } from '../src/engine/collector.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { ProjectConfigSchema, type ProjectData } from '../src/model/schema.ts';
import { ServerFactsSchema } from '../src/model/serverFacts.ts';
import { withFreeServers, withoutGoneServers } from '../src/model/serverOrder.ts';
import { OPENED_KEY } from '../src/store/place.ts';
import { createProjectLibrary, projectKey } from '../src/store/projectLibrary.ts';
import { BACKUP_KEY, createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { createProjectSync, Offline, type ProjectApi } from '../src/store/projectSync.ts';
import { fakeServer, SERVERS } from './clusterFixture.ts';

const dirs: string[] = [];
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'spx-safety-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function apiOf(of: () => Projects, hooks: { onGet?: () => void; build?: string } = {}) {
  const gone = <T>(run: () => T): T | { gone: true } => {
    try {
      return run();
    } catch (e) {
      if (e instanceof ServiceError && e.code === 'notFound') return { gone: true };
      throw e;
    }
  };
  const net = { down: false };
  const up = () => {
    if (net.down) throw new Offline();
    return of();
  };
  const api: ProjectApi = {
    list: async () => ({ ...up().list(), ...(hooks.build ? { build: hooks.build } : {}) }),
    get: async (id) => {
      const p = up().get(id);
      hooks.onGet?.();
      return p;
    },
    save: async (id, base, text, tag) => {
      try {
        return gone(() => up().save(id, base, text, { tag }));
      } catch (e) {
        if (e instanceof ServiceError && e.code === 'input') return { refused: true };
        throw e;
      }
    },
    restore: async (id, base, revision) => up().restore(id, base, revision),
    undelete: async (key) => up().undelete(key),
    remove: async (id, base) => gone(() => up().remove(id, base)),
  };
  return { api, net };
}

/** A browser: `data` is what stays when its page is loaded again. */
function browser(api: ProjectApi, data: Record<string, string> = {}, build = '') {
  let room = Infinity;
  const size = () => Object.values(data).reduce((n, v) => n + v.length, 0);
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      if (size() - (data[k]?.length ?? 0) + v.length > room) throw new Error('QuotaExceededError');
      data[k] = v;
    },
    removeItem: (k: string) => void delete data[k],
    keys: () => Object.keys(data),
  };
  let tick = Date.parse('2026-12-21T12:00:00Z') + Object.keys(data).length * 60_000;
  const now = () => new Date((tick += 1000));
  const store = createProjectStore(storage, now);
  const lib = createProjectLibrary(store, storage, () => crypto.randomUUID(), now);
  let gone = 0;
  const sync = createProjectSync({
    library: lib,
    storage,
    api,
    build,
    variantName: (n) => `${n} (from this browser)`,
    onGone: () => gone++,
  });
  const names = () =>
    lib
      .list()
      .map((p) => p.name)
      .sort();
  return {
    ...{ store, lib, sync, names, data },
    gone: () => gone,
    kinds: () => sync.view().notices.map((n) => n.kind),
    limit: (extra: number) => (room = size() + extra),
    /** Loads the page again. */
    reload: () => browser(api, data, build),
  };
}
type Browser = ReturnType<typeof browser>;

const named = (name: string, change: (p: ProjectData) => void = () => undefined) => {
  const p = createDefaultProject(new Date('2026-12-20T12:00:00Z'));
  p.config.meta.name = name;
  change(p);
  return p;
};
const names = (p: Projects) =>
  p
    .list()
    .projects.map((x) => x.name)
    .sort();
/** Opens a project with a name and brings it to the service. */
async function begin(b: Browser, name: string) {
  b.lib.begin(named(name));
  await b.sync.pass();
  for (const id of b.sync.view().local) b.sync.moveIn(id);
  await b.sync.pass();
  return b.lib.getIndex().activeId;
}

describe('a copy in the browser that cannot be read', () => {
  it('never replaces the project of everyone', async () => {
    const projects = new Projects(folder());
    const { api } = apiOf(() => projects);
    for (const damage of [
      (text: string) => text.slice(0, 200),
      (text: string) => text.replace(/"nodeCount":\d+/, '"nodeCount":99'),
    ]) {
      const a = browser(api);
      const id = await begin(a, 'My cluster');
      const b = browser(api);
      await b.sync.pass();
      delete a.data[OPENED_KEY];
      a.data[projectKey(id)] = damage(a.data[projectKey(id)]!);
      const again = a.reload();
      expect(again.store.getState().restoreError).not.toBeNull();
      expect(again.data[BACKUP_KEY]!.length).toBeGreaterThan(100);
      await again.sync.pass();
      await again.sync.pass();
      expect(names(projects)).toEqual(['My cluster']);
      expect(again.lib.getIndex().activeId).toBe(id);
      expect(again.store.getState().config.meta.name).toBe('My cluster');
      expect(again.names()).toEqual(['My cluster']);
      expect(again.kinds()).toContain('repaired');
      await b.sync.pass();
      expect(b.names()).toEqual(['My cluster']);
      projects.remove(id, projects.get(id).revision);
    }
  });

  it('is remembered while StrataProx cannot be reached', async () => {
    const projects = new Projects(folder());
    const { api, net } = apiOf(() => projects);
    const a = browser(api);
    const id = await begin(a, 'Plan');
    // An older copy of it, from the last time another project was opened.
    expect(a.lib.create().ok).toBe(true);
    expect(a.lib.switchTo(id).ok).toBe(true);
    a.store.getState().updateCluster({ nodeCount: 7 });
    await a.sync.pass();
    a.data[projectKey(id)] = '{"app":"strataprox","proj';
    net.down = true;
    const off = a.reload();
    expect(off.store.getState().config.meta.name).toBe('Plan');
    expect(off.store.getState().restoredFrom).not.toBeNull();
    await off.sync.pass();
    net.down = false;
    const on = off.reload();
    await on.sync.pass();
    await on.sync.pass();
    const text = parseProjectFile(projects.get(id).text);
    expect(text.ok && text.project.config.cluster.nodeCount).toBe(7);
    expect(on.store.getState().config.cluster.nodeCount).toBe(7);
  });

  it('opens an empty one of its own without a service, and leaves the others alone', () => {
    const { api } = apiOf(() => new Projects(folder()));
    const a = browser(api);
    a.lib.begin(named('One'));
    a.lib.add(named('Two'));
    const { activeId } = a.lib.getIndex();
    delete a.data[OPENED_KEY];
    a.data[projectKey(activeId)] = 'x';
    const again = a.reload();
    expect(again.lib.getIndex().activeId).not.toBe(activeId);
    expect(again.names()).toContain('One');
    expect(again.data[BACKUP_KEY]).toBe('x');
  });
});

describe('projects that are missing on the service', () => {
  it('stay in the browsers after an older backup was put back', async () => {
    const dir = folder();
    let projects = new Projects(dir);
    const { api } = apiOf(() => projects);
    const a = browser(api);
    const id = await begin(a, 'Old');
    const backup = folder();
    cpSync(dir, backup, { recursive: true });
    a.store.getState().updateCluster({ nodeCount: 7 });
    await a.sync.pass();
    a.lib.add(named('Made after the backup'));
    await a.sync.pass();
    const b = browser(api);
    await b.sync.pass();

    rmSync(dir, { recursive: true });
    cpSync(backup, dir, { recursive: true });
    projects = new Projects(dir);
    // Someone works on until the revision numbers meet.
    const now = projects.get(id);
    projects.save(id, now.revision, now.text.replace(/"customer": ""/, '"customer": "ACME"'));
    expect(projects.get(id).revision).toBe(now.revision + 1);
    await a.sync.pass();
    await b.sync.pass();
    for (const x of [a, b]) {
      expect(x.names()).toEqual(['Made after the backup', 'Old', 'Old (from this browser)']);
      expect(x.kinds().sort()).toEqual(['missing', 'older']);
      expect(x.lib.read(id)!.config.report.customer).toBe('ACME');
      // Only here, until someone moves them in.
      expect(x.sync.view().local).toHaveLength(2);
    }
    expect(names(projects)).toEqual(['Old']);
  });

  it('go when someone deleted them, and the browser that had one open says so', async () => {
    const projects = new Projects(folder());
    const { api } = apiOf(() => projects);
    const a = browser(api);
    await begin(a, 'One');
    a.lib.add(named('Two'));
    await a.sync.pass();
    const two = a.lib.getIndex().activeId;
    const b = browser(api);
    await b.sync.pass();
    b.lib.switchTo(two);
    a.lib.remove(two);
    await a.sync.pass();
    await b.sync.pass();
    expect(b.names()).toEqual(['One']);
    expect(b.kinds()).toEqual(['gone']);
    expect(b.gone()).toBe(1);
  });

  it('come back from their last version when a file is damaged', async () => {
    const dir = folder();
    let projects = new Projects(dir);
    const { api } = apiOf(() => projects);
    const a = browser(api);
    const id = await begin(a, 'One');
    a.store.getState().updateCluster({ nodeCount: 5 });
    await a.sync.pass();
    writeFileSync(join(dir, 'projects', `${id}.json`), '');
    const lines: string[] = [];
    projects = new Projects(dir, (l) => lines.push(l));
    expect(names(projects)).toEqual(['One']);
    expect(lines.join('\n')).toMatch(/cannot be read/);
    expect(readdirSync(join(dir, 'projects')).some((n) => n.includes('.damaged-'))).toBe(true);
    await a.sync.pass();
    // The newer copy of the browser is not lost either.
    expect(a.names()).toEqual(['One', 'One (from this browser)']);

    // Without any version to put in its place, the browser's copy stays.
    rmSync(join(dir, 'projects/history'), { recursive: true });
    writeFileSync(join(dir, 'projects', `${id}.json`), '{');
    projects = new Projects(dir);
    await a.sync.pass();
    expect(a.names()).toContain('One');
    a.sync.moveIn(id);
    await a.sync.pass();
    expect(names(projects)).toContain('One');
  });
});

describe('keeping projects in step', () => {
  it('keeps what is typed while a newer version arrives', async () => {
    const projects = new Projects(folder());
    let typed = () => {};
    const { api } = apiOf(() => projects, { onGet: () => typed() });
    const a = browser(api);
    const id = await begin(a, 'P');
    const b = browser(api);
    await b.sync.pass();
    a.store.getState().updateReport({ customer: 'from A' });
    await a.sync.pass();
    typed = () => {
      typed = () => {};
      b.store.getState().updateReport({ customer: 'typed in B' });
    };
    await b.sync.pass();
    await b.sync.pass();
    expect(b.lib.read(id)!.config.report.customer).toBe('from A');
    const kept = b.lib.list().find((p) => p.name === 'P (from this browser)')!;
    expect(b.lib.read(kept.id)!.config.report.customer).toBe('typed in B');
  });

  it('goes on with the others when one cannot be read or is not taken', async () => {
    const dir = folder();
    let projects = new Projects(dir);
    const { api } = apiOf(() => projects);
    const a = browser(api);
    const id = await begin(a, 'One');
    a.lib.add(named('Two'));
    await a.sync.pass();
    const file = join(dir, 'projects', `${id}.json`);
    const { text } = projects.get(id);
    const newer = text.replace('"schemaVersion": 1', '"schemaVersion": 99');
    writeFileSync(file, JSON.stringify({ revision: 9, savedAt: '2026-12-21', text: newer }));
    projects = new Projects(dir);
    const b = browser(api);
    await b.sync.pass();
    expect(b.sync.view().status).toBe('synced');
    expect(b.sync.view().unreadable).toEqual(['One']);
    expect(b.names()).toEqual(['Two']);

    b.store.setState((s) => ({
      config: { ...s.config, cluster: { ...s.config.cluster, nodeCount: 99 } },
    }));
    await b.sync.pass();
    expect(b.sync.view()).toMatchObject({ status: 'synced', refused: ['Two'] });
    b.store.getState().updateCluster({ nodeCount: 4 });
    await b.sync.pass();
    expect(b.sync.view().refused).toEqual([]);
  });

  it('saves nothing from a page of before an update', async () => {
    const projects = new Projects(folder());
    const { api } = apiOf(() => projects, { build: 'new.js' });
    const a = browser(api, {}, 'old.js');
    a.lib.begin(named('Mine'));
    await a.sync.pass();
    expect(a.sync.view().status).toBe('outdated');
    expect(names(projects)).toEqual([]);
  });
});

describe('a browser without room', () => {
  it('opens no project halfway and says that nothing is saved', () => {
    const { api } = apiOf(() => new Projects(folder()));
    const a = browser(api);
    a.lib.begin(named('Small'));
    a.lib.add(named('Big', (p) => (p.config.report.intro = 'x'.repeat(1900))));
    const big = a.lib.getIndex().activeId;
    const small = a.lib.list().find((p) => p.name === 'Small')!.id;
    expect(a.lib.switchTo(small).ok).toBe(true);
    a.limit(50);
    // Opening one needs no room: each has its place already.
    expect(a.lib.switchTo(big).ok).toBe(true);
    expect(a.store.getState().config.report.intro).toHaveLength(1900);
    expect(a.lib.switchTo(small).ok).toBe(true);
    // A new one does: without it, the open one stays, whole.
    expect(a.lib.add(named('Third')).ok).toBe(false);
    expect(a.store.getState().config.meta.name).toBe('Small');
    expect(a.names()).toEqual(['Big', 'Small']);
    a.store.getState().updateReport({ customer: 'y'.repeat(100) });
    expect(a.store.saving.failed()).toBe(true);
    const again = a.reload();
    expect(again.names()).toEqual(['Big', 'Small']);
    expect(again.lib.switchTo(small).ok).toBe(true);
    expect(again.lib.switchTo(big).ok).toBe(true);
    expect(again.store.getState().config.report.intro).toHaveLength(1900);
    a.store.getState().updateReport({ customer: '' });
    expect(a.store.saving.failed()).toBe(false);
  });
});

describe('older versions', () => {
  it('outlast an evening of clicking', () => {
    const now = Date.parse('2026-12-23T20:00:00Z');
    const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    const all = [
      // Yesterday's design, last month's, and a click every ten seconds since an hour.
      { revision: 1, savedAt: at(60 * 24 * 40) },
      { revision: 2, savedAt: at(60 * 24 * 20) },
      { revision: 3, savedAt: at(60 * 24) },
      { revision: 4, savedAt: at(61), marked: true },
      ...Array.from({ length: 360 }, (_, i) => ({ revision: 5 + i, savedAt: at(60 - i / 6) })),
    ];
    const kept = keptRevisions(all, now);
    // The first one too, however old: how it was right after an import.
    for (const r of [1, 2, 3, 4, 364, 363, 362, 361, 360]) expect(kept).toContain(r);
    expect(kept).not.toContain(5);
    expect(kept.size).toBeLessThan(16);
  });

  it('mark the one before a reset, and one that cannot be read hides none', () => {
    const dir = folder();
    const projects = new Projects(dir);
    const id = crypto.randomUUID();
    const design = named('Design', (p) => (p.config.cluster.nodeCount = 5));
    projects.save(id, null, serializeProject(design));
    const empty = createDefaultProject(new Date('2026-12-21T09:00:00Z'));
    projects.save(id, 1, serializeProject(empty));
    for (let i = 0; i < 30; i++) {
      empty.checklistState[`step${i}`] = true;
      projects.save(id, 2 + i, serializeProject(empty));
    }
    const before = projects.revisions(id).find((r) => r.marked)!;
    expect(before).toMatchObject({ revision: 1, name: 'Design' });
    writeFileSync(join(dir, 'projects/history', id, '00000001.json'), '');
    const later = new Projects(dir).revisions(id);
    expect(later.length).toBeGreaterThan(3);
    expect(later.some((r) => r.revision === 1)).toBe(false);
  });
});

describe('changes that keep the rest', () => {
  it('cancelling one keeps names, racks and the order list', () => {
    const data: Record<string, string> = {};
    const store = createProjectStore({
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => void (data[k] = v),
      removeItem: (k) => void delete data[k],
    });
    const s = () => store.getState();
    s().startChange('Add a server');
    s().updateCluster({ nodeCount: 4 });
    s().updateMeta({ name: 'Renamed', purpose: 'homelab' });
    s().setOrderDelivery({ note: 'ring twice' });
    s().setDeviceName('switch-a', 'core-1');
    s().cancelChange();
    expect(s().config.cluster.nodeCount).toBe(3);
    expect(s().config.meta).toMatchObject({ name: 'Renamed', purpose: 'homelab' });
    expect(s().config.order?.delivery?.note).toBe('ring twice');
  });

  it('“Solve it” takes unexplained edits into the change', () => {
    const data: Record<string, string> = {};
    const store = createProjectStore({
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => void (data[k] = v),
      removeItem: (k) => void delete data[k],
    });
    const s = () => store.getState();
    store.setState((x) => ({
      config: { ...x.config, meta: { ...x.config.meta, running: true, unread: ['power.no-ups'] } },
    }));
    s().updateCluster({ nodeCount: 5 });
    expect(s().asRuns?.cluster.nodeCount).toBe(3);
    s().solve(s().config, 'A fix');
    expect(s().change?.before.cluster.nodeCount).toBe(3);
  });

  it('a server that left takes its storages along, and the next one gets a free address', () => {
    const c = createDefaultProject().config;
    c.cluster.nodeCount = 5;
    const base = { fileProtocol: 'nfs', blockProtocol: 'iscsi', sanPortSpeed: '10G' } as const;
    const extra = (id: string, nodes: number[]) => ({
      ...{ ...base, id, kind: 'local-zfs' as const, multipathPaths: 2, content: ['images'] },
      ...{ room: 'a', addresses: c.storage.extra[0]?.addresses ?? [], nodes },
    });
    c.storage.extra = [extra('fast', [2, 5]), extra('only', [5])] as never;
    c.storage.mainNodes = [5];
    c.cluster.nodeCount = 4;
    const left = withoutGoneServers(c);
    expect(left.storage.extra.map((e) => [e.id, e.nodes])).toEqual([['fast', [2]]]);
    expect(left.storage.mainNodes).toBeUndefined();

    const high = createDefaultProject().config;
    high.network.addressing.firstHostId = 222;
    high.network.addressing.hostIds = { '3': 254 };
    high.network.naming.own = { '3': 'pve33' };
    high.cluster.nodeCount = 4;
    const grown = withFreeServers(high, 3);
    expect(ProjectConfigSchema.safeParse(grown).success).toBe(true);
  });
});

describe('text of servers', () => {
  it('brings no line of its own into a script', () => {
    const first = factsOf(fakeServer(SERVERS[0]!));
    const evil = { ...first, host: 'pve1\ntouch /tmp/owned #' };
    const read = ServerFactsSchema.parse(evil);
    expect(read.host).not.toMatch(/\s/);
    const c = createDefaultProject().config;
    const guest = newGuest('linux', []);
    const script = renderCreateScript(guest, c, planNetwork(c), { '1': read }, read.host);
    expect(script.split('\n').some((l) => l.startsWith('touch'))).toBe(false);
  });
});

describe('a service with damaged files or a full disk', () => {
  it('starts without them and says so', () => {
    const dir = folder();
    const id = crypto.randomUUID();
    mkdirSync(join(dir, 'deploy', id), { recursive: true });
    writeFileSync(join(dir, 'deploy', id, 'deployment.json'), '');
    writeFileSync(join(dir, 'servers.json'), '{"no":"list"}');
    writeFileSync(join(dir, 'tls.crt'), 'no certificate');
    const lines: string[] = [];
    const log = (l: string) => lines.push(l);
    expect(new Servers(dir, log).state().servers).toEqual([]);
    const deployments = new Deployments(dir, log, { projects: new Projects(dir) });
    expect(deployments.list()).toEqual([]);
    expect(deployments.get(id)).toBeNull();
    expect(certificate(dir, [], log)).toMatchObject({ own: true, unusable: true });
    expect(lines.filter((l) => /cannot be (read|used)/.test(l)).length).toBeGreaterThan(2);
  });

  it('survives a nightly read whose day cannot be noted, and a clock that was wrong', async () => {
    const dir = folder();
    let now = new Date(2026, 11, 23, 1, 0).getTime();
    const lines: string[] = [];
    const servers = new Servers(dir, (l) => lines.push(l), { now: () => now });
    mkdirSync(join(dir, 'reads.json.new'));
    now = new Date(2026, 11, 23, 3, 0).getTime();
    await servers.tick();
    expect(lines.join('\n')).toMatch(/could not be saved/);
    expect(servers.tick()).toBeNull();
    rmSync(join(dir, 'reads.json.new'), { recursive: true });
    now = new Date(2036, 0, 1, 3, 0).getTime();
    await servers.tick();
    now = new Date(2026, 11, 24, 3, 0).getTime();
    expect(servers.tick()).not.toBeNull();
  });

  it('a stopped download never touches the next one', async () => {
    const dir = folder();
    const name = 'proxmox-ve_9.3-1.iso';
    const bodies: ((size: number) => void)[] = [];
    const store = new IsoStore(dir, () => undefined, {
      // SHA-256 of "iso".
      fetchText: async () =>
        `df2f94bcaf7ed0b86ff5c5e2d6b1c8a4c5cf1a5a9b7d7e0f8a4b1b6f3e5d2c1a  ${name}\n`,
      fetchFile: (_url, signal) =>
        new Promise((done, fail) => {
          bodies.push((size) => done({ body: Readable.from(['iso']), size }));
          signal.addEventListener('abort', () => fail(new Error('aborted')));
        }),
    });
    await store.download(name);
    store.cancel();
    await store.download(name);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.state().job).toMatchObject({ name, error: null });
    bodies[1]!(3);
    // It is not the file on the list; what matters is that it came to that, however slow the disk.
    await vi.waitFor(() => expect(store.state().job?.error).toMatch(/checksum/), 4000);
    expect(existsSync(dir) && readdirSync(dir).filter((n) => n.endsWith('.part'))).toEqual([]);
  });
});

it('keeps the data of a project as it is', () => {
  const p = named('Same');
  const r = parseProjectFile(serializeProject(p));
  expect(r.ok && pickProjectData(r.project)).toEqual(pickProjectData(p));
});

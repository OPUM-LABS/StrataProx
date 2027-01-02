// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Customers } from '../service/customers.ts';
import { Projects } from '../service/projects.ts';
import { Scope } from '../service/scope.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { mergeProjects, withMine } from '../src/lib/mergeProjects.ts';
import type { Rights } from '../src/lib/rights.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, type ProjectApi } from '../src/store/projectSync.ts';

const base = (): ProjectData => SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0));
const edit = (change: (p: ProjectData) => void): ProjectData => {
  const p = base();
  change(p);
  return p;
};
const EN = MESSAGES.en;

describe('two changes at once', () => {
  it('count both, down to the single setting', () => {
    const anna = edit((p) => {
      p.config.cluster.compute.ramPerNodeGb = 512;
      p.config.rooms.servers = ['a', 'a', 'b'];
      p.checklistState = { 'prep.firmware': true };
      p.config.security.admins.push('carla');
    });
    const ben = edit((p) => {
      p.config.cluster.compute.coresPerSocket = 48;
      p.config.storage.bootDiskGb = 960;
      p.checklistState = { 'prep.bios': true };
      p.config.security.admins.shift();
    });
    const r = mergeProjects(base(), ben, anna)!;
    expect(r.clashes).toEqual([]);
    expect(r.project.config.cluster.compute).toMatchObject({
      ramPerNodeGb: 512,
      coresPerSocket: 48,
    });
    expect(r.project.config.storage.bootDiskGb).toBe(960);
    expect(r.project.config.rooms.servers).toEqual(['a', 'a', 'b']);
    expect(r.project.checklistState).toEqual({ 'prep.firmware': true, 'prep.bios': true });
    expect(r.project.config.security.admins).toEqual(['bob', 'carla']);
  });

  it('say where both changed the same, keep what was there first, and can take the other', () => {
    const anna = edit((p) => void (p.config.cluster.compute.ramPerNodeGb = 96));
    const ben = edit((p) => {
      p.config.cluster.compute.ramPerNodeGb = 192;
      p.config.meta.name = 'Renamed';
    });
    const r = mergeProjects(base(), ben, anna)!;
    expect(r.project.config.cluster.compute.ramPerNodeGb).toBe(96);
    expect(r.project.config.meta.name).toBe('Renamed');
    expect(r.clashes).toEqual([
      { path: ['config', 'cluster', 'compute', 'ramPerNodeGb'], mine: 192, theirs: 96 },
    ]);
    expect(withMine(r.project, r.clashes[0]!)!.config.cluster.compute.ramPerNodeGb).toBe(192);
  });

  it('put lists with names together, entry by entry', () => {
    const log = (task: string, who: string) => ({ task, title: task, day: '2026-12-25', who, result: 'ok' as const, note: '' }); // prettier-ignore
    const guest = (id: number, name: string) => ({ ...base().guests[0], id, name });
    const start = base();
    start.taskLog = [log('a', 'Vera')];
    const anna = structuredClone(start);
    const ben = structuredClone(start);
    anna.taskLog!.push(log('b', 'Anna'));
    ben.taskLog!.push(log('c', 'Ben'));
    const r = mergeProjects(start, ben, anna)!;
    expect(r.project.taskLog!.map((l) => l.who)).toEqual(['Vera', 'Anna', 'Ben']);
    void guest;
  });

  it('are not mixed when one of them is another project, or nothing valid comes out', () => {
    const reset = createDefaultProject(new Date('2026-12-25T00:00:00Z'));
    expect(mergeProjects(base(), base(), reset)).toBeNull();
    // Each is fine alone; together one server would have to be a cluster.
    const single = edit((p) => {
      p.config.cluster.deployment = 'standalone';
      p.config.cluster.nodeCount = 1;
    });
    const more = edit((p) => void (p.config.cluster.nodeCount = 5));
    const r = mergeProjects(base(), more, single);
    expect(r === null || r.clashes.length > 0).toBe(true);
  });
});

describe('what changed', () => {
  it('names every setting that differs, also those nobody thought of', () => {
    const after = edit((p) => {
      p.config.cluster.compute.ramPerNodeGb = 512;
      p.config.meta.purpose = 'homelab';
      p.config.power.serverWatts = 450;
      p.config.racks = { use: 'new' };
      p.checklistState = { 'prep.firmware': true };
    });
    const list = whatChanged(base(), after, EN);
    expect(list.find((c) => c.field === 'cluster.compute.ramPerNodeGb')).toMatchObject({ from: '384', to: '512' }); // prettier-ignore
    const labels = list.map((c) => c.label);
    expect(labels).toContain('Ticks in the plan');
    expect(labels).toHaveLength(5);
    expect(labels.join()).not.toMatch(/undefined|meta\.|config/);
    expect(whatChanged(base(), base(), EN)).toEqual([]);
  });

  it('has a name for every part of a project and of the design', () => {
    const w = EN.projects.whatChanged;
    const config = Object.keys(base().config);
    for (const area of [...config, 'order', 'racks', 'switchFaces'])
      expect(w.areas, area).toHaveProperty(area);
  });
});

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const ID = '11111111-1111-4111-8111-111111111111';

/** One service, and browsers of people with rights. */
function team() {
  const dir = mkdtempSync(join(tmpdir(), 'spx-together-'));
  dirs.push(dir);
  const projects = new Projects(dir);
  const customers = new Customers(dir);
  projects.save(ID, null, serializeProject(base()));
  const person = (name: string, rights: Rights) => {
    const given = { rights };
    const scope = () => new Scope({ role: 'member', rights: given.rights }, customers, projects);
    const api: ProjectApi = {
      list: async () => {
        const all = projects.list();
        const s = scope();
        return {
          ...{
            ...all,
            version: `${all.version}:${s.stamp}`,
            me: { name, role: 'member' },
            whole: false,
          },
          projects: all.projects.filter((p) => s.project(p.id)).map((p) => ({ ...p, right: s.project(p.id)!, customer: 'own' })), // prettier-ignore
          customers: [
            { id: 'own', name: '', ...(s.customer('own') && { right: s.customer('own')! }) },
          ],
        };
      },
      get: async (id) => projects.get(id),
      revision: async (id, n) => projects.revision(id, n),
      save: async (id, revision, text, tag) => projects.save(id, revision, text, { tag, by: name }),
      remove: async (id, n) => projects.remove(id, n),
      restore: async (id, b, n) => projects.restore(id, b, n),
      undelete: async (key) => projects.undelete(key),
    };
    const data: Record<string, string> = {};
    const storage = {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      removeItem: (k: string) => void delete data[k],
    };
    const store = createProjectStore(storage);
    const library = createProjectLibrary(store, storage);
    const open = (as: ProjectApi) =>
      createProjectSync({ library, storage, api: as, variantName: (n) => `${n} (copy)`, customerForNew: () => (given.rights.all === 'edit' ? 'own' : null) }); // prettier-ignore
    return { given, store, library, api, open, sync: open(api) };
  };
  return { projects, person };
}

describe('two browsers in one project', () => {
  it('end up with both changes, one project, and know who did what', async () => {
    const { person, projects } = team();
    const anna = person('Anna', { all: 'edit' });
    const ben = person('Ben', { all: 'edit' });
    for (const p of [anna, ben]) {
      await p.sync.pass();
      p.library.switchTo(ID);
    }
    anna.store.getState().updateCompute({ ramPerNodeGb: 512 });
    ben.store.getState().updateCompute({ coresPerSocket: 48 });
    await anna.sync.pass();
    await ben.sync.pass();
    await ben.sync.pass();
    await anna.sync.pass();
    for (const p of [anna, ben]) {
      expect(p.store.getState().config.cluster.compute).toMatchObject({ ramPerNodeGb: 512, coresPerSocket: 48 }); // prettier-ignore
      expect(p.library.list().map((x) => x.name)).toEqual(['3-server Ceph cluster']);
    }
    expect(projects.list().projects).toHaveLength(1);
    expect(ben.sync.view().notices).toMatchObject([{ kind: 'merged', by: 'Anna', clashes: [] }]);
    expect(anna.sync.view().notices).toMatchObject([{ kind: 'theirs', by: 'Ben' }]);
  });

  it('are told where both changed the same, without a second project', async () => {
    const { person } = team();
    const anna = person('Anna', { all: 'edit' });
    const ben = person('Ben', { all: 'edit' });
    for (const p of [anna, ben]) {
      await p.sync.pass();
      p.library.switchTo(ID);
    }
    anna.store.getState().updateCompute({ ramPerNodeGb: 96 });
    ben.store.getState().updateCompute({ ramPerNodeGb: 192 });
    await anna.sync.pass();
    await ben.sync.pass();
    expect(ben.store.getState().config.cluster.compute.ramPerNodeGb).toBe(96);
    expect(ben.sync.view().notices[0]!.clashes).toMatchObject([{ mine: 192, theirs: 96 }]);
    expect(ben.library.list()).toHaveLength(1);
  });

  it('shows nothing more of a project once the right to see it is gone', async () => {
    const { person } = team();
    const ben = person('Ben', { all: 'edit' });
    await ben.sync.pass();
    ben.library.switchTo(ID);
    ben.given.rights = {};
    await ben.sync.pass();
    expect(ben.library.list().some((p) => p.id === ID)).toBe(false);
    expect(ben.sync.view().notices.map((n) => n.kind)).toEqual(['closed']);
    // Nor can it be moved in again from there.
    expect(ben.sync.view().local).not.toContain(ID);
  });

  it('leaves no copy behind of what was deleted for good or taken away, not even a changed one', async () => {
    const { person, projects } = team();
    const anna = person('Anna', { all: 'edit' });
    const ben = person('Ben', { all: 'edit' });
    // As an administrator sees it: everything that is there.
    const admin = anna.open({ ...anna.api, list: async () => ({ ...(await anna.api.list()), whole: true }) }); // prettier-ignore
    await admin.pass();
    await ben.sync.pass();
    for (const p of [anna, ben]) p.library.switchTo(ID);
    ben.store.getState().updateCompute({ ramPerNodeGb: 96 });
    ben.given.rights = {};
    await ben.sync.pass();
    expect(ben.library.list().some((p) => p.id === ID)).toBe(false);
    expect(ben.sync.view().local).not.toContain(ID);

    anna.store.getState().updateCompute({ ramPerNodeGb: 192 });
    projects.remove(ID, 1);
    projects.purge(ID);
    await admin.pass();
    expect(anna.library.list().some((p) => p.id === ID)).toBe(false);
    expect(anna.library.list().some((p) => p.name.includes('(copy)'))).toBe(false);
    expect(admin.view().local).not.toContain(ID);
    expect(projects.ids()).not.toContain(ID);
  });

  it('forgets the copies of whoever was signed in before', async () => {
    const { person } = team();
    const anna = person('Anna', { all: 'edit' });
    await anna.sync.pass();
    expect(anna.library.list().some((p) => p.id === ID)).toBe(true);
    // Somebody else signs in with the same browser, and may see nothing.
    const next = anna.open(person('Keller', {}).api);
    await next.pass();
    expect(anna.library.list().some((p) => p.id === ID)).toBe(false);
  });
});

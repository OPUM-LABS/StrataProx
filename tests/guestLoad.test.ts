// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { importCluster } from '../src/engine/clusterImport.ts';
import { fakeCluster } from './clusterFixture.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { parseCollected } from '../src/engine/collector.ts';
import { describe, expect, it } from 'vitest';
import {
  guestDataTb,
  guestLoad,
  readGuests,
  serversRun,
  withGuestLoad,
} from '../src/engine/guestLoad.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import type { Guest } from '../src/model/guests.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const guest = (id: number, patch: Partial<Guest> = {}): Guest => ({
  ...newGuest('linux', []),
  id,
  name: `vm-${id}`,
  cores: 2,
  memoryGb: 8,
  diskGb: 100,
  ...patch,
});
const real = (id: number, patch: Partial<LiveGuest> = {}): LiveGuest => ({
  id,
  type: 'vm',
  name: `vm-${id}`,
  node: 'pve1',
  running: true,
  cores: 2,
  memoryGb: 8,
  diskGb: 100,
  tags: [],
  pool: '',
  ...patch,
});
const live = (...guests: LiveGuest[]) => ({ guests, complete: true });
const facts = (guests: LiveGuest[], patch: Partial<ServerFacts> = {}): ServerFacts => {
  const r = parseCollected(
    JSON.stringify({
      strataprox: 'collector',
      version: 1,
      collectedAt: '2026-12-01T10:00:00Z',
      system: { hostname: 'pve1', fqdn: 'pve1' },
      network: { nics: [{ name: 'eno1', speed: '1000', max: '1000', state: 'up', mac: '' }] },
      storage: {},
      proxmox: {},
      cluster: {
        status: [
          { type: 'cluster', name: 'c' },
          ...['pve1', 'pve2', 'pve3'].map((name) => ({ type: 'node', name })),
        ],
      },
    }),
  );
  if (!r.ok) throw new Error(r.error);
  return {
    ...r.value,
    pveVersion: '9.1',
    guests: { ...r.value.guests, list: guests },
    ...patch,
  };
};
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const design = (ram = 64, cores = 16) => {
  const c = createDefaultConfig(new Date(0));
  Object.assign(c.cluster.compute, { ramPerNodeGb: ram, coresPerSocket: cores });
  return c;
};
const finding = (c = design(), guests: Guest[], servers = {}) =>
  evaluate(c, {}, undefined, 'en', servers, guests).findings.find(
    (f) => f.ruleId === 'compute.guest-fit',
  );

describe('the load of the guests', () => {
  it('is the sum of the list while the servers are planned, without drafts', () => {
    const load = guestLoad([guest(100), guest(101), guest(102, { draft: true })], null);
    expect(load).toMatchObject({ count: 2, cores: 4, memoryGb: 16, planned: 2 });
  });

  it('is what runs plus what is planned; what is off is told apart', () => {
    const load = guestLoad(
      [guest(100), guest(101), guest(102)],
      live(real(100), real(101, { running: false }), real(900, { memoryGb: 4 })),
    );
    expect(load).toEqual({
      count: 3,
      cores: 6,
      memoryGb: 20,
      planned: 1,
      off: { count: 1, cores: 2, memoryGb: 8 },
    });
  });

  it('counts the larger size of a guest that is to be changed', () => {
    expect(guestLoad([guest(100, { memoryGb: 32 })], live(real(100))).memoryGb).toBe(32);
    expect(guestLoad([guest(100)], live(real(100, { memoryGb: 16 }))).memoryGb).toBe(16);
  });

  it('counts all of them when every guest is off', () => {
    const load = guestLoad([], live(real(100, { running: false })));
    expect(load).toMatchObject({ count: 1, off: { count: 0 } });
  });

  it('leaves out a guest taken over that is gone, but only when all servers were read', () => {
    const gone = guest(100, { adopted: true });
    expect(guestLoad([gone], live(real(101))).count).toBe(1);
    expect(guestLoad([gone], { ...live(real(101)), complete: false }).count).toBe(2);
  });

  it('adds up the disks on the main storage only', () => {
    const c = design();
    const other = { storage: 'nas', sizeGb: 500, path: '', backup: true };
    // 200 GiB as Proxmox VE counts them.
    expect(guestDataTb([guest(100, { disks: [other] }), guest(101)], c, null)).toBe(0.215);
  });
});

describe('the design follows the guests', () => {
  it('from the first guest on, and through every change', () => {
    const store = createProjectStore(memory());
    const s = store.getState();
    const compute = () => store.getState().config.cluster.compute;
    s.saveGuest(guest(100));
    expect(compute()).toMatchObject({ loadFrom: 'guests', plannedRamGb: 8, plannedVcpu: 2 });
    s.saveGuest(guest(101, { memoryGb: 24 }));
    expect(compute().plannedRamGb).toBe(32);
    s.storeServer(1, facts([real(100), real(101, { running: false })]));
    expect(compute().plannedRamGb).toBe(8);
    s.forgetServer(1);
    s.removeGuest(100);
    expect(compute().plannedRamGb).toBe(24);
  });

  it('leaves a number of the user’s own alone', () => {
    const store = createProjectStore(memory());
    const s = store.getState();
    s.updateCompute({ plannedRamGb: 500 });
    s.saveGuest(guest(100));
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(500);
    s.updateCompute({ loadFrom: 'guests' });
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(8);
  });

  it('keeps up when a change to the cluster is cancelled', () => {
    const store = createProjectStore(memory());
    const s = store.getState();
    s.saveGuest(guest(100));
    s.startChange('more');
    s.saveGuest(guest(101));
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(16);
    s.cancelChange();
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(8);
  });

  it('returns the same config when nothing changes', () => {
    // What their disks add up to is always counted.
    const c = withGuestLoad(design(), [guest(100)], {});
    expect(c.cluster.compute.counted!.allTb).toBeGreaterThan(0);
    expect(withGuestLoad(c, [guest(100)], {})).toBe(c);
    c.cluster.compute.loadFrom = 'guests';
    const next = withGuestLoad(c, [guest(100)], {});
    expect(withGuestLoad(next, [guest(100)], {})).toBe(next);
  });
});

describe('a guest that fits on no server', () => {
  it('is critical, for RAM and for vCPUs of a VM', () => {
    expect(finding(design(), [guest(100)])).toBeUndefined();
    const big = finding(design(), [guest(100, { memoryGb: 6000 })]);
    expect(big).toMatchObject({ severity: 'critical', items: [{ guest: 100 }] });
    expect(finding(design(), [guest(100, { cores: 40 })])?.severity).toBe('critical');
    expect(finding(design(), [guest(100, { cores: 32 })])).toBeUndefined();
    expect(finding(design(), [guest(200, { kind: 'container', cores: 40 })])).toBeUndefined();
  });

  it('says nothing about drafts, guests that run, or unknown hardware', () => {
    const big = { memoryGb: 6000 };
    expect(finding(design(), [guest(100, { ...big, draft: true })])).toBeUndefined();
    expect(finding(design(), [guest(100, big)], { 1: facts([real(100)]) })).toBeUndefined();
    expect(finding(design(0), [guest(100, big)])).toBeUndefined();
  });

  it('warns when HA has only one server that is large enough', () => {
    const c = design();
    c.cluster.compute.nodes = {
      '1': { coresPerSocket: 16, socketsPerNode: 1, ramPerNodeGb: 256 },
    };
    const vm = guest(100, { memoryGb: 128 });
    expect(finding(c, [vm])).toBeUndefined();
    expect(finding(c, [{ ...vm, ha: true }])?.severity).toBe('warning');
  });
});

describe('whether the servers run', () => {
  it('is told by an import or by a read, not by the design', () => {
    const c = design();
    expect(serversRun(c, {})).toBe(false);
    expect(serversRun(c, { 1: facts([]) })).toBe(true);
    expect(serversRun(c, { 1: facts([], { cluster: null }) })).toBe(false);
    expect(serversRun(c, { 1: facts([], { outdated: true }) })).toBe(false);
    c.meta.running = true;
    expect(serversRun(c, {})).toBe(true);
  });
});

describe('an imported cluster', () => {
  const imported = () => {
    const r = importCluster(fakeCluster(), createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const inCompute = (p: ProjectData) => p.config.cluster.compute;

  it('starts with the running guests and follows the list from then on', () => {
    const p = imported();
    const load = guestLoad(p.guests, readGuests(p.config, p.servers));
    expect(load.count).toBeGreaterThan(0);
    expect(load.planned).toBe(0);
    expect(inCompute(p)).toMatchObject({ loadFrom: 'guests', plannedVcpu: load.cores });
    const store = createProjectStore(memory());
    store.getState().loadProject(p);
    expect(inCompute(store.getState())).toEqual(inCompute(p));
    store.getState().saveGuest(guest(7000, { cores: 3 }));
    expect(inCompute(store.getState()).plannedVcpu).toBe(load.cores + 3);
  });

  it('is checked as a whole once guests are planned that do not fit', () => {
    const p = imported();
    const check = (guests: Guest[]) => {
      const config = withGuestLoad(p.config, guests, p.servers);
      const e = evaluate(config, {}, undefined, 'en', p.servers, guests);
      return e.findings.some((f) => f.ruleId === 'compute.ram-fit');
    };
    expect(check(p.guests)).toBe(false);
    const more = Array.from({ length: 200 }, (_, i) => guest(7000 + i, { memoryGb: 16 }));
    expect(check([...p.guests, ...more])).toBe(true);
  });
});

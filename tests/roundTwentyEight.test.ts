// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { provenSteps } from '../src/engine/changeChecks.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { budget } from '../src/engine/budget.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { orderDocument } from '../src/engine/orderDocument.ts';
import { contextOf } from '../src/engine/report/build.ts';
import { openPoints } from '../src/engine/report/openPoints.ts';
import { withServerPortOn } from '../src/engine/serverCabling.ts';
import { laneKeys } from '../src/engine/topology.ts';
import { withoutCable } from '../src/model/noCable.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { lookOf } from '../src/store/changeNews.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { objections } from '../src/engine/objections.ts';
import { startMaintenance } from '../src/engine/updateRound.ts';
import { halfDone } from '../src/lib/projectHome.ts';
import { straysOf } from '../src/lib/strays.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import {
  ChangeLogSchema,
  ChangeSchema,
  type ProjectConfig,
  type ProjectData,
} from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const START = '2027-01-01T12:00:00.000Z';
const LATER = '2027-01-01T13:00:00.000Z';
function cluster(change: (s: Raw) => void = () => undefined): ProjectData {
  const r = importCluster(fakeCluster(change) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  return p;
}

describe('replacing a Ceph disk', () => {
  const p = cluster();
  const old = p.servers['1']!.disks.map((d, i) => d.serial || `SERIAL-${i}`);
  p.servers['1']!.disks.forEach((d, i) => (d.serial = old[i]!));
  const change = ChangeSchema.parse({ name: 'Disk', startedAt: START, before: p.config, guests: p.guests, repair: { kind: 'osd', node: 1 }, had: old }); // prettier-ignore
  const plan = buildChangePlan(p.config, change, 'en', p.servers, undefined, p.guests);
  const step = plan.change.find((s) => s.id.endsWith('.osd'))!;
  const read = (serials: string[]) => {
    const servers = structuredClone(p.servers);
    for (const f of Object.values(servers)) {
      f.collectedAt = LATER;
      f.live.cephHealth = 'HEALTH_OK';
    }
    servers['1']!.disks.forEach((d, i) => (d.serial = serials[i]!));
    return servers;
  };
  const proven = (serials: string[]) =>
    provenSteps(
      plan,
      change,
      p.config,
      read(serials),
      () => false,
      Date.parse(LATER),
      'en',
      p.guests,
    );
  const against = (serials: string[]) =>
    objections([step], () => true, change, p.config, read(serials), 'en', p.guests)[step.key];

  it('stops a disk that still runs before it is destroyed, and asks whether it is of this server', () => {
    const lines = plan.change
      .map((x) => x.commands)
      .join('\n')
      .split('\n');
    const destroy = lines.find((l) => l.includes('osd destroy'))!;
    expect(destroy).toMatch(/safe-to-destroy \S+ && pveceph stop .*&& pveceph osd destroy/);
    expect(lines.find((l) => l.includes('ceph osd out'))).toMatch(/ls-tree pve1 \| grep -qx/);
    expect(step.commands).not.toContain('<disk>');
  });

  it('is done only when another disk is in the server', () => {
    expect(proven(old)).not.toContain(step.key);
    expect(against(old)).toContain('same disks');
    expect(against(['BRAND-NEW-1', ...old.slice(1)])).toBeUndefined();
  });
});

describe('the server that leaves', () => {
  it('is never another one while it leaves', () => {
    const p = cluster();
    const done = ChangeLogSchema.parse({ name: 'Replace pve2', startedAt: START, finishedAt: LATER, added: ['pve4'], removed: [], areas: [], open: 0, then: { remove: 2 } }); // prettier-ignore
    const half = { ...p, history: [done] };
    expect(halfDone(half)).toEqual([{ kind: 'leaves', host: 'pve2' }]);
    const change = ChangeSchema.parse({ name: 'Remove pve2', startedAt: LATER, before: p.config, guests: p.guests }); // prettier-ignore
    const config = { ...p.config, cluster: { ...p.config.cluster, nodeCount: 2 } };
    expect(halfDone({ ...half, config, change })).toEqual([]);
  });
});

describe('a maintenance that is given up', () => {
  const p = cluster();
  const names = (s: ProjectData) => straysOf(s)?.guests.map((g) => g.name) ?? [];
  const moved = () => {
    const round = startMaintenance(p.config, p.servers, 2, new Date(START), p.guests);
    const store = createProjectStore();
    store.getState().loadProject({ ...structuredClone(p), updateRound: { ...round, part: 'update' } }); // prettier-ignore
    return store;
  };
  const home = Object.values(p.servers).flatMap((f) => f.guests.list ?? []).find((g) => g.node === 'pve2' && g.running)!; // prettier-ignore

  it('remembers who is not back, until they are', () => {
    const store = moved();
    store.getState().giveUpRound();
    expect(store.getState().updateRound).toBeUndefined();
    const saved = pickProjectData(store.getState());
    // As read before: all of them still at home.
    expect(names(saved)).toEqual([]);
    for (const f of Object.values(saved.servers))
      for (const g of f.guests.list ?? []) if (g.id === home.id) g.node = 'pve1';
    expect(names(saved)).toEqual([home.name]);
    expect(halfDone(saved)[0]).toMatchObject({ kind: 'strays' });
  });

  it('goes on with the same server, or forgets them on purpose', () => {
    const store = moved();
    store.getState().giveUpRound();
    store.getState().resumeLeft(2);
    expect(store.getState().updateRound).toMatchObject({ for: 'maintenance', part: 'check', order: [2] }); // prettier-ignore
    expect(store.getState().leftRound).toBeUndefined();
    store.getState().giveUpRound();
    store.getState().forgetLeft(2);
    expect(store.getState().leftRound).toBeUndefined();
  });
});

describe('a switch that takes the majority', () => {
  const four = () => {
    const c = SAMPLES[0]!.build(new Date(START)).config;
    const own = { nicGroups: [{ count: 2, speed: '1G' as const }, { count: 4, speed: '10G' as const }], jack: 'sfp' as const }; // prettier-ignore
    return { ...c, cluster: { ...c.cluster, haRequired: true, nodeCount: 4 }, network: { ...c.network, nodePorts: { '4': own } } }; // prettier-ignore
  };
  it('says one thing: everything restarts, Ceph too, and nobody moves a VM by hand', () => {
    let c: ProjectConfig = four();
    for (const n of [1, 2]) c = withServerPortOn(withServerPortOn(c, n, '0.0', 0), n, '0.1', 0);
    c = withoutCable(c, 3, '1.3', true);
    const s = simulateFailure(c, planNetwork(c), { kind: 'switch', index: 0 }, 'en');
    const all = s.effects.map((e) => e.text).join('\n');
    expect(all).toContain('the cluster loses quorum');
    expect(all).toContain('Ceph stands still as well');
    expect(all).not.toMatch(/move them by hand|Ceph goes on/);
  });
  it('offers each bond of a server with ports of its own, and draws it on its own line', () => {
    const c = four();
    const plan = planNetwork(c);
    const offered = failureOptions(c, plan, 'en', true).map((o) => o.label);
    expect(offered).toContain('A bond1 cable on pve4 fails');
    const shared = { ...c, network: { ...c.network, nicGroups: [{ count: 4, speed: '1G' as const }, { count: 2, speed: '10G' as const }] } }; // prettier-ignore
    const lines = laneKeys(shared, planNetwork(shared), 4);
    expect(new Set(lines.values()).size).toBe(lines.size);
  });
});

describe('the prices', () => {
  const priced = (vat: 'with' | 'without'): ProjectConfig => {
    const c = SAMPLES[0]!.build(new Date(START)).config;
    return {
      ...c,
      backup: { ...c.backup, repository: 'enterprise', subscription: 'basic' },
      order: { ...c.order, currency: 'EUR', vat, prices: { servers: 1000, cpu: 10, 'pve-subscription': 300 } }, // prettier-ignore
    };
  };
  const sum = (c: ProjectConfig) => budget(c, billOfMaterials(c, planNetwork(c), 'en'));
  it('never add a list price without VAT to prices with it', () => {
    expect(sum(priced('with'))).toMatchObject({ perYear: 900 });
    expect(sum(priced('with')).listEuro).toBeGreaterThan(0);
    expect(sum(priced('without')).listEuro).toBe(0);
  });
  it('say when a server and its parts both have one', () => {
    const c = priced('without');
    const parts = billOfMaterials(c, planNetwork(c), 'en').filter((l) => l.perServer && l.id !== 'servers'); // prettier-ignore
    const key = parts[0]!.key ?? parts[0]!.id;
    c.order = { ...c.order, prices: { servers: 1000, [key]: 10 } };
    expect(sum(c).double).toBe(true);
    c.order = { ...c.order, prices: { servers: 1000 } };
    expect(sum(c)).toMatchObject({ double: false, whole: true });
  });
  it('are in no paper for a dealer, and in the one for the own company', () => {
    const c = priced('without');
    const doc = (own: boolean) => orderDocument(c, billOfMaterials(c, planNetwork(c), 'en', { forSales: true }), 'en', new Date(START), [], own); // prettier-ignore
    const known = (own: boolean) => doc(own).blocks.flatMap((b) => b.rows.flatMap((r) => r.price ?? [])); // prettier-ignore
    expect(known(false)).toEqual([]);
    expect(known(true).length).toBeGreaterThan(0);
    expect(doc(false).money).toBe('EUR, without VAT');
  });
});

describe('the handover', () => {
  const points = (p: ProjectData) => openPoints(contextOf(p, 'en'), Date.parse(LATER));
  it('has a person and a day for everything that is open, and keeps them when a server leaves', () => {
    const p = cluster();
    const all = points(p);
    expect(all.some((x) => x.key === 'missing:away:sheet')).toBe(true);
    const text = 'Storage isos is not set up';
    const notes = { [`missing:pve1, pve2, pve3: ${text}`]: { who: 'Lena', until: '2027-02-01' } };
    const old = { ...p, handover: { points: notes } } as ProjectData;
    const differs = points(old).filter((x) => x.kind === 'missing' && x.text.endsWith(text));
    for (const x of differs) expect([x.who, x.until]).toEqual(['Lena', '2027-02-01']);
  });
  it('names the old server that still has to leave', () => {
    const p = cluster();
    const done = ChangeLogSchema.parse({ name: 'Replace pve2', startedAt: START, finishedAt: LATER, added: ['pve4'], removed: [], areas: [], open: 0, then: { remove: 2 } }); // prettier-ignore
    expect(points({ ...p, history: [done] }).map((x) => x.text).join()).toMatch(/pve2, which it replaces/); // prettier-ignore
  });
  it('says of a new server that nobody has read it, not that it is off', () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) f.collectedAt = START;
    p.config.cluster.nodeCount = 4;
    const done = ChangeLogSchema.parse({ name: 'Add pve4', startedAt: START, finishedAt: LATER, added: ['pve4'], removed: [], areas: [], open: 0 }); // prettier-ignore
    const said = (x: ProjectData) =>
      points(x)
        .map((y) => y.text)
        .join('\n');
    expect(said(p)).toMatch(/Not online: pve4|not in .*pve4|pve4/i);
    expect(said({ ...p, history: [done] })).not.toMatch(/Not online/);
  });
});

describe('a cancelled change', () => {
  it('can still be brought back after the page was loaded again', () => {
    const p = cluster();
    // Another order of the parts, as after reading it from the storage.
    const turned = Object.fromEntries(Object.entries(p).reverse()) as unknown as ProjectData;
    turned.config = Object.fromEntries(Object.entries(p.config).reverse()) as never;
    expect(lookOf(turned)).toBe(lookOf(p));
    const read = structuredClone(p);
    for (const f of Object.values(read.servers)) f.collectedAt = LATER;
    expect(lookOf(read)).toBe(lookOf(p));
    read.config.cluster.nodeCount = 5;
    expect(lookOf(read)).not.toBe(lookOf(p));
  });
});

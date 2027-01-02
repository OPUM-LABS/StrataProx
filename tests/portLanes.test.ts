// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { laneState, linkGbps, portLanes, pullEffects } from '../src/engine/portLanes.ts';
import { moveNetwork, pairMode } from '../src/engine/portPlan.ts';
import { portViews } from '../src/engine/perServer.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = new Date('2026-12-29T12:00:00Z');
const sample = (id = 'ceph-3-node'): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const lanesOf = (c: ProjectConfig) => portLanes(c, planNetwork(c));
const refs = (l: { card: { ports: { ref: string }[] } }) => l.card.ports.map((p) => p.ref);

describe('the ports of a server and the networks under them', () => {
  it('have every port once, and every network once, in every sample', () => {
    for (const { id, build } of SAMPLES) {
      const c = build(NOW).config;
      const plan = planNetwork(c);
      for (const v of portViews(c, plan)) {
        const { ports, lanes } = portLanes(v.config, v.plan);
        expect(ports.map((p) => p.nic.ref).sort(), id).toEqual(
          v.plan.nics.map((n) => n.ref).sort(),
        );
        const roles = lanes.flatMap((l) => [...(l.role ? [l.role] : []), ...l.also.map((a) => a.role)]); // prettier-ignore
        expect(new Set(roles).size, id).toBe(roles.length);
        // Whatever has an address on the servers is somewhere in the picture.
        for (const a of v.plan.assignments) if (a.role !== 'vm') expect(roles, `${id} ${a.role}`).toContain(a.role); // prettier-ignore
        // A lane lies under ports beside each other.
        for (const l of lanes) {
          const at = refs(l).map((r) => ports.findIndex((p) => p.nic.ref === r));
          expect(at, id).toEqual(at.map((_, i) => at[0]! + i));
        }
      }
    }
  });

  it('show both networks of Ceph as one, until one of them moves away', () => {
    const c = sample();
    const ceph = () => lanesOf(c).lanes.filter((l) => l.role?.startsWith('ceph'));
    if (!ceph()[0]!.ceph) c.network.addressing.vlans.cephCluster = { ...c.network.addressing.vlans.cephPublic }; // prettier-ignore
    const [one, ...more] = ceph();
    expect([one!.role, one!.ceph, more.length]).toEqual(['cephPublic', true, 0]);
    const inner = one!.also.find((a) => a.role === 'cephCluster')!;
    if (!inner.movable) return;
    const to = lanesOf(c).cards.find((x) => x !== one!.card && x.link)!;
    const layout = moveNetwork(c, 'cephCluster', to.ref);
    c.network.portLayout = layout!;
    expect(ceph().map((l) => l.ceph)).toEqual([false, false]);
  });

  it('have one lane for networks that are in one another, however many', () => {
    const c = sample();
    // Everything of the storage without a network of its own.
    c.network.addressing.uses = { cephPublic: 'storage', cephCluster: 'cephPublic', migration: 'storage' }; // prettier-ignore
    for (const id of ['cephPublic', 'cephCluster', 'migration', 'storage'] as const) c.network.addressing.vlans[id] = { ...c.network.addressing.vlans.storage }; // prettier-ignore
    const roles = lanesOf(c).lanes.map((l) => l.role);
    expect(roles.filter((r) => ['storage', 'cephPublic', 'cephCluster', 'migration'].includes(r ?? ''))).toHaveLength(1); // prettier-ignore
  });

  it('have no lane without a network, in a cluster that was read', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error('not imported');
    const { lanes } = lanesOf(r.project.config);
    expect(lanes.filter((l) => l.role && l.vlan === undefined && !l.bridge)).toEqual([]);
    const storage = lanes.find((l) => l.role === 'storage')!;
    expect(storage.also.map((a) => a.role).sort()).toEqual(['cephCluster', 'cephPublic', 'migration']); // prettier-ignore
  });

  it('say what a pulled cable means', () => {
    const c = sample();
    const all = lanesOf(c);
    const lane = (role: string) => all.lanes.find((l) => l.role === role || l.also.some((a) => a.role === role))!; // prettier-ignore
    const pull = (...list: string[]) => new Set(list);
    expect(pullEffects(all, pull())).toEqual([]);
    // One of two: less, but on.
    const bond = lane('vm');
    expect(refs(bond).length).toBe(2);
    const first = pull(refs(bond)[0]!);
    expect(laneState(bond, first)).toBe('less');
    expect(linkGbps(bond.card, first)).toBe(linkGbps(bond.card) / 2);
    expect(pullEffects(all, first)).toEqual([]);
    // Both: the VMs have no network, and no storage where Ceph is there too.
    const both = pull(...refs(bond));
    expect(laneState(bond, both)).toBe('down');
    expect(pullEffects(all, both)).toContain('vmsOffline');
    // One heartbeat, then all of them.
    const rings = ['corosync0', 'corosync1'].map(lane);
    if (refs(rings[0]!).join() !== refs(rings[1]!).join() && refs(rings[0]!).length === 1) {
      expect(pullEffects(all, pull(...refs(rings[0]!)))).toContain('oneHeartbeat');
      expect(pullEffects(all, pull(...rings.flatMap(refs)))[0]).toBe('outOfCluster');
    }
  });

  it('count a spare port as nothing', () => {
    const c = sample();
    const bond = lanesOf(c).cards.find((x) => x.ports.length === 2 && x.link)!;
    const both = linkGbps(bond);
    const layout = pairMode(c, bond.ref, 'active-backup');
    if (layout) c.network.portLayout = layout;
    const spare = lanesOf(c).cards.find((x) => x.ref === bond.ref)!;
    expect(spare.link!.bondMode).toBe('active-backup');
    expect(linkGbps(spare)).toBe(Math.min(...bond.ports.map((p) => p.gbps)));
    expect(both).toBeGreaterThanOrEqual(linkGbps(spare));
    // The other one takes over with the same speed.
    expect(linkGbps(spare, new Set([spare.ports[0]!.ref]))).toBe(linkGbps(spare));
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { failureOptions, simulateFailure, type FailureScenario } from '../src/engine/failures.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { switchCabling, uplinksOf } from '../src/engine/switchFailure.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { serversAt } from '../src/model/derive.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, splitRooms, type DeepPartial } from './helpers.ts';

const NOW = new Date('2026-01-01T00:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const lose = (c: ProjectConfig, s: FailureScenario) => simulateFailure(c, planNetwork(c), s).lost;

/** A cluster on two sites with an FC SAN: a metro pair unless patched. */
const twoSites = (patch: DeepPartial<ProjectConfig> = {}) =>
  cleanConfig({
    ...patch,
    cluster: {
      deployment: 'cluster',
      nodeCount: 5,
      haRequired: true,
    },
    rooms: { ...splitRooms(2, 3), ...patch.rooms },
    storage: {
      primary: 'shared-block',
      sharedBlockProtocol: 'fc',
      multipathPaths: 2,
      ...patch.storage,
      sanMirror: {
        mode: 'metro',
        vendor: 'huawei-hypermetro',
        witness: true,
        ...patch.storage?.sanMirror,
      },
    },
  });

describe('everything a failure takes down (v1.13 item 2)', () => {
  it('stays consistent for every failure offered in every sample', () => {
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      const plan = planNetwork(c);
      for (const o of failureOptions(c, plan)) {
        const lost = simulateFailure(c, plan, o.scenario).lost;
        // A server is down or cut off, never both.
        for (const x of lost.cutOff) expect(lost.servers).not.toContain(x.node);
        const sc = o.scenario;
        if (sc.kind === 'switch') {
          // Only the ports cabled to that switch.
          const cabling = switchCabling(c, plan);
          const onIt = uplinksOf(plan).flatMap((l) =>
            l.members.filter((_, i) => cabling[l.name]?.[i] === sc.index).map((m) => m.slot),
          );
          for (const slots of Object.values(lost.ports))
            for (const slot of slots) expect(onIt).toContain(slot);
        }
      }
    }
  });

  it('takes a server down with its ports, OSDs and mesh cables', () => {
    const ceph = sample('ceph-3-node');
    const lost = lose(ceph, { kind: 'server', node: 1 });
    expect(lost.servers).toEqual([1]);
    expect(lost.osds).toEqual([{ node: 1, all: true }]);
    expect(lost.cutOff).toEqual([]);
    expect(lost.storage).toEqual([]);
    const used = uplinksOf(planForNode(ceph, 1, planNetwork(ceph))).flatMap((l) =>
      l.members.map((m) => m.slot),
    );
    expect(lost.ports[1]).toEqual(expect.arrayContaining(used));

    const mesh = sample('mesh-3-node');
    expect(lose(mesh, { kind: 'server', node: 1 }).meshCables).toHaveLength(2);
    const cable = lose(mesh, { kind: 'mesh-cable', cable: 0 });
    const c0 = planNetwork(mesh).mesh!.cabling[0]!;
    expect(cable.meshCables).toEqual([0]);
    expect(Object.keys(cable.ports).map(Number).sort()).toEqual([c0.a.node, c0.b.node].sort());
  });

  it('cuts the others off when quorum goes, not while a QDevice holds it', () => {
    const qdev = sample('homelab-2-node');
    expect(lose(qdev, { kind: 'server', node: 1 }).cutOff).toEqual([]);
    const bare = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 2, qdevice: 'none' } });
    expect(lose(bare, { kind: 'server', node: 1 }).cutOff).toEqual([{ node: 2, why: 'quorum' }]);
  });

  it('cuts every server off when the only switch fails', () => {
    const c = cleanConfig({ network: { switch: { redundantSwitches: false } } });
    const lost = lose(c, { kind: 'switch', index: 0 });
    expect(lost.cutOff.map((x) => x.why)).toEqual(['network', 'network', 'network']);
    expect(lost.storage).toEqual(['ceph']);
    expect(lost.storagePaths).toEqual([1, 2, 3]);
  });

  it('marks one cable of a bond, one OSD, or a server with a single boot disk', () => {
    const c = sample('ceph-3-node');
    const plan = planNetwork(c);
    const bond = uplinksOf(plan).find((l) => l.kind === 'bond')!;
    expect(lose(c, { kind: 'bond-cable', node: 1, link: bond.name }).ports).toEqual({
      1: [bond.members.at(-1)!.slot],
    });
    expect(lose(c, { kind: 'disk', node: 2 }).osds).toEqual([{ node: 2, all: false }]);
    const boot = cleanConfig({ storage: { primary: 'shared-file', bootDisk: 'single' } });
    expect(lose(boot, { kind: 'disk', node: 2 }).servers).toEqual([2]);
    const mirror = cleanConfig({ storage: { primary: 'shared-file', bootDisk: 'zfs-mirror' } });
    expect(lose(mirror, { kind: 'disk', node: 2 }).servers).toEqual([]);
  });

  it('loses a site’s array of a metro pair, and both without a witness', () => {
    const metro = twoSites();
    const a = lose(metro, { kind: 'site', site: 0 });
    expect(a.servers).toEqual(serversAt(metro, 0));
    expect(a.storage).toEqual(['san-a']);
    expect(a.storagePaths).toEqual([]);
    expect(a.hba).toEqual(serversAt(metro, 0));
    const blind = twoSites({ storage: { sanMirror: { witness: false } } });
    const b = lose(blind, { kind: 'site', site: 1 });
    expect(b.storage).toEqual(['san-a', 'san-b']);
    expect(b.storagePaths).toEqual(serversAt(blind, 0));
    expect(b.hba).toEqual([1, 2, 3, 4, 5]);
  });

  it('loses a single SAN with site A, and the paths of site B to it', () => {
    const single = twoSites({ storage: { sanMirror: { mode: 'single' } } });
    const lost = lose(single, { kind: 'site', site: 0 });
    expect(lost.storage).toEqual(['shared']);
    expect(lost.storagePaths).toEqual(serversAt(single, 1));
    expect(lose(single, { kind: 'site', site: 1 }).storage).toEqual([]);
  });

  it('draws it in the topology and the port strip', () => {
    const metro = twoSites();
    const plan = planNetwork(metro);
    const scenario = { kind: 'site', site: 0 } as const;
    const topo = buildTopology(metro, plan, 'en', { width: 900, failure: scenario });
    const box = (id: string) => topo.boxes.find((b) => b.id === id)!;
    expect(box('san-a').failed).toBe(true);
    expect(box('san-b').failed).toBeFalsy();
    expect(topo.nodes.find((n) => n.id === 'node1')!.failed).toBe(true);
    expect(topo.nodes.find((n) => n.id === 'node3')!.failed).toBeFalsy();
    expect(topo.edges.find((e) => e.id === 'node1-san')!.failed).toBe(true);
    expect(topo.edges.find((e) => e.id === 'node3-san')!.failed).toBeFalsy();

    const rows = portStrip(metro, plan, simulateFailure(metro, plan, scenario).lost);
    const row = (n: number) => rows.find((r) => r.node === n)!;
    expect(row(1).lost).toBe(true);
    expect(
      row(1)
        .ports.filter((p) => p.link !== null)
        .every((p) => p.lost),
    ).toBe(true);
    expect(row(3).lost).toBeFalsy();
    // Switch A stands in room A and goes with it: server 3 keeps only its ports on Switch B.
    const used3 = row(3).ports.filter((p) => p.link !== null);
    expect(used3.some((p) => p.lost)).toBe(true);
    expect(used3.every((p) => p.lost)).toBe(false);

    // Without a simulated failure nothing is marked.
    expect(portStrip(metro, plan).some((r) => r.lost || r.ports.some((p) => p.lost))).toBe(false);
  });

  it('marks the servers cut off without quorum in the topology', () => {
    const bare = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 2, qdevice: 'none' } });
    const topo = buildTopology(bare, planNetwork(bare), 'en', {
      failure: { kind: 'server', node: 1 },
    });
    const n2 = topo.nodes.find((n) => n.id === 'node2')!;
    expect(n2.failed).toBe(true);
    expect(n2.sub).toBe('no quorum');
  });
});

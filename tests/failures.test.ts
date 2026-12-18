import { describe, expect, it } from 'vitest';
import { failureOptions, simulateFailure, type FailureScenario } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const sim = (c: ProjectConfig, s: FailureScenario) => simulateFailure(c, planNetwork(c), s);
const texts = (c: ProjectConfig, s: FailureScenario) => sim(c, s).effects.map((e) => e.text);

describe('failure simulations', () => {
  it('offers every scenario the plan has, and each gives a report', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const plan = planNetwork(c);
      const kinds = failureOptions(c, plan).map((o) => o.scenario.kind);
      expect(kinds, s.id).toContain('server');
      expect(kinds).toContain('disk');
      expect(kinds.includes('mesh-cable')).toBe(plan.mesh !== undefined);
      for (const o of failureOptions(c, plan)) {
        const r = simulateFailure(c, plan, o.scenario);
        expect(r.effects.length, `${s.id} ${o.label}`).toBeGreaterThan(0);
        if (o.scenario.kind !== 'switch') expect(r.verdict).not.toBe('ok');
      }
    }
  });

  describe('a server fails', () => {
    it('keeps quorum with three servers, and stops everything when it is the only one', () => {
      const ceph = sim(sample('ceph-3-node'), { kind: 'server', node: 1 });
      expect(ceph.verdict).toBe('degraded');
      expect(ceph.effects.map((e) => e.text)).toContain(
        '2 of 3 votes remain (quorum needs 2): the cluster stays quorate.',
      );
      expect(sim(sample('standalone'), { kind: 'server', node: 1 }).verdict).toBe('outage');
    });

    it('loses quorum with two servers and no QDevice', () => {
      const c = sample('homelab-2-node');
      c.cluster.qdevice = 'none';
      const r = sim(c, { kind: 'server', node: 1 });
      expect(r.verdict).toBe('outage');
      expect(r.effects[0]!.text).toMatch(/^Only 1 vote remain, quorum needs 2/);
    });

    it('checks the HA headroom from the compute sizing', () => {
      const c = sample('ceph-3-node');
      expect(texts(c, { kind: 'server', node: 1 })).toContain(
        "HA restarts pve1's guests on the others; their RAM is then 72 % used.",
      );
      c.cluster.compute.plannedRamGb = 900;
      const r = sim(c, { kind: 'server', node: 1 });
      expect(r.verdict).toBe('outage');
      expect(r.effects[0]!.text).toMatch(/do not fit on the others/);
      c.cluster.haRequired = false;
      expect(texts(c, { kind: 'server', node: 1 })).toContain(
        "HA is off: pve1's guests stay down until it is back.",
      );
    });

    it('lets Ceph serve degraded with 3 servers, and recover with 4', () => {
      const c = sample('ceph-3-node');
      expect(texts(c, { kind: 'server', node: 1 })).toContain(
        'Ceph keeps serving with 2 of 3 copies, but cannot re-create the missing one until pve1 is back.',
      );
      c.cluster.nodeCount = 4;
      // 4 × 4 × 3.84 TB with 3 copies: 15.36 TB per host, 3 hosts left hold 15.36 TB.
      expect(texts(c, { kind: 'server', node: 1 })).toContain(
        "Ceph re-creates pve1's copies on the others, which then are 52 % full (warning at 85 %, writes stop at 95 %).",
      );
      c.storage.ceph.plannedDataTb = 14.6;
      expect(sim(c, { kind: 'server', node: 1 }).verdict).toBe('outage');
    });
  });

  describe('a disk fails', () => {
    it('moves the copies to the same server when there are as many servers as copies', () => {
      // 8 TB of data on the 3 remaining 3.84 TB disks of pve1.
      expect(texts(sample('ceph-3-node'), { kind: 'disk', node: 1 })).toContain(
        "With as many servers as copies, the copies move to pve1's other disks, which then are 69 % full (warning at 85 %, writes stop at 95 %).",
      );
      const c = sample('ceph-3-node');
      c.storage.ceph.osdsPerNode = 1;
      expect(texts(c, { kind: 'disk', node: 1 })).toContain(
        'pve1 has no other OSD: its data runs on 2 of 3 copies until the disk is replaced.',
      );
    });

    it('treats the boot disk by its layout when there is no Ceph', () => {
      const c = sample('san-4-node');
      expect(sim(c, { kind: 'disk', node: 1 }).verdict).toBe('degraded');
      c.storage.bootDisk = 'single';
      const r = sim(c, { kind: 'disk', node: 1 });
      expect(r.effects.map((e) => e.text)).toContain(
        'pve1 has a single boot disk: the server goes down with it.',
      );
      c.cluster.nodeCount = 1;
      c.cluster.deployment = 'standalone';
      expect(sim(c, { kind: 'disk', node: 1 }).verdict).toBe('outage');
    });
  });

  describe('a cable fails', () => {
    it('leaves a bond on its other port, by bond mode', () => {
      const c = sample('ceph-3-node');
      expect(texts(c, { kind: 'bond-cable', node: 1, link: 'bond1' })).toEqual([
        "pve1's bond1 runs on 1 of 2 ports: less bandwidth, no further redundancy.",
        'LACP drops the port from the bond; traffic moves to the other port within seconds.',
      ]);
    });

    it('reroutes a routed mesh, and cuts a static one', () => {
      const c = sample('mesh-3-node');
      expect(sim(c, { kind: 'mesh-cable', cable: 0 }).verdict).toBe('degraded');
      c.storage.meshMode = 'routed-simple';
      const r = sim(c, { kind: 'mesh-cable', cable: 0 });
      expect(r.verdict).toBe('outage');
      expect(r.effects[0]!.text).toMatch(/^pve1 and pve2 lose each other on the mesh/);
    });
  });

  describe('in the diagram', () => {
    it('marks the failed server, its cables and its OSDs', () => {
      const c = sample('mesh-3-node');
      const t = buildTopology(c, undefined, 'en', { failure: { kind: 'server', node: 2 } });
      const node = t.nodes.find((n) => n.id === 'node2')!;
      expect(node.failed).toBe(true);
      expect(node.ports.every((p) => p.failed)).toBe(true);
      expect(t.edges.filter((e) => e.id.startsWith('node2-')).every((e) => e.failed)).toBe(true);
      expect(t.nodes.find((n) => n.id === 'node1')!.failed).toBeUndefined();
      // Cables 0 (1–2) and 2 (2–3) touch pve2; cable 1 (1–3) does not.
      const mesh = (i: number) => t.edges.find((e) => e.id === `mesh-${i}`)?.failed ?? false;
      expect([mesh(0), mesh(1), mesh(2)]).toEqual([true, false, true]);
      const cells = t.boxes.find((b) => b.id === 'ceph')!.cells!;
      expect(cells.map((x) => x.failed ?? false)).toEqual([false, true, false]);
    });

    it('marks one disk, one bond port and one mesh cable', () => {
      const c = sample('mesh-3-node');
      const disk = buildTopology(c, undefined, 'en', { failure: { kind: 'disk', node: 1 } });
      expect(disk.boxes.find((b) => b.id === 'ceph')!.cells![0]!.failed).toBe(true);
      expect(disk.nodes[0]!.failed).toBeUndefined();

      const bond = buildTopology(c, undefined, 'en', {
        failure: { kind: 'bond-cable', node: 1, link: 'bond0' },
      });
      expect(bond.nodes[0]!.ports.filter((p) => p.failed).map((p) => p.link)).toEqual(['bond0']);
      expect(bond.lanes.find((l) => l.link === 'bond0')!.detail).toBe('pve1: 1 of 2 ports left');

      const cable = buildTopology(c, undefined, 'en', {
        failure: { kind: 'mesh-cable', cable: 1 },
      });
      expect(cable.edges.filter((e) => e.failed).map((e) => e.id)).toEqual(['mesh-1']);
    });

    it('ignores a scenario the plan does not offer', () => {
      const t = buildTopology(sample('ceph-3-node'), undefined, 'en', {
        failure: { kind: 'mesh-cable', cable: 0 },
      });
      expect(t.failure).toBeUndefined();
    });
  });
});

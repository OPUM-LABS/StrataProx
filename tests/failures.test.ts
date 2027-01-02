// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { managementOnBoth } from '../src/engine/portPlan.ts';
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
      expect(ceph.verdict).toBe('restart');
      expect(ceph.effects.map((e) => e.text)).toContain(
        '2 of 3 votes remain (quorum needs 2): the cluster keeps its majority.',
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
        "HA restarts pve1's guests under HA on the others; their RAM is then 72 % used.",
      );
      c.cluster.compute.plannedRamGb = 900;
      const r = sim(c, { kind: 'server', node: 1 });
      expect(r.verdict).toBe('outage');
      expect(r.effects[0]!.text).toMatch(/do not fit on the others/);
      c.cluster.haRequired = false;
      expect(texts(c, { kind: 'server', node: 1 })).toContain(
        "HA is off: pve1's guests stay down until somebody starts them on another server, or it is back.",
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
    it('cuts off a NAS on one switch, and keeps one on both serving', () => {
      const c = sample('ceph-3-node');
      c.network.switch.redundantSwitches = true;
      c.storage.primary = 'shared-file';
      c.storage.sharedDualUplink = false;
      const a = sim(c, { kind: 'switch', index: 0 });
      expect(a.verdict).toBe('outage');
      expect(a.effects.map((e) => e.text)).toContain(
        'nas-vm (connected to Switch A) is unreachable: VM disks there stall.',
      );
      expect(a.lost.storage).toContain('shared');
      const box = buildTopology(c, undefined, 'en', {
        failure: { kind: 'switch', index: 0 },
      }).boxes.find((b) => b.id === 'shared-storage')!;
      expect([box.failed, box.sub]).toEqual([true, 'out of reach']);
      // Switch B leaves it alone.
      expect(sim(c, { kind: 'switch', index: 1 }).lost.storage).not.toContain('shared');

      c.storage.sharedDualUplink = true;
      for (const index of [0, 1]) {
        const r = sim(c, { kind: 'switch', index });
        expect(r.lost.storage).not.toContain('shared');
        expect(r.effects.map((e) => e.text)).toContain(
          `nas-vm keeps serving over its ports on Switch ${index === 0 ? 'B' : 'A'}.`,
        );
      }
    });

    it('keeps a QDevice with a NIC on each switch voting', () => {
      const c = sample('homelab-2-node');
      c.network.switch.redundantSwitches = true;
      // The management of the servers hangs on Switch B alone: without it none of them reaches it.
      expect(texts(c, { kind: 'switch', index: 1 })).toContain(
        'No server reaches the QDevice any more: its vote is missing until the switch is back.',
      );
      Object.assign(c, managementOnBoth(c));
      for (const index of [0, 1]) {
        const topo = buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index } });
        expect(topo.boxes.find((x) => x.id === 'qdevice')!.failed).toBeUndefined();
        const link = (id: string) => topo.edges.find((e) => e.id === id)!.failed ?? false;
        expect([link('qdevice-link'), link('qdevice-link-b')]).toEqual([index === 0, index === 1]);
        expect(texts(c, { kind: 'switch', index })).toContain(
          `The QDevice keeps its vote over its NIC on Switch ${index === 0 ? 'B' : 'A'}.`,
        );
      }
      // On one NIC, Switch A takes the QDevice with it.
      c.cluster.qdeviceDualUplink = false;
      const one = buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index: 0 } });
      expect(one.edges.some((e) => e.id === 'qdevice-link-b')).toBe(false);
      const qdevice = one.boxes.find((x) => x.id === 'qdevice')!;
      expect([qdevice.failed, qdevice.sub]).toEqual([true, 'out of reach']);
    });

    it('keeps a backup server with a NIC on each switch reachable', () => {
      const c = sample('ceph-3-node');
      c.network.switch.redundantSwitches = true;
      Object.assign(c.backup, {
        solution: 'pbs',
        pbsPlacement: 'dedicated',
        offsiteCopy: true,
        dualUplink: true,
      });
      for (const index of [0, 1]) {
        const topo = buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index } });
        const pbs = topo.boxes.find((x) => x.id === 'pbs')!;
        expect(pbs.failed).toBeUndefined();
        expect(topo.boxes.find((x) => x.id === 'offsite')!.failed).toBeUndefined();
        // The link to the failed switch is down, the other one is not.
        const link = (id: string) => topo.edges.find((e) => e.id === id)!.failed ?? false;
        expect([link('pbs-link-a'), link('pbs-link')]).toEqual([index === 0, index === 1]);
        const said = texts(c, { kind: 'switch', index });
        const keeps = `The backup server keeps running over its NIC on Switch ${index === 0 ? 'B' : 'A'}.`; // prettier-ignore
        // The servers reach it over management: without that, its other cable is of no use.
        const cut = said.some((x) => /web UI, SSH and API are unreachable/.test(x));
        expect(said.includes(keeps)).toBe(!cut);
        expect(said.some((x) => /backups to the backup server stop/.test(x))).toBe(cut);
      }
      // Without a second switch there is nothing to connect it to.
      c.network.switch.redundantSwitches = false;
      const one = buildTopology(c, undefined, 'en');
      expect(one.edges.some((e) => e.id === 'pbs-link-a')).toBe(false);
    });

    it('marks the hosts reached only over the failed switch, and the offsite copy', () => {
      const c = sample('ceph-3-node');
      c.network.switch.redundantSwitches = true;
      Object.assign(c.backup, {
        solution: 'pbs',
        pbsPlacement: 'dedicated',
        offsiteCopy: true,
        dualUplink: false,
      });
      const fails = (index: number) =>
        buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index } });
      const b = fails(1);
      const pbs = b.boxes.find((x) => x.id === 'pbs')!;
      expect(pbs.failed).toBe(true);
      expect(pbs.sub).toBe('out of reach');
      expect(b.edges.find((e) => e.id === 'offsite-sync')!.failed).toBe(true);
      // The offsite copy gets nothing new while the backup server is out of reach.
      const offsite = b.boxes.find((x) => x.id === 'offsite')!;
      expect(offsite.failed).toBe(true);
      expect(offsite.sub).toBe('sync stopped');
      // Switch A does not carry the backup server.
      const a = fails(0);
      expect(a.boxes.find((x) => x.id === 'pbs')!.failed).toBeUndefined();
      expect(a.edges.find((e) => e.id === 'offsite-sync')!.failed).toBeUndefined();
      expect(a.boxes.find((x) => x.id === 'offsite')!.failed).toBeUndefined();
    });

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

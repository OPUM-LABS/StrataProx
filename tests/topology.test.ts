// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, cardLineY, strandsOf, trafficOf } from '../src/engine/topology.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { cleanConfig, nodes } from './helpers.ts';

const ids = (t: ReturnType<typeof buildTopology>) => t.boxes.map((b) => b.id);

describe('topology model', () => {
  it('draws every server: a card each, or a tile each in a shared card', () => {
    expect(buildTopology(cleanConfig()).nodes.map((n) => n.title)).toEqual([
      'pve1',
      'pve2',
      'pve3',
    ]);
    for (const width of [380, 760, 900, 1500])
      for (const count of [5, 7, 16, 32]) {
        const big = buildTopology(cleanConfig(nodes(count)), undefined, 'en', { width });
        const all = big.nodes.flatMap((n) => n.servers).sort((a, b) => a - b);
        expect(all).toEqual(Array.from({ length: count }, (_, i) => i + 1));
        for (const n of big.nodes)
          for (const [i, x] of (n.tiles ?? []).entries()) {
            // Inside the card, below what it says, and none over another.
            expect(x.x).toBeGreaterThanOrEqual(n.x);
            expect(x.x + x.w).toBeLessThanOrEqual(n.x + n.w + 0.01);
            expect(x.y + x.h).toBeLessThanOrEqual(n.y + n.h);
            const text = cardLineY(n, n.facts.length + n.rows.length - 1);
            expect(x.y).toBeGreaterThan(text);
            for (const o of n.tiles!.slice(i + 1))
              expect(o.y >= x.y + x.h || o.x >= x.x + x.w || o.x + o.w <= x.x).toBe(true);
          }
      }
    const big = buildTopology(cleanConfig(nodes(7)));
    expect(big.nodes.map((n) => n.title)).toEqual(['7 servers']);
    expect(big.nodes[0]!.tiles!.map((x) => x.title)).toContain('pve7');
  });

  it('draws one lane per uplink, reached by every server and by both switches for bonds', () => {
    const c = cleanConfig();
    const plan = planNetwork(c);
    const t = buildTopology(c);
    const uplinks = plan.links.filter((l) => !l.purposes.includes('unused'));
    expect(t.lanes.map((l) => l.id)).toEqual(uplinks.map((l) => `lane-${l.name}`));
    for (const link of uplinks) {
      const lane = t.lanes.find((l) => l.id === `lane-${link.name}`)!;
      const risers = t.edges.filter(
        (e) => /^node\d+-/.test(e.id) && e.id.endsWith(`-${link.name}`),
      );
      expect(risers).toHaveLength(3);
      const drops = t.edges.filter((e) => e.id.startsWith('sw') && e.id.endsWith(`-${link.name}`));
      expect(drops).toHaveLength(link.kind === 'bond' && link.members.length > 1 ? 2 : 1);
      // Every drop and riser is a straight vertical line that ends on its lane.
      for (const e of [...risers, ...drops]) expect(e.d).toMatch(new RegExp(` V${lane.y}$`));
      // Each server shows the port the riser starts from.
      for (const n of t.nodes) expect(n.ports.map((p) => p.label)).toContain(link.name);
    }
    const single = buildTopology(
      cleanConfig({ network: { switch: { redundantSwitches: false } } }),
    );
    expect(ids(single).filter((i) => i.startsWith('switch'))).toEqual(['switch0']);
  });

  it('lays out for the width it gets', () => {
    const wide = buildTopology(cleanConfig(), undefined, 'en', { width: 900 });
    const narrow = buildTopology(cleanConfig(), undefined, 'en', { width: 380 });
    expect(wide.wide).toBe(true);
    expect(narrow.wide).toBe(false);
    expect(narrow.width).toBe(380);
    expect(wide.lanes[0]!.detail).toBeTruthy();
    expect(narrow.lanes[0]!.detail).toBeUndefined();
    // Narrow: all three servers still fit, with the address under the name.
    expect(narrow.nodes.map((n) => n.title)).toEqual(['pve1', 'pve2', 'pve3']);
    expect(narrow.nodes[0]!.stacked).toBe(true);
  });

  it('shows and names every kind of traffic on a shared link, as the port strip does', () => {
    const c = cleanConfig({ network: { nicGroups: [{ count: 2, speed: '10G', rdma: false }] } });
    const plan = planNetwork(c);
    const t = buildTopology(c, plan, 'en', { width: 900 });
    const lane = t.lanes[0]!;
    const all = trafficOf(lane);
    expect(all).toEqual(expect.arrayContaining(['vm', 'ceph', 'management', 'corosync']));
    expect(strandsOf(lane, 2.5).map((s) => s.tone)).toEqual(all);
    const text = `${lane.detail} ${lane.detail2}`;
    for (const word of ['VMs', 'Ceph', 'mgmt', 'Corosync']) expect(text).toContain(word);
    for (const port of portStrip(c, plan)[0]!.ports.filter((p) => p.link === lane.link))
      expect(port.traffic).toEqual(all);
    // Red as a whole once it is down.
    expect(strandsOf({ ...lane, failed: true }, 2.5)).toEqual([
      { tone: 'danger', offset: 0, width: 2.5 },
    ]);
  });

  it('has for every port the colours of the port overview, a mesh included', () => {
    const configs = SAMPLES.map((s) => s.build().config);
    // A mesh for replication carries storage traffic, not Ceph.
    configs.push(
      cleanConfig({ storage: { primary: 'zfs-replication', storageTopology: 'full-mesh' } }),
    );
    for (const c of configs) {
      const plan = planNetwork(c);
      const t = buildTopology(c, plan, 'en', { width: 900 });
      for (const p of portStrip(c, plan)[0]!.ports) {
        if (p.kind === 'hba' || !p.link) continue;
        const parts = [...t.lanes, ...t.edges].filter((x) => x.link === p.link);
        expect(parts.length, `${c.meta.name} ${p.link}`).toBeGreaterThan(0);
        for (const x of parts) expect(trafficOf(x)).toEqual(p.traffic);
      }
    }
  });

  it('marks single servers of a shared card in a simulated failure', () => {
    const c = cleanConfig(nodes(8));
    const t = buildTopology(c, undefined, 'en', { failure: { kind: 'server', node: 1 } });
    const [card] = t.nodes;
    expect(card!.failed).toBeUndefined();
    expect(card!.tiles!.filter((x) => x.failed).map((x) => x.node)).toEqual([1]);
    const disk = buildTopology(c, undefined, 'en', { failure: { kind: 'disk', node: 1 } });
    expect(disk.boxes.find((b) => b.id === 'ceph')!.cells![0]).toMatchObject({
      failed: true,
      text: 'pve1: 1 OSD lost',
    });
    expect(disk.nodes[0]!.tiles!.some((x) => x.failed)).toBe(false);
  });

  it('names what each role rides on, in every sample', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const plan = planNetwork(c);
      const t = buildTopology(c, plan, 'en', { width: 900 });
      for (const a of plan.assignments.filter((x) => x.role === 'management')) {
        const lane = t.lanes.find((l) => l.link === a.link)!;
        expect(trafficOf(lane), s.id).toContain('management');
        expect(`${lane.detail} ${lane.detail2 ?? ''}`, s.id).toContain('mgmt');
      }
    }
  });

  it('puts hardware and guests in the cards, and ports only where the lanes do not tell', () => {
    const c = cleanConfig({
      cluster: { compute: { coresPerSocket: 16, socketsPerNode: 2, ramPerNodeGb: 256 } },
    } as never);
    const guests = { 1: { on: 2, all: 3 }, 2: { on: 0, all: 0 } };
    const facts = (width: number) =>
      buildTopology(c, undefined, 'en', { width, guests }).nodes.map((n) => n.facts);
    expect(facts(900)).toEqual([
      ['32 cores · 256 GB RAM', '3 guests, 2 running'],
      ['32 cores · 256 GB RAM', 'no guests'],
      ['32 cores · 256 GB RAM'],
    ]);
    // Narrow lanes have no text, so the cards keep the ports.
    const narrow = buildTopology(c, undefined, 'en', { width: 380 });
    expect(narrow.nodes[0]!.rows.length).toBeGreaterThanOrEqual(narrow.lanes.length);
    expect(buildTopology(c, undefined, 'en', { width: 900 }).nodes[0]!.rows).toEqual([]);
  });

  it('marks a port that is down in the card too', () => {
    const t = buildTopology(cleanConfig(), undefined, 'en', {
      width: 380,
      failure: { kind: 'switch', index: 0 },
    });
    const down = t.lanes.filter((l) => l.failed).map((l) => l.link);
    expect(down.length).toBeGreaterThan(0);
    for (const n of t.nodes)
      expect(n.rows.filter((r) => r.failed).map((r) => r.link)).toEqual(down);
  });

  it('shows the OSDs of every server in the Ceph box', () => {
    const ceph = buildTopology(cleanConfig()).boxes.find((b) => b.id === 'ceph')!;
    expect(ceph.cells).toHaveLength(3);
    expect(ceph.cells![0]!.text).toMatch(/^pve1 · \d+× /);
  });

  it('shows the witness state for even node counts', () => {
    expect(ids(buildTopology(cleanConfig()))).not.toContain('qdevice');
    const missing = buildTopology(cleanConfig(nodes(2))).boxes.find((b) => b.id === 'qdevice')!;
    expect([missing.tone, missing.dashed]).toEqual(['muted', true]);
    const ok = buildTopology(
      cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' })),
    );
    expect(ok.boxes.find((b) => b.id === 'qdevice')?.sub).toBe('10.10.10.5');
  });

  it('draws mesh cables and the Ceph band', () => {
    const t = buildTopology(cleanConfig({ storage: { storageTopology: 'full-mesh' } }));
    expect(t.edges.filter((e) => e.id.startsWith('mesh-'))).toHaveLength(3);
    expect(ids(t)).toEqual(expect.arrayContaining(['mesh-label', 'ceph']));
  });

  it('draws storage per primary storage type', () => {
    expect(ids(buildTopology(cleanConfig({ storage: { primary: 'shared-block' } })))).toContain(
      'shared-storage',
    );
    expect(ids(buildTopology(cleanConfig({ storage: { primary: 'shared-file' } })))).toContain(
      'shared-storage',
    );
    const zfs = buildTopology(cleanConfig({ storage: { primary: 'zfs-replication' } }));
    expect(zfs.edges.some((e) => e.id.startsWith('repl-'))).toBe(true);
  });

  it('marks PBS as VM and missing backups', () => {
    const vm = buildTopology(cleanConfig({ backup: { pbsPlacement: 'vm' } }));
    expect(vm.boxes.find((b) => b.id === 'pbs')).toMatchObject({ tone: 'backup', dashed: true });
    expect(ids(buildTopology(cleanConfig({ backup: { solution: 'none' } })))).toContain(
      'no-backup',
    );
  });

  it('tags elements with the wizard step they belong to', () => {
    const t = buildTopology(cleanConfig());
    expect(t.boxes.find((b) => b.id === 'pbs')?.steps).toEqual(['backup']);
    expect(t.boxes.find((b) => b.id === 'switch0')?.steps).toEqual(['network']);
  });

  it('tags every link line with its link and the traffic it carries', () => {
    const c = cleanConfig();
    const t = buildTopology(c);
    for (const lane of t.lanes) {
      const parts = [
        ...t.edges.filter((e) => e.link === lane.link),
        ...t.junctions.filter((j) => j.link === lane.link),
        ...t.nodes.flatMap((n) => n.ports.filter((p) => p.link === lane.link)),
      ];
      // Drops, risers, dots and ports: everything that belongs to the lane says so.
      expect(parts.length).toBeGreaterThan(3 * 2);
      for (const p of parts) expect(trafficOf(p)).toEqual(trafficOf(lane));
    }
    // A Corosync ring on another link counts as Corosync traffic there too.
    const plan = planNetwork(c);
    const ringLinks = plan.assignments
      .filter((a) => a.role === 'corosync0' || a.role === 'corosync1')
      .map((a) => a.link);
    for (const name of ringLinks)
      expect(trafficOf(t.lanes.find((l) => l.link === name)!)).toContain('corosync');
  });

  it('lists only the traffic the drawing carries in the legend', () => {
    const ceph = buildTopology(cleanConfig()).legend.map((l) => l.tone);
    expect(ceph).toEqual(expect.arrayContaining(['vm', 'ceph', 'backup']));
    // The storage network is Ceph's public network, so the Ceph filter shows it.
    const storageLane = buildTopology(cleanConfig()).lanes.find((l) =>
      trafficOf(l).includes('storage'),
    );
    if (storageLane) expect(trafficOf(storageLane)).toContain('ceph');
    const none = buildTopology(cleanConfig({ backup: { solution: 'none' } })).legend;
    expect(none.map((l) => l.tone)).toContain('backup');
    const two = buildTopology(
      cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' })),
    ).legend;
    expect(two.map((l) => l.tone)).toContain('witness');
    expect(buildTopology(cleanConfig()).legend.map((l) => l.tone)).not.toContain('witness');
  });

  it('produces finite coordinates inside the canvas', () => {
    for (const c of [
      cleanConfig(),
      cleanConfig(nodes(2)),
      cleanConfig(nodes(32)),
      cleanConfig({ storage: { storageTopology: 'full-mesh' } }),
      cleanConfig({ backup: { solution: 'pbs+veeam' } }),
      cleanConfig(nodes(1, { haRequired: false })),
      cleanConfig(nodes(16)),
      cleanConfig({
        network: { nicGroups: [{ count: 1, speed: '1G' }] },
        storage: { primary: 'shared-file' },
      }),
      cleanConfig({
        storage: { primary: 'shared-block', sharedBlockProtocol: 'fc', multipathPaths: 4 },
      }),
    ]) {
      for (const width of [360, 520, 760, 1100]) {
        const t = buildTopology(c, undefined, 'en', { width });
        for (const e of t.edges) expect(e.d).not.toMatch(/NaN|Infinity|undefined/);
        for (const l of t.lanes) {
          expect(l.x1).toBeGreaterThanOrEqual(0);
          expect(l.x2).toBeLessThanOrEqual(t.width);
        }
        for (const b of [...t.boxes, ...t.nodes]) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(t.width);
          expect(b.y + b.h).toBeLessThanOrEqual(t.height);
        }
        // Servers never overlap each other.
        for (let i = 1; i < t.nodes.length; i++)
          expect(t.nodes[i]!.x).toBeGreaterThanOrEqual(t.nodes[i - 1]!.x + t.nodes[i - 1]!.w);
      }
    }
  });

  it('shows the management switch under everything, where it is one of its own', () => {
    for (const width of [380, 760, 1200])
      for (const servers of [[], ['a', 'a', 'b']] as ('a' | 'b')[][]) {
        const c = cleanConfig();
        c.rooms.servers = servers;
        c.network.oob = { ...c.network.oob, placement: 'separate' };
        const t = buildTopology(c, undefined, 'en', { width });
        const oob = t.boxes.find((b) => b.id === 'oob')!;
        expect(oob).toMatchObject({ title: 'Switch C', steps: ['network'] });
        expect(oob.sub).toContain(t.nodes[0]!.title);
        const others = [...t.nodes, ...t.boxes.filter((b) => b !== oob)];
        for (const b of others) expect(b.y + b.h, b.id).toBeLessThan(oob.y);
        expect(t.height).toBeGreaterThan(oob.y + oob.h);
        for (const placement of ['shared', 'none'] as const) {
          c.network.oob = { ...c.network.oob, placement };
          expect(ids(buildTopology(c, undefined, 'en', { width }))).not.toContain('oob');
        }
      }
  });
});

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, trafficOf } from '../src/engine/topology.ts';
import { cleanConfig, nodes } from './helpers.ts';

const ids = (t: ReturnType<typeof buildTopology>) => t.boxes.map((b) => b.id);

describe('topology model', () => {
  it('draws every node up to four, then summarises', () => {
    expect(buildTopology(cleanConfig()).nodes.map((n) => n.title)).toEqual([
      'pve1',
      'pve2',
      'pve3',
    ]);
    const big = buildTopology(cleanConfig(nodes(7)));
    expect(big.nodes.map((n) => n.title)).toEqual(['pve1', 'pve2', 'pve3', '+4 more']);
    expect(big.hiddenNodes).toBe(4);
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

  it('shows the OSDs of every server in the Ceph box', () => {
    const ceph = buildTopology(cleanConfig()).boxes.find((b) => b.id === 'ceph')!;
    expect(ceph.cells).toHaveLength(3);
    expect(ceph.cells![0]!.text).toMatch(/^pve1 · \d+× /);
  });

  it('shows the witness state for even node counts', () => {
    expect(ids(buildTopology(cleanConfig()))).not.toContain('qdevice');
    const missing = buildTopology(cleanConfig(nodes(2))).boxes.find((b) => b.id === 'qdevice')!;
    expect(missing.tone).toBe('danger');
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
    expect(vm.boxes.find((b) => b.id === 'pbs')?.tone).toBe('danger');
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
});

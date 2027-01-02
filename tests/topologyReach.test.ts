// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, type Topology } from '../src/engine/topology.ts';
import { reachOf, saysOf } from '../src/engine/topologyReach.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build().config;
const draw = (c: ProjectConfig, width = 1180) => buildTopology(c, planNetwork(c), 'en', { width });
const lit = (t: Topology, key: string) => [...(reachOf(t, key)?.lit ?? [])];
/** Every key something in the drawing has. */
const keysOf = (t: Topology) => [
  ...t.boxes.map((b) => b.id),
  ...t.nodes.map((n) => n.id),
  ...t.nodes.flatMap((n) => (n.tiles ?? []).map((x) => `tile:${x.node}`)),
  ...t.edges.map((e) => e.id),
  ...t.lanes.map((l) => l.id),
  ...[...t.boxes, ...t.nodes].flatMap((b) => (b.front?.parts ?? []).flatMap((p) => p.key ?? [])),
  ...t.nodes.flatMap((n) => (n.tiles ?? []).flatMap((x) => x.disks.flatMap((d) => d.key ?? []))),
  ...t.nodes.flatMap((n) => n.ports.flatMap((p) => (p.link ? `port:${n.id}:${p.link}` : []))),
  ...(t.boxes.find((b) => b.id === 'ceph')?.cells ?? []).map((_, i) => `cell:${i}`),
];

describe('what lights up in the drawing', () => {
  it('knows every part of every sample, wide and narrow, and lights the part itself', () => {
    for (const s of SAMPLES)
      for (const width of [1180, 420]) {
        const t = draw(s.build().config, width);
        const known = new Set([...keysOf(t), 'mesh']);
        for (const key of keysOf(t)) {
          if (/^site-/.test(key)) continue;
          const reach = reachOf(t, key);
          expect(reach, `${s.id} ${key}`).not.toBeNull();
          // A cable stands for what it leads to; everything else is lit itself.
          expect(reach!.lit.has(key), `${s.id} ${width} ${key}`).toBe(true);
          // Nothing is meant that is not there. Ports may be left out where they have no room.
          const strange = [...reach!.lit].filter((k) => !known.has(k) && !/^(?:tile|port|cell):/.test(k)); // prettier-ignore
          expect(strange, `${s.id} ${key}`).toEqual([]);
          expect(saysOf(t, key, MESSAGES.de)?.title, `${s.id} ${key}`).toBeTruthy();
        }
      }
  });

  it('shows the disks of Ceph, not those the servers start from, and its network', () => {
    const c = sample('ceph-3-node');
    const t = draw(c);
    const on = lit(t, 'ceph');
    const disks = t.nodes.flatMap((n) => n.front!.parts.flatMap((p) => p.key ?? []));
    const mine = [...new Set(disks.filter((k) => !k.endsWith(':boot')))];
    expect(mine).toHaveLength(3);
    expect(on.filter((k) => k.startsWith('disk:')).sort()).toEqual(mine.sort());
    expect(on.some((k) => k.startsWith('lane-'))).toBe(true);
    expect(on).toEqual(expect.arrayContaining(['node1', 'node2', 'node3', 'cell:0', 'cell:2']));
    expect(on).not.toContain('pbs');
    // One of its disks means the same.
    expect(lit(t, mine[0]!)).toEqual(on);
    // The part under one server only that server's.
    expect(lit(t, 'cell:1').filter((k) => k.startsWith('disk:'))).toEqual([
      mine.find((k) => k.startsWith('disk:2:')),
    ]);
  });

  it('shows the disks of a ZFS storage, also where it lies on the boot disks', () => {
    const c = sample('zfs-3-node');
    c.storage.zfs.place = 'own';
    const own = draw(c);
    expect(lit(own, 'repl-label').filter((k) => k.startsWith('disk:'))).toHaveLength(3);
    expect(lit(own, 'repl-label').some((k) => k.endsWith(':boot'))).toBe(false);
    c.storage.zfs.place = 'system';
    const system = lit(draw(c), 'repl-label').filter((k) => k.startsWith('disk:'));
    expect(system).toEqual(['disk:1:boot', 'disk:2:boot', 'disk:3:boot']);
  });

  it('shows the whole way of the backups, and runs towards where they are kept', () => {
    const c = sample('ceph-3-node');
    c.backup.offsiteCopy = true;
    const t = draw(c);
    const reach = reachOf(t, 'pbs')!;
    expect([...reach.lit]).toEqual(expect.arrayContaining(['pbs', 'pbs-link', 'offsite', 'offsite-sync', 'node1', 'node3'])); // prettier-ignore
    expect([...reach.lit]).not.toContain('ceph');
    expect(reach.beads).toBe('backup');
    const lane = t.lanes.find((l) => reach.lit.has(l.id))!;
    const drop = t.edges.find(
      (e) => e.joins.includes(lane.id) && e.joins.some((x) => x.startsWith('switch')),
    )!;
    const riser = t.edges.find((e) => e.joins.includes(lane.id) && e.joins.includes('node1'))!;
    // Up from the servers; the cables that are drawn away from the switch the other way round.
    expect([reach.flow.get(riser.id), reach.flow.get(drop.id)]).toEqual([false, true]);
    expect([reach.flow.get('pbs-link'), reach.flow.get('offsite-sync')]).toEqual([true, false]);
    // The copy elsewhere is the end of the same way.
    expect(lit(t, 'offsite').sort()).toEqual([...reach.lit].sort());
  });

  it('says what nothing protects', () => {
    const c = sample('ceph-3-node');
    c.backup.solution = 'none';
    const on = lit(draw(c), 'no-backup');
    expect(on).toEqual(expect.arrayContaining(['no-backup', 'node1', 'node2', 'node3', 'ceph']));
  });

  it('shows of a server its own cables, ports and disks, and no others', () => {
    const t = draw(sample('ceph-3-node'));
    const on = lit(t, 'node2');
    expect(on.filter((k) => /^node\d$/.test(k))).toEqual(['node2']);
    expect(on.filter((k) => k.startsWith('plug:')).every((k) => /server-2\/|oob\/bmc-2$/.test(k))).toBe(true); // prettier-ignore
    expect(on.filter((k) => k.startsWith('disk:')).every((k) => k.startsWith('disk:2:'))).toBe(true); // prettier-ignore
    expect(on).toContain('cell:1');
    expect(on).not.toContain('cell:0');
    // One port of a switch: that cable, and the other one of its bond.
    const plug = on.find((k) => /^plug:switch0:server-2/.test(k))!;
    const one = lit(t, plug).filter((k) => k.startsWith('plug:'));
    expect(one).toContain(plug);
    expect(one.length).toBeLessThanOrEqual(2);
    expect(lit(t, plug)).not.toContain('node1');
  });

  it('shows of a switch what is plugged into it, not the other switch', () => {
    const t = draw(sample('ceph-3-node'));
    const on = lit(t, 'switch0');
    expect(on).not.toContain('switch1');
    expect(on.filter((k) => k.startsWith('plug:')).every((k) => k.startsWith('plug:switch0:'))).toBe(true); // prettier-ignore
  });

  it('tells the other end, the network and the disks in words', () => {
    const t = draw(sample('ceph-3-node'));
    const m = MESSAGES.en;
    expect(saysOf(t, 'ceph', m)!.lines.join('\n')).toMatch(/\d+ disks in pve1, pve2, pve3/);
    expect(saysOf(t, 'pbs', m)!.lines.join('\n')).toMatch(/Goes over .+\nPlugged into Switch/);
    expect(saysOf(t, 'node1', m)!.lines.join('\n')).toMatch(/boot disk.+\n.+ to Switch A/);
    expect(saysOf(t, 'nobody', m)).toBeNull();
    expect(reachOf(t, 'nobody')).toBeNull();
  });

  it('shows on the maintenance switch only the port of a switch that is down as down', () => {
    const c = sample('nas-3-node');
    const plan = planNetwork(c);
    const t = buildTopology(c, plan, 'en', { width: 1180, failure: { kind: 'switch', index: 0 } });
    const ports = t.boxes.find((b) => b.id === 'oob')!.front!.parts;
    expect(ports.filter((p) => p.failed).map((p) => p.owner?.device)).toEqual(['switch0']);
  });
});

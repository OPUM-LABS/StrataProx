// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { buildTopology, type Topology } from '../src/engine/topology.ts';
import { changeBlockProtocol, newExtraStorage } from '../src/model/extraStorage.ts';
import type { ExtraKind, ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, type DeepPartial } from './helpers.ts';

/** A plan with extra storages added as the wizard adds them. */
const plan = (patch: DeepPartial<ProjectConfig>, kinds: ExtraKind[]) => {
  const c = cleanConfig(patch);
  for (const k of kinds) c.storage.extra.push(newExtraStorage(c, k));
  return c;
};
const fc = { storage: { primary: 'shared-block' as const, sharedBlockProtocol: 'fc' as const } };
const EXAMPLES: [string, ProjectConfig][] = [
  ['Ceph + NFS', plan({ storage: { primary: 'ceph' } }, ['shared-file'])],
  ['SAN + local ZFS', plan(fc, ['local-zfs'])],
  ['SAN + second SAN', plan(fc, ['shared-block'])],
  ['SAN + NAS + Ceph + LVM-thin', plan(fc, ['shared-file', 'ceph', 'local-lvm'])],
];

/** Straight segments of a path made of M, H and V commands. */
function segments(d: string): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let x = 0;
  let y = 0;
  for (const [, cmd, a, b] of d.matchAll(/([MHV])\s*(-?[\d.]+)(?:\s+(-?[\d.]+))?/g)) {
    if (cmd === 'M') [x, y] = [Number(a), Number(b)];
    else if (cmd === 'H') out.push([x, y, (x = Number(a)), y]);
    else out.push([x, y, x, (y = Number(a))]);
  }
  return out;
}

/** Lines that run through the inside of a box (touching its edge is fine). */
function crossings(topo: Topology): string[] {
  const boxes = [...topo.boxes, ...topo.nodes].filter((b) => b.h > 0);
  const out: string[] = [];
  for (const e of topo.edges)
    for (const [x1, y1, x2, y2] of segments(e.d))
      for (const b of boxes) {
        const inX = Math.max(x1, x2) > b.x + 1 && Math.min(x1, x2) < b.x + b.w - 1;
        const inY = Math.max(y1, y2) > b.y + 1 && Math.min(y1, y2) < b.y + b.h - 1;
        if (inX && inY) out.push(`${e.id} × ${b.id}`);
      }
  return out;
}

describe('extra storages in the network, ports, parts and topology (v1.13 item 4)', () => {
  it('finds a line through a box (the check itself works)', () => {
    const c = EXAMPLES[0]![1];
    const topo = buildTopology(c, planNetwork(c), 'en', { width: 900 });
    expect(topo.edges.flatMap((e) => segments(e.d)).length).toBeGreaterThan(20);
    const nas = topo.boxes.find((b) => b.id === 'extra-0')!;
    const through = {
      ...topo.edges[0]!,
      id: 'probe',
      d: `M${nas.x + 5} ${nas.y - 5} V${nas.y + 30}`,
    };
    expect(crossings({ ...topo, edges: [through] })).toEqual(['probe × extra-0']);
  });

  it.each(EXAMPLES)('draws %s with no line through a box, at both widths', (_, c) => {
    for (const width of [420, 900]) {
      const topo = buildTopology(c, planNetwork(c), 'en', { width });
      expect(crossings(topo)).toEqual([]);
    }
  });

  it('draws one box per extra storage that is reached, a line for local ones', () => {
    const c = EXAMPLES[3]![1];
    const topo = buildTopology(c, planNetwork(c), 'en', { width: 900 });
    const ids = topo.boxes.map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining(['shared-storage', 'extra-0', 'ceph', 'extra-2']));
    expect(topo.boxes.find((b) => b.id === 'extra-2')!.h).toBe(0);
    // The extra Ceph is wired to the servers; the NAS hangs off the switches.
    expect(topo.edges.filter((e) => e.id.startsWith('node1-extra-'))).toHaveLength(1);
    expect(topo.edges.some((e) => e.id === 'sw0-storage-extra-0')).toBe(true);
  });

  it('hangs a NAS and an Ethernet SAN off the switches, not off the servers', () => {
    const c = EXAMPLES[0]![1];
    const topo = buildTopology(c, planNetwork(c), 'en', { width: 900 });
    const ids = topo.edges.map((e) => e.id);
    expect(ids.filter((id) => id.includes('extra-0'))).toEqual([
      'sw1-storage-extra-0',
      'sw0-storage-extra-0',
    ]);
    c.storage.sharedDualUplink = false;
    const single = buildTopology(c, planNetwork(c), 'en', { width: 900 }).edges.map((e) => e.id);
    expect(single.filter((id) => id.includes('extra-0'))).toEqual(['sw0-storage-extra-0']);
    // The lanes leave room for the cables between their labels and their lines.
    const lane = topo.lanes[0]!;
    expect(lane.labelEnd).toBeLessThan(lane.x1 - 10);
  });

  it('gives Ethernet storages the storage role, and names two on one link', () => {
    const c = EXAMPLES[0]![1];
    const p = planNetwork(c);
    expect(p.assignments.some((a) => a.role === 'storage')).toBe(true);
    const topo = buildTopology(c, p, 'en', { width: 900 });
    expect(topo.lanes.some((l) => l.detail?.includes('storage'))).toBe(true);
    const iscsi = plan({ storage: { primary: 'shared-file' } }, ['shared-block']);
    const lanes = buildTopology(iscsi, planNetwork(iscsi), 'en', { width: 900 }).lanes;
    expect(lanes.some((l) => l.detail?.includes('storage (nas-vm, san)'))).toBe(true);
  });

  it('adds HBA ports for every SAN on FC or SAS, numbered on', () => {
    const c = cleanConfig(fc);
    const san = newExtraStorage(c, 'shared-block');
    c.storage.extra.push({ ...changeBlockProtocol(san, 'fc'), multipathPaths: 2 });
    const hbas = portStrip(c)[0]!.ports.filter((p) => p.kind === 'hba');
    expect(hbas.map((p) => `${p.name}:${p.storage}`)).toEqual([
      'fc0:san-lvm',
      'fc1:san-lvm',
      'fc2:san2',
      'fc3:san2',
    ]);
  });

  it('lists the parts of every storage', () => {
    const c = EXAMPLES[3]![1];
    c.storage.extra[0] = { ...c.storage.extra[0]!, kind: 'shared-file' };
    const ids = billOfMaterials(c, planNetwork(c)).map((l) => l.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'fc',
        'san',
        'nas-nas',
        'local-scratch-lvm',
        expect.stringMatching(/^osd-/),
      ]),
    );
    const two = EXAMPLES[2]![1];
    two.storage.extra[0] = changeBlockProtocol(two.storage.extra[0]!, 'sas');
    const lines = billOfMaterials(two, planNetwork(two));
    expect(lines.map((l) => l.id)).toEqual(
      expect.arrayContaining(['fc', 'sas-san2', 'sas-cable-san2', 'san-san2']),
    );
    expect(lines.find((l) => l.id === 'sas-san2')!.reason).toMatch(/^san2: /);
  });
});

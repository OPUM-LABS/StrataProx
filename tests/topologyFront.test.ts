// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { buildTopology, type Topology } from '../src/engine/topology.ts';
import { placeParts, PORTS, softPath, type PartOf } from '../src/engine/topologyFront.ts';
import { liveLooks } from '../src/engine/topologyLive.ts';
import { liveState } from '../src/engine/topologySigns.ts';
import { topologySvg } from '../src/engine/topologySvg.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { switchId } from '../src/model/switches.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig, nodes } from './helpers.ts';

const switches = (t: Topology) => t.boxes.filter((b) => /^switch\d$/.test(b.id));
const inUse = (b: { front?: { parts: { free?: true }[] } }) =>
  b.front!.parts.filter((p) => !p.free).length;
const samples = SAMPLES.map((s) => s.build().config);

describe('the ports of a switch', () => {
  it('are as many as cables go into it, in every sample', () => {
    for (const c of samples) {
      const plan = planNetwork(c);
      const faces = switchFaces(c, plan);
      for (const sw of switches(buildTopology(c, plan, 'en', { width: 900 })))
        expect(inUse(sw), sw.id).toBe(
          faces.find((f) => f.id === switchId(Number(sw.id.slice(-1))))!.cables.length,
        );
    }
  });

  it('have free ones only when somebody said how many it has', () => {
    const c = cleanConfig();
    const all = () => switches(buildTopology(c))[0]!.front!.parts;
    expect(all().some((p) => p.free)).toBe(false);
    c.network.switch.portsPerSwitch = 24;
    expect(all()).toHaveLength(24);
    c.network.oob = { ...c.network.oob, placement: 'separate' };
    const own = buildTopology(c).boxes.find((b) => b.id === 'oob')!;
    expect(own.front!.parts.some((p) => p.free)).toBe(false);
  });

  it('are where the cables of their network leave', () => {
    for (const c of samples) {
      const t = buildTopology(c, undefined, 'en', { width: 900 });
      for (const sw of switches(t))
        for (const e of t.edges.filter((x) => x.id.startsWith(`sw${sw.id.slice(-1)}-`) && x.link)) {
          const x = Number(/^M([\d.]+)/.exec(e.d)![1]);
          const mine = sw.front!.parts.filter((p) => p.link === e.link);
          expect(mine.length, e.id).toBeGreaterThan(0);
          const near = Math.min(...mine.map((p) => Math.abs(p.x + p.w / 2 - x)));
          expect(near, `${sw.id} ${e.id}`).toBeLessThan(15);
        }
    }
  });

  it('stay on the front, none over another, at any width', () => {
    const designs = [...samples, cleanConfig(nodes(2)), cleanConfig(nodes(9)), cleanConfig(nodes(32))]; // prettier-ignore
    for (const c of designs)
      for (const width of [360, 760, 1200]) {
        const t = buildTopology(c, undefined, 'en', { width });
        const fronts = [...t.boxes, ...t.nodes].flatMap((b) =>
          b.front ? [{ b, f: b.front }] : [],
        );
        for (const { b, f } of fronts) {
          expect(f.y + f.h).toBeCloseTo(b.y + b.h);
          for (const [i, p] of f.parts.entries()) {
            expect(p.x).toBeGreaterThanOrEqual(f.x);
            expect(p.x + p.w).toBeLessThanOrEqual(f.x + f.w);
            expect(p.y).toBeGreaterThanOrEqual(f.y);
            expect(p.y + p.h).toBeLessThanOrEqual(f.y + f.h);
            for (const o of f.parts.slice(i + 1))
              expect(p.x + p.w <= o.x || o.x + o.w <= p.x || p.y + p.h <= o.y || o.y + o.h <= p.y).toBe(true); // prettier-ignore
          }
        }
        for (const x of t.nodes.flatMap((n) => n.tiles ?? []))
          for (const p of x.disks) {
            expect(p.x + p.w).toBeLessThanOrEqual(x.x + x.w);
            expect(p.y + p.h).toBeLessThanOrEqual(x.y + x.h);
          }
      }
  });

  it('are left out rather than too few, where there is no room for all', () => {
    const many: PartOf[] = Array.from({ length: 200 }, () => ({ about: '', tone: 'vm' }));
    const area = { x: 0, y: 0, w: 100, h: 18 };
    expect(placeParts([{ used: many, free: [], area }], PORTS)).toEqual([[]]);
    const free: PartOf[] = many.map((p) => ({ ...p, free: true }));
    expect(placeParts([{ used: many.slice(0, 6), free, area }], PORTS)[0]).toHaveLength(6);
  });

  it('stand in as many rows, and are as big, on every switch', () => {
    const look = (parts: readonly { y: number; w: number; h: number }[]) => [
      new Set(parts.map((p) => p.y)).size,
      parts[0]!.w,
      parts[0]!.h,
    ];
    const c = cleanConfig();
    // One needs two rows, the other alone would not.
    const group = (count: number) => ({ groups: [{ count, speed: '25G' as const, name: '' }] });
    c.switchFaces = { faces: { '0': group(36), '1': group(12) }, own: [] };
    for (const width of [760, 900, 1200]) {
      const [a, b] = switches(buildTopology(c, undefined, 'en', { width }));
      expect([a!.front!.parts.length, b!.front!.parts.length]).toEqual([36, 12]);
      expect(look(a!.front!.parts)[0]).toBe(2);
      expect(look(b!.front!.parts)).toEqual(look(a!.front!.parts));
    }
    // So are the disks of the servers.
    c.storage.ceph.nodes = { '2': { osdsPerNode: 40, osdSizeTb: 1.92, media: 'nvme' } };
    const disks = buildTopology(c).nodes.map((n) => n.front!.parts);
    expect(new Set(disks.map((d) => look(d).join()))).toHaveLength(1);
  });
});

describe('the disks of a server', () => {
  it('are the boot disks and those of its storages', () => {
    const c = cleanConfig({ storage: { bootDisk: 'zfs-mirror', ceph: { osdsPerNode: 5 } } });
    c.storage.ceph.nodes = { '2': { osdsPerNode: 3, osdSizeTb: 1.92, media: 'nvme' } };
    const parts = buildTopology(c).nodes.map((n) => n.front!.parts);
    expect(parts.map((p) => p.filter((x) => x.tone === 'ceph').length)).toEqual([5, 3, 5]);
    expect(parts.map((p) => p.filter((x) => x.tone === 'muted').length)).toEqual([2, 2, 2]);
    c.storage.bootDisk = 'single';
    expect(buildTopology(c).nodes[0]!.front!.parts).toHaveLength(6);
  });

  it('leave out boot disks nobody read', () => {
    const c = cleanConfig();
    c.meta.unread = ['read.boot-disk'];
    expect(buildTopology(c).nodes[0]!.front!.parts.every((p) => p.tone === 'ceph')).toBe(true);
  });
});

describe('a simulated failure', () => {
  const failing = (c: ProjectConfig, failure: Parameters<typeof buildTopology>[3]) =>
    buildTopology(c, undefined, 'en', { width: 900, ...failure });

  it('takes the ports of a server and its disks', () => {
    const c = cleanConfig();
    const t = failing(c, { failure: { kind: 'server', node: 2 } });
    for (const sw of switches(t))
      for (const p of sw.front!.parts)
        if (p.link) expect(p.failed, p.about).toBe(p.about.startsWith('pve2 '));
    expect(t.nodes.map((n) => n.front!.parts.every((p) => p.failed))).toEqual([false, true, false]);
  });

  it('takes one disk, or one port of a bond', () => {
    const c = cleanConfig();
    const disk = failing(c, { failure: { kind: 'disk', node: 1 } });
    const lost = disk.nodes.map((n) => n.front!.parts.filter((p) => p.failed).map((p) => p.tone));
    expect(lost).toEqual([['ceph'], [], []]);
    const link = planNetwork(c).links.find((l) => l.kind === 'bond')!.name;
    const cable = failing(c, { failure: { kind: 'bond-cable', node: 1, link } });
    const cut = switches(cable).flatMap((s) => s.front!.parts.filter((p) => p.failed));
    expect(cut).toHaveLength(1);
    expect(cut[0]!.about).toMatch(/^pve1 /);
  });

  it('takes every port of the switch', () => {
    const t = failing(cleanConfig(), { failure: { kind: 'switch', index: 0 } });
    const [a, b] = switches(t);
    expect(a!.front!.parts.every((p) => p.failed)).toBe(true);
    expect(b!.front!.parts.every((p) => p.failed)).toBe(false);
  });
});

describe('how full a storage is', () => {
  it('shows what is planned, and what was read before that', () => {
    const c = cleanConfig({ storage: { ceph: { plannedDataTb: 4 } } });
    const ceph = (looks?: Parameters<typeof buildTopology>[3]) =>
      buildTopology(c, undefined, 'en', looks).boxes.find((b) => b.id === 'ceph')!;
    expect(ceph().fill).toMatchObject({ planned: true });
    expect(ceph().fill!.text).toMatch(/^\d+ % planned$/);
    const looks = { lights: {}, fills: { ceph: 0.42 }, disks: {}, pools: [] };
    expect(ceph({ looks }).fill).toMatchObject({ share: 0.42, text: '42 % used' });
    expect(ceph({ looks }).fill!.planned).toBeUndefined();
    c.storage.ceph.plannedDataTb = 0;
    expect(ceph().fill).toBeUndefined();
  });
});

describe('lights', () => {
  const imported = (): ProjectData => {
    const r = importCluster(fakeCluster(), createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return structuredClone(r.project);
  };
  const looksOf = (p: ProjectData) => {
    const plan = planNetwork(p.config);
    return liveLooks(p.config, plan, p.servers!, liveState(p.config, plan, p.servers!));
  };

  it('are only there for what was read', () => {
    for (const c of samples) {
      const t = buildTopology(c);
      expect([...t.boxes, ...t.nodes].filter((b) => b.light)).toEqual([]);
      expect(liveLooks(c, planNetwork(c), {}, null)).toBeUndefined();
    }
  });

  it('tell up, partly, down and not read', () => {
    const p = imported();
    expect(looksOf(p)!.lights).toMatchObject({ 'server-1': 'up', 'server-2': 'up', 'server-3': 'up' }); // prettier-ignore
    const bond = planNetwork(p.config).links.find((l) => l.kind === 'bond')!.name;
    p.servers!['1']!.live.ifaces.find((i) => i.master === bond && i.kind === 'nic')!.up = false;
    for (const f of Object.values(p.servers!)) f.live.online = ['pve1', 'pve2'];
    const looks = looksOf(p)!;
    expect(looks.lights).toMatchObject({ 'server-1': 'partly', 'server-2': 'up', 'server-3': 'down' }); // prettier-ignore
    const t = buildTopology(p.config, undefined, 'en', { looks });
    expect(t.nodes.map((n) => n.light?.state)).toEqual(['partly', 'up', 'down']);
    delete p.servers!['3'];
    for (const f of Object.values(p.servers!)) f.live.online = null;
    expect(looksOf(p)!.lights['server-3']).toBe('unread');
  });

  it('follow the health of Ceph', () => {
    const p = imported();
    p.config.storage.primary = 'ceph';
    const say = (health: string) => {
      for (const f of Object.values(p.servers!)) f.live.cephHealth = health;
      return looksOf(p)!.lights.ceph;
    };
    expect(['HEALTH_OK', 'HEALTH_WARN', 'HEALTH_ERR'].map(say)).toEqual(['up', 'partly', 'down']);
  });

  it('are not in the saved picture', () => {
    const p = imported();
    const t = buildTopology(p.config, undefined, 'en', { looks: looksOf(p) });
    expect(topologySvg(t, 'x')).not.toMatch(/#10b981|cable-flow|<animate/);
  });
});

describe('cables with round corners', () => {
  it('begin and end where they did', () => {
    expect(softPath('M10 20 V60 H100 V200')).toBe(
      'M10 20 L10 53 Q10 60 17 60 L93 60 Q100 60 100 67 L100 200',
    );
    expect(softPath('M10 20 H50')).toBe('M10 20 L50 20');
  });

  it('are as round as a short step allows, and go straight on where nothing turns', () => {
    expect(softPath('M0 0 V4 H100')).toBe('M0 0 L0 2 Q0 4 2 4 L100 4');
    expect(softPath('M0 0 V10 V20')).toBe('M0 0 L0 10 L0 20');
    expect(softPath('M0 0 H9 M5 0 V8')).toBe('M0 0 L9 0 M5 0 L5 8');
  });

  it('know every way the drawing goes', () => {
    for (const c of samples)
      for (const width of [380, 900])
        for (const e of buildTopology(c, undefined, 'en', { width }).edges) {
          expect(e.d).toMatch(/^[MHV\d\s.-]+$/);
          expect(softPath(e.d)).not.toMatch(/NaN|undefined/);
        }
  });
});

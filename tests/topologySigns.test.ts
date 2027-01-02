// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildTopology } from '../src/engine/topology.ts';
import {
  findingSigns,
  liveState,
  signSpots,
  targetOf,
  type PlacedSign,
} from '../src/engine/topologySigns.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig, nodes } from './helpers.ts';

const imported = () => {
  const r = importCluster(fakeCluster(), createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const facts = (servers: Record<string, ServerFacts>, n: number) => servers[String(n)]!;
const spotsOf = (config: ProjectConfig, signs: PlacedSign[], width = 900) => {
  const topo = buildTopology(config, planNetwork(config), 'en', { width });
  return { topo, spots: signSpots(topo, signs, config) };
};

describe('the setting behind a part', () => {
  it('exists for every box, server and lane, as a field of the design', () => {
    const fields = readFileSync('src/engine/searchFields.ts', 'utf8');
    const configs = [
      ...SAMPLES.map((s) => s.build().config),
      cleanConfig(nodes(9)),
      cleanConfig({ backup: { solution: 'none' } }),
      cleanConfig({ backup: { solution: 'veeam' } }),
      cleanConfig({ backup: { solution: 'other' } }),
      cleanConfig(nodes(2)),
    ];
    for (const c of configs) {
      const t = buildTopology(c, planNetwork(c), 'en', { width: 900 });
      const ids = [...t.boxes.filter((b) => b.h > 0), ...t.nodes, ...t.lanes].map((x) => x.id);
      for (const id of ids) {
        const target = targetOf(id, c);
        expect(target, id).not.toBeNull();
        expect(fields, id).toContain(`'${target!.field}'`);
      }
    }
  });
});

describe('findings on the drawing', () => {
  it('are on the part they are about, and counted when there is none', () => {
    const c = cleanConfig({
      network: {
        nicGroups: [{ count: 2, speed: '1G', rdma: false }],
        switch: { redundantSwitches: false },
      },
      backup: { solution: 'none' },
    });
    const topo = buildTopology(c, planNetwork(c), 'en', { width: 900 });
    const { findings } = evaluate(c);
    const r = findingSigns(findings, c, topo);
    const open = findings.filter((f) => f.status === 'open' && f.severity !== 'info');
    expect(r.total).toBe(open.length);
    expect(r.shown).toBeGreaterThan(2);
    const spots = signSpots(topo, r.signs, c);
    const keys = spots.map((s) => s.key);
    expect(keys.some((k) => k.startsWith('switch0-'))).toBe(true);
    expect(keys.some((k) => k.startsWith('no-backup-'))).toBe(true);
    expect(keys.some((k) => k.startsWith('lane-'))).toBe(true);
    // A tip is no warning, an accepted risk neither.
    const quiet = findings.map((f) => ({ ...f, status: 'accepted' as const }));
    expect(findingSigns(quiet, c, topo)).toEqual({ signs: [], shown: 0, total: 0 });
  });

  it('mark what is missing or risky, which is never red without a simulated failure', () => {
    const cases: [ProjectConfig, string][] = [
      [cleanConfig(nodes(2)), 'qdevice'],
      [cleanConfig({ backup: { solution: 'none' } }), 'no-backup'],
      [cleanConfig({ backup: { pbsPlacement: 'vm' } }), 'pbs'],
      [cleanConfig(nodes(2)), 'ceph'],
    ];
    for (const [c, id] of cases) {
      const topo = buildTopology(c, planNetwork(c), 'en', { width: 900 });
      const red = [...topo.boxes, ...topo.edges, ...topo.lanes, ...topo.nodes];
      expect(red.filter((x) => x.failed || x.tone === 'danger')).toEqual([]);
      const { signs } = findingSigns(evaluate(c).findings, c, topo);
      expect(
        signSpots(topo, signs, c).some((s) => s.key.startsWith(`${id}-`)),
        id,
      ).toBe(true);
    }
  });

  it('stay inside the drawing, one of each kind on a part', () => {
    for (const s of SAMPLES)
      for (const width of [380, 900]) {
        const c = s.build().config;
        const topo = buildTopology(c, planNetwork(c), 'en', { width });
        const { signs } = findingSigns(evaluate(c).findings, c, topo);
        const spots = signSpots(topo, signs, c);
        expect(new Set(spots.map((x) => x.key)).size).toBe(spots.length);
        for (const x of spots) {
          expect(x.x).toBeGreaterThan(8);
          expect(x.x).toBeLessThan(topo.width - 4);
          expect(x.y).toBeGreaterThan(8);
          expect(x.y).toBeLessThan(topo.height);
        }
      }
  });
});

describe('what was down at the last read', () => {
  const state = (p: ReturnType<typeof imported>) =>
    liveState(p.config, planNetwork(p.config), p.servers!);

  it('is nothing when all is up, and says when that was', () => {
    const p = imported();
    const live = state(p)!;
    expect(live.signs).toEqual([]);
    expect(live.unread).toEqual([]);
    expect(Date.parse(live.readAt)).toBeGreaterThan(0);
  });

  it('is a server the others do not see, without its old links', () => {
    const p = imported();
    for (const f of Object.values(p.servers!)) f.live.online = ['pve1', 'pve2'];
    const third = facts(p.servers!, 3);
    third.live.ifaces = third.live.ifaces.map((i) => ({ ...i, up: false }));
    const live = state(p)!;
    expect([live.servers, live.links]).toEqual([1, 0]);
    const { spots } = spotsOf(p.config, live.signs);
    expect(spots).toHaveLength(1);
    expect(spots[0]).toMatchObject({ key: 'node3-down', kind: 'down', texts: ['pve3 is down'] });
  });

  it('is a port of a bond, a whole link, and a storage', () => {
    const p = imported();
    const plan = planNetwork(p.config);
    const bond = plan.links.find((l) => l.kind === 'bond')!;
    const nic = plan.links.find((l) => l.kind !== 'bond' && !l.purposes.includes('unused'))!;
    const one = facts(p.servers!, 1).live;
    const member = one.ifaces.find((i) => i.master === bond.name && i.kind === 'nic')!;
    member.up = false;
    one.ifaces.find((i) => i.name === nic.name)!.up = false;
    const live = state(p)!;
    const texts = live.signs.map((s) => s.text);
    expect(texts).toContain(`pve1: only 1 of 2 ports of ${bond.name} are up`);
    expect(texts).toContain(`pve1: ${nic.name} is down`);
    expect(live.links).toBe(2);
    const { topo, spots } = spotsOf(p.config, live.signs);
    const port = topo.nodes[0]!.ports.find((x) => x.label === nic.name)!;
    expect(spots.some((s) => s.x === port.x && s.texts[0] === `pve1: ${nic.name} is down`)).toBe(
      true,
    );
  });

  it('does not count before the servers run, nor from an outdated read', () => {
    const p = imported();
    const planned = structuredClone(p);
    delete planned.config.meta.running;
    for (const f of Object.values(planned.servers!)) {
      f.cluster = null;
      f.live.ifaces = f.live.ifaces.map((i) => ({ ...i, up: false }));
    }
    expect(state(planned)).toBeNull();
    for (const f of Object.values(p.servers!)) f.outdated = true;
    expect(state(p)).toBeNull();
  });

  it('names servers no read tells about', () => {
    const p = imported();
    delete p.servers!['3'];
    for (const f of Object.values(p.servers!)) f.live.online = null;
    expect(state(p)!.unread).toEqual(['pve3']);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/engine/collector.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { portsInUse, switchFaces } from '../src/engine/switchFaces.ts';
import { exportTopologySvg } from '../src/engine/topologySvg.ts';
import { switchId } from '../src/model/switches.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { portKey, portStates, stateOfAll, type PortState } from '../src/engine/portStates.ts';
import { switchCabling, uplinksOf } from '../src/engine/switchFailure.ts';
import { liveState } from '../src/engine/topologySigns.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import {
  isWithoutCable,
  noCableWithoutRow,
  portRef,
  withCablesSeen,
  withoutCable,
} from '../src/model/noCable.ts';
import { renumberServers, withoutGoneServers } from '../src/model/serverOrder.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

type Reads = Record<string, ServerFacts>;
const raw = fakeCluster();
const imported = (() => {
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  return { ...r.project.config, meta: { ...r.project.config.meta, running: true } };
})();
const reads = (): Reads =>
  Object.fromEntries(raw.map((s, i) => [String(i + 1), factsOf(s as never)]));
const plan = planNetwork(imported);
/** A link of server 2 with a port on it, and that port without a link. */
const link = uplinksOf(planForNode(imported, 2, plan)).at(-1)!;
const port = link.members.at(-1)!;
const dark = (): Reads => {
  const all = reads();
  for (const i of all['2']!.live.ifaces) if (i.name === port.name) i.up = false;
  return all;
};
const said = withoutCable(imported, 2, port.ref, true);

describe('a port without a cable, on purpose', () => {
  it('is kept by server, and leaves nothing behind when it is taken back', () => {
    expect(said.network.noCable).toEqual({ '2': [port.ref] });
    expect(isWithoutCable(said, 2, port.ref)).toBe(true);
    expect(isWithoutCable(said, 1, port.ref)).toBe(false);
    expect(portRef(said, 2, port.name)).toBe(port.ref);
    expect(withoutCable(said, 2, port.ref, false)).toEqual(imported);
  });

  it('ends with a read that finds a link, of that server only', () => {
    expect(withCablesSeen(said, 2, dark()['2']!)).toBe(said);
    expect(withCablesSeen(said, 1, reads()['1']!)).toBe(said);
    expect(withCablesSeen(said, 2, reads()['2']!)).toEqual(imported);
  });

  it('goes with its server and with its row of ports', () => {
    expect(renumberServers(said, [2, 1, 3]).network.noCable).toEqual({ '1': [port.ref] });
    const smaller = structuredClone(withoutCable(imported, 3, '0.0', true));
    smaller.cluster.nodeCount = 2;
    expect(withoutGoneServers(smaller).network.noCable).toEqual({});
    const rows = withoutCable(withoutCable(cleanConfig(), 1, '0.1', true), 1, '1.0', true);
    expect(noCableWithoutRow(rows, 0)).toEqual({ '1': ['0.0'] });
  });

  it('is no edit of a cluster that runs', () => {
    const store = createProjectStore();
    store.setState({ config: imported, servers: dark() });
    store.getState().setNoCable(2, port.ref, true);
    expect(store.getState().config.network.noCable).toEqual({ '2': [port.ref] });
    expect(store.getState().asRuns).toBeUndefined();
    store.getState().storeServer(2, reads()['2']!);
    expect(store.getState().config.network.noCable).toBeUndefined();
  });
});

describe('what it changes', () => {
  it('is no fault in the drawing, but still marked there', () => {
    const before = liveState(imported, plan, dark())!;
    expect(before.links).toBe(1);
    const after = liveState(said, plan, dark())!;
    expect(after.links).toBe(0);
    expect(after.signs.filter((s) => s.kind === 'noCable')).toHaveLength(1);
    // With a link it is watched as before, whatever was said.
    expect(liveState(said, plan, reads())!.signs.some((s) => s.kind === 'noCable')).toBe(false);
  });

  it('is no difference to the design', () => {
    const lines = (c: ProjectConfig) =>
      verifyServers(c, plan, dark()).servers.find((s) => s.node.index === 2)!.lines;
    const told = lines(imported).find((l) => l.noLink)!;
    expect(told).toMatchObject({ state: 'fail', noLink: [port.name] });
    expect(lines(said).some((l) => l.noLink)).toBe(false);
    expect(lines(said).find((l) => l.text.includes('on purpose'))!.state).toBe('pass');
  });

  it('is no second way when a switch fails', () => {
    const c = cleanConfig();
    const own = planNetwork(c);
    const cabling = switchCabling(c, own);
    const bond = own.links.find((l) => l.kind === 'bond' && new Set(cabling[l.name]).size === 2)!;
    const [a, b] = cabling[bond.name]!;
    const fails = (config: ProjectConfig, index: number) =>
      simulateFailure(config, own, { kind: 'switch', index });
    expect(fails(c, a!).verdict).not.toBe('outage');
    // The port on the other switch has no cable.
    const alone = withoutCable(c, 1, bond.members[1]!.ref, true);
    const sim = fails(alone, a!);
    expect(sim.verdict).toBe('outage');
    expect(sim.effects[0]).toMatchObject({ severity: 'critical' });
    expect(sim.effects[0]!.text).toContain(bond.name);
    // The failure of that other switch takes nothing more.
    const plain = (x: ReturnType<typeof fails>) => ({ ...x, effects: x.effects.map((e) => ({ ...e, text: e.text.replace(/ \(.*?\) runs on/, ' runs on') })) }); // prettier-ignore
    expect(plain(fails(alone, b!))).toEqual(fails(c, b!));
    // What has only one cable left there has no pair that gets thinner.
    expect(fails(alone, b!).effects.map((e) => e.text).join()).toContain(`${bond.name} (pve2, pve3) runs on 1 of 2`); // prettier-ignore
  });
});

describe('the switches and the documents', () => {
  const c = cleanConfig();
  const own = planNetwork(c);
  const cabling = switchCabling(c, own);
  const [first] = uplinksOf(own);
  const at = cabling[first!.name]![0]!;
  const alone = withoutCable(c, 1, first!.members[0]!.ref, true);
  const key = `server-1/${first!.members[0]!.ref}`;
  const faceOf = (config: ProjectConfig) =>
    switchFaces(config, own, {}, 'en', true).find((f) => f.id === switchId(at))!;

  it('leave its port free, and every other cable where it is', () => {
    const [before, after] = [faceOf(c), faceOf(alone)];
    expect(after.ports).toHaveLength(before.ports.length);
    expect(after.noCable.map((x) => x.key)).toEqual([key]);
    expect(after.cables.some((x) => x.key === key)).toBe(false);
    const places = (f: typeof before) => f.ports.map((p) => p.cable?.key ?? null);
    expect(places(after)).toEqual(places(before).map((k) => (k === key ? null : k)));
    expect(portsInUse(after)).toBe(portsInUse(before) - 1);
  });

  it('give the port to a cable that found none', () => {
    const tight = (config: ProjectConfig): ProjectConfig => ({
      ...config,
      backup: { ...config.backup, solution: 'none' },
      switchFaces: {
        faces: { [switchId(at)]: { groups: [{ count: 1, speed: '10G', name: '' }] } },
      } as never,
    });
    expect(faceOf(tight(c)).homeless.length).toBeGreaterThan(0);
    const [one] = faceOf(tight(c)).ports;
    const [node, ref] = one!.cable!.key.replace('server-', '').split('/') as [string, string];
    const freed = faceOf(tight(withoutCable(c, Number(node), ref, true)));
    expect(freed.ports[0]!.cable).not.toBeNull();
    expect(freed.ports[0]!.cable!.key).not.toBe(one!.cable!.key);
  });

  it('count one cable less, and say so at the port', () => {
    const cables = (config: ProjectConfig) =>
      cableRuns(config, own)
        .filter((r) => r.use === 'server')
        .reduce((n, r) => n + r.count, 0);
    expect(cables(alone)).toBe(cables(c) - 1);
    const text = ({ report, ...config }: ProjectConfig) => {
      const full = { ...config, report: { ...report, level: 'full' as const } };
      return JSON.stringify(
        buildReport({ config: full, riskAcceptances: {}, checklistState: {}, servers: {} }).report,
      );
    };
    expect(text(c)).not.toContain('no cable, on purpose');
    expect(text(alone)).toContain('no cable, on purpose');
  });

  it('mark it in the saved drawing', () => {
    const svg = (config: ProjectConfig) => exportTopologySvg(config, plan, 'en', dark());
    expect(svg(imported)).not.toContain('no cable, on purpose');
    expect(svg(said)).toContain('no cable, on purpose');
  });
});

describe('whether the ports have a link', () => {
  it('is said for each port that carries something', () => {
    const { states, looks } = portStates(imported, plan, dark())!;
    expect(looks).toEqual([expect.objectContaining({ node: 2, names: [port.name] })]);
    expect(states.get(portKey(2, looks[0]!.refs[0]!))).toBe('down');
    const then = portStates(said, plan, dark())!;
    expect(then.looks).toEqual([]);
    expect(then.states.get(portKey(2, looks[0]!.refs[0]!))).toBe('noCable');
    // A free port without one is no matter.
    const own = planForNode(imported, 1, plan);
    const used = own.links.filter((l) => !l.purposes.includes('unused')).flatMap((l) => l.members);
    for (const m of used) expect(states.has(portKey(1, m.ref))).toBe(true);
  });

  it('is not known without a read, or of a server that was not read', () => {
    expect(portStates(imported, plan, {})).toBeNull();
    const { '1': one } = reads();
    const { states, looks } = portStates(imported, plan, { '1': one! })!;
    expect(new Set([...states].flatMap(([k, s]) => (k.startsWith('2/') ? [s] : [])))).toEqual(new Set(['unread'])); // prettier-ignore
    expect(looks).toEqual([]);
  });

  it('of servers in one picture names the one it is about', () => {
    const nodes = ['a', 'b', 'c'].map((hostname, i) => ({ index: i + 1, hostname }));
    const of = (...all: PortState[]) => stateOfAll(new Map(all.map((s, i) => [portKey(i + 1, '0.0'), s])), nodes, '0.0'); // prettier-ignore
    expect(of('up', 'up', 'up')).toEqual({ state: 'up', hosts: '' });
    expect(of('up', 'down', 'up')).toEqual({ state: 'down', hosts: 'b' });
    expect(of('down', 'noCable', 'down')).toEqual({ state: 'down', hosts: 'a, c' });
    expect(of('down', 'down', 'down')).toEqual({ state: 'down', hosts: '' });
    expect(stateOfAll(new Map(), nodes, '0.0')).toBeNull();
  });
});

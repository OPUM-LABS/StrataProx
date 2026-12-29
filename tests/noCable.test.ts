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
import { networkTable } from '../src/engine/networkTable.ts';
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
    expect(fails(alone, b!)).toEqual(fails(c, b!));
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

describe('the networks as a table', () => {
  it('has a row for each network, and says where there is no link', () => {
    const t = networkTable(imported, plan, dark())!;
    expect(t.columns.map((c) => c.servers.length)).toEqual([1, 1, 1]);
    for (const r of t.rows) expect(r.cells).toHaveLength(3);
    expect(new Set(t.rows.map((r) => r.key)).size).toBe(t.rows.length);
    expect(t.looks).toEqual([expect.objectContaining({ node: 2, ports: [port.name] })]);
    expect(networkTable(said, plan, dark())!.looks).toEqual([]);
    // Every port of a server stands in it once.
    const own = planForNode(imported, 1, plan);
    const ports = t.rows.flatMap((r) => r.cells[0]!.flatMap((l) => l.ports.map((p) => p.name)));
    expect(ports.sort()).toEqual(own.nics.map((n) => n.name).sort());
  });

  it('says nothing without a read, and marks a server that was not read', () => {
    expect(networkTable(imported, plan, {})).toBeNull();
    const { '1': one } = reads();
    const t = networkTable(imported, plan, { '1': one! })!;
    expect(t.columns.map((c) => c.unread)).toEqual([false, true, true]);
    expect(t.looks).toEqual([]);
  });

  it('puts servers that are alike into one column when there are many', () => {
    const many = structuredClone(imported);
    many.cluster.nodeCount = 6;
    delete many.network.nodePorts;
    delete many.network.nodeNicNames;
    const own = planNetwork(many);
    const facts = reads()['1']!;
    const all = Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((n) => [String(n), structuredClone(facts)]),
    );
    expect(networkTable(many, own, all)!.columns.map((c) => c.servers.length)).toEqual([6]);
    const first = own.links.find((l) => !l.purposes.includes('unused'))!.members[0]!.name;
    for (const i of all['4']!.live.ifaces) if (i.name === first) i.up = false;
    expect(networkTable(many, own, all)!.columns.map((c) => c.servers.length)).toEqual([5, 1]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { healthLines } from '../src/engine/changeChecks.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { withNetworkWay } from '../src/engine/networkWays.ts';
import { portGroups } from '../src/engine/portList.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withCablesTo, withServerPortOn } from '../src/engine/serverCabling.ts';
import { serverLoss } from '../src/engine/serverLoss.ts';
import { switchCabling } from '../src/engine/switchFailure.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { changedKeys } from '../src/engine/whatChanged.ts';
import { groupActivity } from '../src/lib/activityGroups.ts';
import { fillBlanks, valuesOf } from '../src/lib/blanks.ts';
import { fitList } from '../src/lib/fitText.ts';
import { customerOfProject, withPaperCustomer } from '../src/lib/paperCustomer.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { serversJack, withOwnJack, withServersJack, withSwitchJack } from '../src/model/jacks.ts';
import { configForNode } from '../src/model/nicNames.ts';
import { withoutCable } from '../src/model/noCable.ts';
import { withSwitchOwned } from '../src/model/order.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import type { ActivityItem } from '../src/lib/serviceTypes.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What the twentieth round of testers found, most of it where servers or switches differ. */

/** pve1 and pve2 alike, pve3 with 25 GbE, pve4 with RJ45 for 10 GbE; two switches with SFP+. */
function four(b: 'sfp' | 'rj45' = 'sfp'): ProjectConfig {
  let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
  c.cluster.nodeCount = 4;
  c.storage.primary = 'ceph';
  c.backup.dualUplink = true;
  c.network.router = { kind: 'firewall', place: 'device', pair: false, bothSwitches: true, guests: [] }; // prettier-ignore
  c.network.nicGroups = [{ count: 4, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
  c.network.nodePorts = {
    '3': { nicGroups: [{ count: 2, speed: '1G' }, { count: 2, speed: '25G' }] }, // prettier-ignore
    '4': { nicGroups: [{ count: 4, speed: '1G' }, { count: 2, speed: '10G' }] }, // prettier-ignore
  };
  const groups = [{ count: 24, speed: '1G' as const, name: '' }, { count: 16, speed: '10G' as const, name: '' }]; // prettier-ignore
  c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
  c = withOwnJack(withServersJack(c, 'sfp'), [4], 'rj45');
  c = withSwitchJack(withSwitchJack(c, ['0'], 'sfp'), ['1'], b);
  return withNetworkWay(c, 'switched') ?? c;
}
const cabling = (c: ProjectConfig, node: number) =>
  switchCabling(c, planForNode(c, node, planNetwork(c)), node);
/** Both Corosync cables of pve3 in Switch A. */
function bothRingsInA(): ProjectConfig {
  const c = four();
  const p = planForNode(c, 3, planNetwork(c));
  return p.assignments
    .filter((a) => /^corosync/.test(a.role))
    .map((a) => p.links.find((l) => l.name === a.link)!.members[0]!.ref)
    .reduce((x, ref) => withServerPortOn(x, 3, ref, 0), c);
}

describe('servers that differ', () => {
  it('are judged by their own ports when a switch fails', () => {
    const c = bothRingsInA();
    const at = (index: number) => simulateFailure(c, planNetwork(c), { kind: 'switch', index });
    const a = at(0);
    // HA restarts the one that is cut off; without HA its guests stand still.
    expect(a.verdict).toBe('restart');
    expect(a.effects.map((e) => e.text).join()).toContain('pve3: Corosync has no link left');
    expect(a.effects.map((e) => e.text).join()).not.toContain('Corosync keeps quorum');
    expect(a.lost.cutOff).toContainEqual({ node: 3, why: 'quorum' });
    // The other way round only those are named that lose it.
    const b = at(1).effects.map((e) => e.text).join('\n'); // prettier-ignore
    expect(b).toMatch(/Without nic3 \(pve1, pve2, pve4\), web UI/);
  });

  it('are named in the finding, with their own ports', () => {
    const f = evaluate(bothRingsInA()).findings.find((x) => x.ruleId === 'spof.single-uplink')!;
    expect(f.title).toMatch(/nic\d on pve3 \(Corosync\)/);
    expect(f.title).not.toContain('pve1');
  });

  it('have sockets of their own, and keep them', () => {
    const c = four();
    const jacks = (x: ProjectConfig) => [1, 3, 4].map((n) => serversJack(configForNode(x, n)));
    expect(jacks(c)).toEqual(['sfp', 'sfp', 'rj45']);
    expect(jacks(withServersJack(c, 'rj45'))).toEqual(['rj45', 'rj45', 'rj45']);
    // Said of the others: a server without such a port has no answer of its own.
    expect(withServersJack(c, 'rj45').network.nodePorts!['3']!.jack).toBeUndefined();
    expect(jacks(withOwnJack(c, [4], 'sfp'))).toEqual(['sfp', 'sfp', 'sfp']);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
  });

  it('move only their own cables', () => {
    const c = four();
    const all = (x: ProjectConfig) =>
      [1, 2, 3, 4].map((n) => JSON.stringify(Object.entries(cabling(x, n)).sort()));
    const was = all(c);
    // nic3 of all of them goes to Switch B.
    const own = all(withCablesTo(c, [4], [{ ref: '0.3' }], [0]));
    expect(own.slice(0, 3)).toEqual(was.slice(0, 3));
    expect(own[3]).not.toBe(was[3]);
    const shared = all(withCablesTo(c, null, [{ ref: '0.3' }], [0]));
    expect(shared.slice(2)).toEqual(was.slice(2));
    expect(shared[0]).not.toBe(was[0]);
  });

  it('are asked only for bonds they have', () => {
    const plan = buildDeploymentPlan(four(), planNetwork(four()), 'en');
    const bonds = plan.perNode.map((steps) => steps.find((s) => s.id === 'network.bonds')?.commands ?? ''); // prettier-ignore
    expect(bonds[2]!.split('\n')).toHaveLength(1);
    expect(bonds[0]!.split('\n').length).toBeGreaterThan(1);
  });

  it('with SFP28 at SFP+ get a warning and the cables for it, not a dead end', () => {
    const c = four();
    const ids = evaluate(c).findings.filter((f) => f.status === 'open').map((f) => f.ruleId); // prettier-ignore
    expect(switchFaces(c, planNetwork(c)).flatMap((f) => f.homeless).filter((k) => k.speed === '25G')).toEqual([]); // prettier-ignore
    expect(ids).toContain('network.slow-switch-ports');
    const list = billOfMaterials(c, planNetwork(c), 'en').map((l) => l.item).join('\n'); // prettier-ignore
    expect(list).not.toContain('DAC cable SFP28');
  });
});

describe('switches that differ', () => {
  const lines = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c), 'en').filter((l) => l.group === 'network'); // prettier-ignore
  it('are two lines of the order list, and one of them can be there already', () => {
    const both = lines(four('rj45')).filter((l) => /^switch/.test(l.id));
    expect(both.map((l) => [l.count, l.there])).toEqual([[1, false], [1, false]]); // prettier-ignore
    expect(both[0]!.reason).toContain('Switch A');
    expect(both[1]!.reason).toContain('16 × 10 GbE RJ45');
    const mine = lines(withSwitchOwned(four('rj45'), 0, true)).filter((l) => /^switch/.test(l.id));
    expect(mine.map((l) => l.there)).toEqual([true, false]);
    expect(lines(four()).filter((l) => /^switch/.test(l.id))).toHaveLength(1);
  });

  it('give each cable of a firewall or backup server the plug of its own switch', () => {
    const c = four('rj45');
    const reasons = (item: RegExp) => billOfMaterials(c, planNetwork(c), 'en').filter((l) => item.test(l.item)).map((l) => l.reason).join(); // prettier-ignore
    expect(reasons(/^DAC cable SFP\+/)).toMatch(/1 × firewall/);
    expect(reasons(/Cat 6A/)).toMatch(/1 × firewall/);
  });

  it('can be ordered with the sockets of the servers', () => {
    let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
    c.network.nicGroups = [{ count: 4, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
    const groups = [{ count: 24, speed: '1G' as const, name: '' }, { count: 8, speed: '10G' as const, name: '' }]; // prettier-ignore
    c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
    c = withSwitchJack(withSwitchJack(withServersJack(c, 'sfp'), ['0'], 'sfp'), ['1'], 'rj45');
    c = withNetworkWay(c, 'switched')!;
    const ways = (x: ProjectConfig) => {
      const f = evaluate(x).findings.find((y) => y.ruleId === 'network.switch-ports')!;
      return fixesFor({ ...createDefaultProject(), config: x }, f, 'en').map((y) => y.id);
    };
    expect(ways(c)).toEqual(['switchSockets', 'serverModules']);
    // Not where it is there already.
    expect(ways(withSwitchOwned(c, 1, true))).toEqual(['serverModules']);
  });
});

describe('the list of the ports', () => {
  it('says so when half of a bond is down, and which slots have a module', () => {
    const c = four();
    const plan = planNetwork(c);
    const lost = simulateFailure(c, plan, { kind: 'switch', index: 0 }).lost;
    const [first] = portGroups(c, 'en', plan, lost);
    const bond = first!.lines.find((l) => l.names.length === 2 && !l.free)!;
    expect([bond.lost, bond.part]).toEqual([false, 1]);
    expect(portGroups(c, 'en', plan)[0]!.lines.every((l) => l.part === 0)).toBe(true);
  });
  it('leaves out one cable where somebody wants it', () => {
    const c = withoutCable(four(), 1, '1.1', true);
    const line = portGroups(c, 'en')[0]!.lines.find((l) => l.warning === 'nic5 without a cable');
    expect(line).toBeDefined();
  });
});

function read() {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
}

describe('after a dead server', () => {
  it('takes several disks at once, but none to keep', () => {
    const line = 'ceph-volume lvm zap /dev/<CEPH-DISK> --destroy';
    const keep = [{ name: 'sdc', serial: '', label: 'sdc' }];
    const fill = (d: string) => fillBlanks(line, { 'CEPH-DISK': d }, keep).split('\n');
    expect(fill('nvme0n1 nvme1n1, nvme2n1')).toHaveLength(3);
    expect(fill('nvme0n1 sdc')).toEqual([line]);
    expect(valuesOf('CEPH-DISK', 'nvme0n1 nvme0n1')).toEqual(['nvme0n1']);
  });

  it('says which disks of the plan are not in Ceph', () => {
    const p = read();
    const servers = structuredClone(p.servers);
    const osds = Object.values(servers).find((f) => f.cephCluster?.osds)?.cephCluster?.osds;
    const texts = () => healthLines(p.config, servers, 'en', { daily: true }).filter((l) => l.help === 'osdsMissing').map((l) => l.host); // prettier-ignore
    if (!osds) return expect(texts()).toEqual([]);
    expect(texts()).toEqual([]);
    for (const f of Object.values(servers))
      if (f.cephCluster?.osds) f.cephCluster.osds = f.cephCluster.osds.filter((o) => o.host !== 'pve2'); // prettier-ignore
    expect(texts()).toEqual(['pve2']);
  });

  it('names who was switched off as well', () => {
    const p = read();
    const guest = { id: 9, name: 'old', node: 'pve1', type: 'qemu', running: false } as never;
    expect(serverLoss(p.config, [], [guest]).off.map((g) => g.name)).toEqual(['old']);
  });

  it('shows storages on its own disks as gone', () => {
    const c = createDefaultConfig();
    c.storage.extra = [{ id: 'archive', kind: 'local-zfs', fileProtocol: 'nfs', blockProtocol: 'iscsi', sanPortSpeed: '32G', multipathPaths: 2, content: ['images'], room: 'a', addresses: [], nodes: [1] }]; // prettier-ignore
    const failed = (node: number) =>
      buildTopology(c, planNetwork(c), 'en', { failure: { kind: 'server', node } }).boxes.find((b) => b.title.includes('archive'))?.failed; // prettier-ignore
    expect([failed(1), failed(2)]).toEqual([true, undefined]);
  });
});

describe('small ones', () => {
  it('a server that is asked again and again is one line in the bell, or none while it is out', () => {
    const item = (id: string, end: string, state: 'failed' | 'done') =>
      ({ id, kind: 'read', state, server: 's1', name: 'x', start: end, end }) as unknown as ActivityItem; // prettier-ignore
    const project = { id: 'p', connections: new Set(['s1']) };
    const tries = [item('a', '2026-12-31T10:00:00Z', 'failed'), item('b', '2026-12-31T10:01:00Z', 'failed')]; // prettier-ignore
    expect(groupActivity(tries, project).finished.map((i) => i.id)).toEqual(['b']);
    expect(groupActivity(tries, project, new Set(), 's1').finished).toEqual([]);
    const back = [...tries, item('c', '2026-12-31T10:02:00Z', 'done')];
    expect(groupActivity(back, project).finished.map((i) => i.id)).toEqual(['c']);
  });

  it('the sum of the guests is no edit', () => {
    const [a, b] = [createDefaultProject(), createDefaultProject()];
    for (const p of [a, b]) p.config.cluster.compute.loadFrom = 'guests';
    b.config.cluster.compute.plannedVcpu = 99;
    expect(changedKeys(a, b)).toEqual([]);
    b.config.cluster.compute.loadFrom = 'own' as never;
    expect(changedKeys(a, b).length).toBeGreaterThan(0);
  });

  it('a paper says whom it is for, unless somebody wrote it', () => {
    const access = { customers: [{ id: 'c1', name: 'Example Ltd' }], projects: { p: { right: 'edit', customer: 'c1', number: '100-1', open: [] } }, known: true } as never; // prettier-ignore
    expect(customerOfProject('p', access)).toBe('Example Ltd (100-1)');
    expect(customerOfProject('other', access)).toBe('');
    const project = createDefaultProject();
    expect(withPaperCustomer(project, 'Example Ltd').config.report.customer).toBe('Example Ltd');
    project.config.report.customer = 'Somebody';
    expect(withPaperCustomer(project, 'Example Ltd').config.report.customer).toBe('Somebody');
  });

  it('the drawing has whole words, and says how many more there are', () => {
    expect(fitList('VMs, Ceph, migration, Replication', 60, 6)).toBe('VMs +3');
    expect(fitList('VMs, Ceph', 60, 6)).toBe('VMs, Ceph');
    expect(fitList('management', 36, 6)).toBe('manag…');
  });
});

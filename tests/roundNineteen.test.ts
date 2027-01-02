// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { healthLines, notAsPlanned, provenSteps } from '../src/engine/changeChecks.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { knownDead, livedOn } from '../src/engine/deadServer.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withAsOne } from '../src/engine/haveAnswers.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { suggestedServer } from '../src/engine/computeSizing.ts';
import { openItems } from '../src/engine/openItems.ts';
import { ownsSwitch, withSwitchOwned } from '../src/model/order.ts';
import { networkWays, withNetworkWay } from '../src/engine/networkWays.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { failuresThatStop } from '../src/engine/failoverTests.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { liveGuests } from '../src/engine/guestCompare.ts';
import { portGroups } from '../src/engine/portList.ts';
import { testCopies } from '../src/engine/testCopy.ts';
import type { CheckLine } from '../src/engine/verifyServers.ts';
import { troubleNotice } from '../src/lib/notices.ts';
import { blanksIn } from '../src/lib/blanks.ts';
import { lineGo } from '../src/lib/lineHelpGo.ts';
import { operationOf } from '../src/lib/operation.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { withServersJack, withSwitchJack } from '../src/model/jacks.ts';
import { withoutCable } from '../src/model/noCable.ts';
import {
  ChangeSchema,
  MoveSchema,
  type Move,
  type ProjectConfig,
  type ProjectData,
} from '../src/model/schema.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { fakeCluster } from './clusterFixture.ts';

const READ = '2026-12-31T10:00:00.000Z';
const DIED = Date.parse('2026-12-31T12:00:00Z');
const NOW = Date.parse('2026-12-31T14:00:00Z');

function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  delete p.asRuns;
  p.config.meta.running = true;
  for (const f of Object.values(p.servers)) f.collectedAt = READ;
  return p;
}
/** What the others tell once pve2 is dead, and once somebody has done something about it. */
function later(p: ProjectData, edit: (f: ProjectData['servers'][string]) => void = () => {}) {
  const servers = structuredClone(p.servers);
  for (const [key, f] of Object.entries(servers)) {
    if (f.host === 'pve2') continue;
    f.collectedAt = new Date(DIED + Number(key) * 1000 + 120_000).toISOString();
    f.live.online = ['pve1', 'pve3'];
    f.guests.list = (f.guests.list ?? []).map((g) => (g.node === 'pve2' ? { ...g, running: false } : g)); // prettier-ignore
    edit(f);
  }
  return servers;
}
function repair(p: ProjectData, servers = later(p)) {
  const change = ChangeSchema.parse({
    ...{ name: 'Replace pve2', startedAt: new Date(DIED + 60_000).toISOString() },
    ...{ before: p.config, guests: p.guests, repair: { kind: 'server', node: 2 } },
    known: knownDead(p.config, servers, 2),
  });
  return { change, plan: buildChangePlan(p.config, change, 'en', servers, undefined, p.guests) };
}

describe('a dead server', () => {
  const p = cluster();

  it('keeps its guests where one looks for them, though a read calls them off', () => {
    const alive = livedOn(p.config, p.servers, 2)!.map((g) => [g.id, g.running]);
    expect(alive.length).toBeGreaterThan(0);
    expect(livedOn(p.config, later(p), 2)!.map((g) => [g.id, g.running])).toEqual(alive);
    expect(livedOn(p.config, later(p), 1)!.every((g) => g.node === 'pve1')).toBe(true);
  });

  it('never asks for the failed disk of a ZFS pool where a disk is erased for Ceph', () => {
    const { plan } = repair(p);
    const zaps = plan.change.filter((s) => /ceph-volume lvm zap/.test(s.commands ?? ''));
    for (const s of zaps) {
      expect(blanksIn(s.commands!)).toEqual(['CEPH-DISK']);
      expect(s.commands!.indexOf('ceph-volume lvm list')).toBeLessThan(s.commands!.indexOf('zap'));
    }
    expect(zaps.length).toBe(p.config.storage.primary === 'ceph' ? 1 : 0);
  });

  it('counts the servers that are left, and names the one that is not', () => {
    const { change } = repair(p);
    const text = healthLines(p.config, later(p), 'en', { failed: change.repair }).map((l) => l.text).join(); // prettier-ignore
    expect(text).toContain('2 servers that are left are online; pve2 is missing');
    expect(text).not.toContain('All 2 servers');
  });

  it('is not repaired while it differs from the target in what only it had', () => {
    const { change } = repair(p);
    // Back in the cluster, but with less memory than it had.
    const servers = structuredClone(p.servers);
    for (const f of Object.values(servers)) f.collectedAt = new Date(NOW).toISOString();
    const other = notAsPlanned(change, p.config, servers, p.guests, 'en');
    servers['2']!.memGib = 64;
    const { mine, earlier } = notAsPlanned(change, p.config, servers, p.guests, 'en');
    const added = mine.filter((l) => !other.mine.some((x) => x.text === l.text));
    expect(added.filter((l) => l.text.startsWith('pve2: ')).length).toBeGreaterThan(0);
    expect(earlier.filter((l) => l.text.startsWith('pve2: '))).toEqual(other.earlier.filter((l) => l.text.startsWith('pve2: '))); // prettier-ignore
  });

  it('has its steps ticked by a read that proves them', () => {
    const { change, plan } = repair(p);
    const proven = (servers: ProjectData['servers']) =>
      provenSteps(plan, change, p.config, servers, () => false, NOW, 'en', p.guests);
    expect(proven(later(p)).join()).not.toContain('.leave');
    const out = proven(later(p, (f) => { if (f.cluster) f.cluster.nodes = ['pve1', 'pve3']; })); // prettier-ignore
    expect(out.join()).toContain('change.repair.pve2.leave');
  });

  it('opens with its name, or with its repair once that has begun', () => {
    const { change } = repair(p);
    const line = operationOf({ ...p, servers: later(p) }, NOW, 'en').health.find((l) => l.help === 'offline')!; // prettier-ignore
    expect(lineGo(line, p.config, undefined)).toEqual({ route: { view: 'trouble', node: 2 } });
    expect(lineGo(line, p.config, change)).toEqual({ route: { view: 'change' } });
    // Who is on no server any more is said on Home, not only when the change is finished.
    const gone = later(p, (f) => (f.guests.list = f.guests.list!.filter((g) => g.node !== 'pve2')));
    const lines = operationOf({ ...p, change, servers: gone }, NOW, 'en').health;
    expect(lines.filter((l) => l.help === 'guestGone').length).toBeGreaterThan(0);
  });
});

/** Three servers with 4 × 1 and 4 × 10 GbE, two switches with 24 × 1 GbE and so many fast ports. */
function two(fast: number, b: 'sfp' | 'rj45' = 'sfp'): ProjectConfig {
  let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
  c.network.nicGroups = [{ count: 4, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
  const groups = [{ count: 24, speed: '1G' as const, name: '' }, { count: fast, speed: '10G' as const, name: '' }]; // prettier-ignore
  c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
  c = withSwitchJack(withSwitchJack(withServersJack(c, 'sfp'), ['0'], 'sfp'), ['1'], b);
  return withNetworkWay(c, 'switched')!;
}
const found = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id && f.status === 'open'); // prettier-ignore
const solutions = (c: ProjectConfig, id: string) =>
  fixesFor({ ...createDefaultProject(), config: c }, found(c, id)!, 'en');

describe('a socket that does not fit', () => {
  it('is no lack of ports, and nobody is told to leave cables out for it', () => {
    const c = two(8, 'rj45');
    const f = found(c, 'network.switch-ports')!;
    expect(f.title).toContain('do not go into the sockets');
    expect(f.detail).toContain('Switch B has RJ45 left');
    expect(solutions(c, 'network.switch-ports').map((x) => x.id)).not.toContain('oneCable');
  });

  it('left out cables are named as what they are, and can be plugged in again', () => {
    let c = two(8);
    const before = evaluate(c).score;
    for (const f of switchFaces(c, planNetwork(c)).filter((x) => x.id === '1'))
      for (const k of f.cables.filter((x) => x.of === 'server' && x.speed === '10G'))
        c = withoutCable(c, k.row!.node, k.key.split('/')[1]!, true);
    // On all of them alike, so no server is named.
    expect(found(c, 'spof.single-uplink')!.title).toContain('bond0 (VMs)');
    expect(evaluate(c).score).toBeLessThan(before);
    const back = solutions(c, 'spof.single-uplink').find((x) => x.id === 'cablesBack')!;
    expect(back.config.network.noCable).toBeUndefined();
  });
});

describe('what is to run', () => {
  const move = (over: Partial<Move>) => MoveSchema.parse({ id: 'm1', name: 'TS1', cores: 8, memoryGb: 95, ...over }); // prettier-ignore
  function office() {
    const p = createDefaultProject();
    p.config.cluster.nodeCount = 3;
    Object.assign(p.config.cluster.compute, { socketsPerNode: 1, coresPerSocket: 16, ramPerNodeGb: 96, plannedRamGb: 104, plannedVcpu: 38 }); // prettier-ignore
    return p;
  }
  const check = (p: ProjectData, id: string) =>
    evaluate(p.config, {}, undefined, 'en', {}, p.guests, p.moves).findings.find((f) => f.ruleId === id && f.status === 'open'); // prettier-ignore

  it('counts the list as soon as it needs more than the number somebody gave', () => {
    const p = office();
    p.moves = [move({ memoryGb: 60 }), move({ id: 'm2', name: 'SQL', memoryGb: 60 })];
    const f = check(p, 'compute.load-list')!;
    expect(f.title).toContain('120 GB');
    const fix = fixesFor(p, f, 'en').find((x) => x.id === 'countGuests')!;
    expect(fix.config.cluster.compute).toMatchObject({ loadFrom: 'guests', plannedRamGb: 120 });
    p.moves = [move({ memoryGb: 60 })];
    expect(check(p, 'compute.load-list')).toBeUndefined();
  });

  it('names a VM that no server can hold before it has moved', () => {
    const p = office();
    p.moves = [move({})];
    expect(check(p, 'compute.guest-fit')!.items).toEqual([expect.objectContaining({ name: 'TS1' })]); // prettier-ignore
    p.moves = [move({ memoryGb: 32 })];
    expect(check(p, 'compute.guest-fit')).toBeUndefined();
  });

  it('proposes a server that holds all of it with one down, until somebody says a size', () => {
    const { config } = office();
    Object.assign(config.cluster.compute, { coresPerSocket: 0, ramPerNodeGb: 0 });
    const size = suggestedServer(config)!;
    expect(size.ramGb * 2).toBeGreaterThan(104 / 0.8);
    expect(size.cores * 2 * 4).toBeGreaterThanOrEqual(38);
    config.cluster.compute.ramPerNodeGb = 64;
    expect(suggestedServer(config)).toBeNull();
  });

  it('asks for the VMs before the servers, and for the class of the SSDs', () => {
    const { config } = createDefaultProject();
    config.meta.mode = 'new';
    Object.assign(config.cluster.compute, { coresPerSocket: 0, ramPerNodeGb: 0, plannedRamGb: 0 });
    const ids = () => openItems(config, [], 0).flatMap((i) => (i.kind === 'finding' ? [] : [i.id as string])); // prettier-ignore
    expect(ids().indexOf('vms')).toBeLessThan(ids().indexOf('hardware'));
    config.storage.primary = 'ceph';
    config.meta.confirmed = ['disks'];
    expect(ids()).toContain('ssdClass');
    config.storage.dataSsd = 'enterprise';
    config.storage.bootSsd = 'enterprise';
    expect(ids()).not.toContain('ssdClass');
  });
});

describe('two switches', () => {
  it('get the same plan, whatever way led to the answers', () => {
    const to = (...ids: ('direct' | 'switched' | 'few' | 'no')[]) => {
      let c = two(8);
      for (const id of ids) c = id === 'no' ? withAsOne(c, 'no') : withNetworkWay(c, id)!;
      return switchFaces(c, planNetwork(c)).map((f) => f.ports.map((x) => x.cable && [x.cable.of, x.cable.device, x.speed])); // prettier-ignore
    };
    const plain = to('switched', 'no');
    expect(to('few', 'no', 'switched')).toEqual(plain);
    expect(to('no', 'direct', 'few', 'switched')).toEqual(plain);
  });

  it('one that is there already is not ordered, the other one is', () => {
    const line = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c), 'en').find((l) => l.id === 'switches')!; // prettier-ignore
    let c = two(8);
    expect(line(c)).toMatchObject({ count: 2, there: false });
    c = withSwitchOwned(c, 0, true);
    expect(line(c)).toMatchObject({ count: 1, there: false });
    expect(line(c).reason).toContain('The other one is there already');
    c = withSwitchOwned(c, 1, true);
    expect(line(c)).toMatchObject({ count: 2, there: true });
    expect(ownsSwitch(withSwitchOwned(c, 0, false), 1)).toBe(true);
  });

  it('work one cable at a time without acting as one, and the card says so', () => {
    const vms = (c: ProjectConfig) => networkWays(c).find((w) => w.id === 'switched')!.vms!.count;
    expect([vms(withAsOne(two(8), 'yes')), vms(withAsOne(two(8), 'no'))]).toEqual([2, 1]);
  });
});

describe('the ports beside the design check', () => {
  const lines = (c: ProjectConfig) => portGroups(c, 'en');

  it('are one list for servers that are alike, and one of its own for another', () => {
    const c = two(8);
    expect(lines(c).map((g) => g.hosts)).toEqual([['pve1', 'pve2', 'pve3']]);
    c.network.nodePorts = { '2': { nicGroups: [{ count: 2, speed: '1G' }, { count: 2, speed: '10G' }] } }; // prettier-ignore
    expect(lines(c).map((g) => g.hosts)).toEqual([['pve1', 'pve3'], ['pve2']]);
  });

  it('say what each port is for, how fast it is and where its cable goes', () => {
    const c = two(8);
    const [group] = lines(c);
    const plan = planNetwork(c);
    // Every port once, those of a bond on one line.
    expect(group!.lines.flatMap((l) => l.names).toSorted()).toEqual(plan.nics.map((n) => n.name).toSorted()); // prettier-ignore
    const vms = group!.lines.find((l) => l.traffic.includes('vm'))!;
    expect(vms).toMatchObject({ speed: '2 × 10 GbE', to: 'Switch A + B', warning: '', free: false }); // prettier-ignore
    expect(vms.names).toHaveLength(2);
    expect(group!.lines.at(-1)).toMatchObject({ free: true, use: 'free', to: '' });
  });

  it('name a cable that was left out, and what fails in the simulation', () => {
    let c = two(8);
    const vms = lines(c)[0]!.lines.find((l) => l.traffic.includes('vm'))!;
    c = withoutCable(c, 1, vms.ref, true);
    const own = lines(c).find((g) => g.hosts.includes('pve1'))!;
    expect(own.hosts).toEqual(['pve1']);
    expect(own.lines.find((l) => l.ref === vms.ref)!.warning).toBe('nic4 without a cable');
    const d = two(8);
    const plan = planNetwork(d);
    const { lost } = simulateFailure(d, plan, { kind: 'server', node: 1 });
    expect(portGroups(d, 'en', plan, lost).find((g) => g.lost)!.hosts).toEqual(['pve1']);
  });
});

describe('what a paper says about a failure', () => {
  it('names the tests that would end in an outage, and never calls one passed', () => {
    const c = createDefaultConfig(new Date(0));
    c.network.switch.redundantSwitches = false;
    const stops = failuresThatStop(c, planNetwork(c), 'en');
    expect(stops.map((x) => x.title).join()).toMatch(/switch/i);
    for (const s of stops) expect(s.effect).not.toBe('');
  });
});

describe('the copy of a restore test', () => {
  it('is nobody’s guest, wherever they are counted', () => {
    const p = cluster();
    const before = liveGuests(p.servers, 3)!.guests.length;
    for (const f of Object.values(p.servers))
      f.guests.list!.push({ ...f.guests.list![0]!, id: 9000, name: 'restore-test-100' });
    expect(liveGuests(p.servers, 3)!.guests.length).toBe(before);
    expect(testCopies(p.servers).map((g) => g.id)).toEqual([9000]);
  });
});

describe('the bell', () => {
  const line = (over: Partial<CheckLine>): CheckLine => ({ state: 'fail', text: 'Broken', help: 'zfs', host: 'pve1', ...over }); // prettier-ignore
  it('says once what the last read found wrong, and again only when it is something else', () => {
    const [a] = troubleNotice([line({}), line({ help: 'poolFull' })], 'p', '');
    const [b] = troubleNotice([line({ text: 'Broken for 2 days' })], 'p', '');
    expect(a!.id).toBe(b!.id);
    expect(troubleNotice([line({ help: 'poolFull' })], 'p', '')).toEqual([]);
    expect(troubleNotice([line({ host: 'pve2' })], 'p', '')[0]!.id).not.toBe(a!.id);
  });
});

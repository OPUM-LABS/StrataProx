// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { objections } from '../src/engine/objections.ts';
import {
  beforeRound,
  changeStepFor,
  nextPart,
  serverUpdates,
  startMaintenance,
} from '../src/engine/updateRound.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { offNow } from '../src/engine/serverState.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { portGroups } from '../src/engine/portList.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withSwitchOwned } from '../src/model/order.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { withNetworkWay } from '../src/engine/networkWays.ts';
import { withOwnJack, withServersJack, withSwitchJack } from '../src/model/jacks.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { ensuredNotifications } from '../src/engine/notificationChange.ts';
import { powerProof } from '../src/engine/asRead.ts';
import { describedProject } from '../src/engine/asBuilt.ts';
import type { Report } from '../src/engine/report/model.ts';
import { buildReport, contextOf } from '../src/engine/report/build.ts';
import { openPoints, pointKey } from '../src/engine/report/openPoints.ts';
import {
  handoverPackage,
  handoverRecord,
  packRecord,
  signedRecord,
} from '../src/engine/handoverPackage.ts';
import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { knownDead } from '../src/engine/deadServer.ts';
import { keptDisks } from '../src/lib/keptDisks.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { type ProjectConfig, ChangeSchema, type ProjectData } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const READ = '2026-12-31T10:00:00.000Z';
const DIED = Date.parse('2026-12-31T12:00:00Z');

function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  delete p.asRuns;
  p.config.meta.running = true;
  for (const f of Object.values(p.servers)) f.collectedAt = READ;
  return p;
}

describe('the disks of a dead server', () => {
  const disk = (name: string, serial: string) =>
    ({
      name,
      serial,
      model: 'Example',
      sizeBytes: 480e9,
      rotational: false,
      transport: 'sata',
      used: true,
    }) as never;
  /** pve2 with two boot disks, and one more that is in use for nobody knows what. */
  const dead = (guests: 'on boot disks' | 'on shared storage') => {
    const p = cluster();
    const f = p.servers['2']!;
    f.disks = [disk('sda', 'BOOT1'), disk('sdb', 'BOOT2'), disk('sdc', 'ODD')];
    f.diskUse = [{ kind: 'system', name: 'rpool', storages: [], disks: ['sda', 'sdb'] }] as never;
    if (guests === 'on boot disks') {
      p.config.storage.primary = 'local';
      p.config.storage.local.place = 'system';
    }
    p.change = ChangeSchema.parse({
      ...{ name: 'Replace pve2', startedAt: new Date(DIED).toISOString() },
      ...{ before: p.config, guests: p.guests, repair: { kind: 'server', node: 2 } },
      known: knownDead(p.config, p.servers, 2),
    });
    const plan = buildChangePlan(p.config, p.change, 'en', p.servers, undefined, p.guests);
    const step = plan.change.find((s) => s.id === 'change.add.pve2.prepare')!;
    return { p, step, file: step.files!.find((x) => x.download.endsWith('.toml'))!.code };
  };
  const never = (file: string) => file.slice(file.indexOf('NEVER'));

  it('are not named as those to install on while guests are on them', () => {
    const { p, step, file } = dead('on boot disks');
    expect(file).toContain('# New disks: ');
    expect(file).not.toContain('The boot disks of pve2, as last read');
    for (const serial of ['BOOT1', 'BOOT2', 'ODD']) expect(never(file)).toContain(serial);
    expect(step.detail).toContain('goes onto new disks');
    expect(keptDisks(p, 'pve2', 'en').map((d) => d.serial).sort()).toEqual(['BOOT1', 'BOOT2', 'ODD']); // prettier-ignore
  });

  it('are those of before when it is sure that nothing is on them', () => {
    const { step, file } = dead('on shared storage');
    const boot = file.slice(0, file.indexOf('NEVER'));
    expect(boot).toContain('BOOT1');
    expect(never(file)).toContain('ODD');
    expect(never(file)).not.toContain('BOOT1');
    expect(step.detail).toContain('as before (sda, sdb)');
  });

  it('count as kept when nobody can say where a guest was', () => {
    const { p } = dead('on shared storage');
    p.change!.guests = [];
    expect(keptDisks(p, 'pve2', 'en').map((d) => d.serial)).toContain('BOOT1');
  });
});

describe('the handover', () => {
  const NOW = Date.parse('2026-12-31T14:00:00Z');
  const store = (p: ProjectData) => {
    const s = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} } as never); // prettier-ignore
    s.getState().loadProject(p);
    return s;
  };
  const text = (r: Report) => JSON.stringify(r.chapters);
  const of = (p: ProjectData) => openPoints(contextOf(describedProject(p), 'en'), NOW);

  it('keeps the record as it was signed, and never passes another one off as it', () => {
    const s = store(cluster());
    const now = () => pickProjectData(s.getState());
    const signed = handoverRecord(now(), { locale: 'en' });
    s.getState().keepRecord(packRecord(signed));
    expect(signedRecord(now())).toBeNull();
    s.getState().setRecordSigned('2026-12-31', 'never used, as one was downloaded');
    s.getState().setOpenPoint('missing:x', { who: 'Kim' });
    s.getState().keepRecord('a later download');
    expect(text(signedRecord(now())!)).toBe(text(signed));
    expect(text(handoverRecord(now(), { locale: 'en' }))).toContain('This is not that one');
    s.getState().setRecordSigned(null);
    expect(signedRecord(now())).toBeNull();
    expect(now().handover?.points).toEqual({ 'missing:x': { who: 'Kim', until: null } });
  });

  it('puts the signed record into the package, and says so', async () => {
    const s = store(cluster());
    s.getState().setRecordSigned('2026-12-31', packRecord(handoverRecord(pickProjectData(s.getState()), { locale: 'en' }))); // prettier-ignore
    const files = await handoverPackage(pickProjectData(s.getState()), {
      ...{ locale: 'en', picture: async () => ({ png: new Uint8Array(), width: 1, height: 1 }) as never }, // prettier-ignore
      scan: { name: '6-signed-record.pdf', data: new Uint8Array([1]) },
    });
    expect(files.some((f) => f.path.endsWith('/6-signed-record.pdf'))).toBe(true);
    const readme = String(files.find((f) => f.path.endsWith('.txt'))!.data);
    expect(readme).toContain('The record was signed on');
    expect(readme).not.toContain('is not signed');
  });

  it('names who sees to an open point and until when, also when its number changes', () => {
    expect(pointKey('broken', 'pve1 /archive is 85 % full')).toBe(pointKey('broken', 'pve1 /archive is 86 % full')); // prettier-ignore
    expect(pointKey('broken', 'pve1: osd.3')).not.toBe(pointKey('broken', 'pve1: osd.4'));
    const p = cluster();
    p.history = [
      { name: 'Add pve4', startedAt: READ, finishedAt: READ, added: [], removed: [], areas: [], open: 0, left: 1, steps: ['Adjust the firewall rules'], note: '' }, // prettier-ignore
    ];
    const point = of(p).find((x) => x.kind === 'change')!;
    expect(point.text).toContain('Adjust the firewall rules');
    p.handover = { points: { [point.key]: { who: 'Kim', until: '2027-01-31' } } };
    const record = text(handoverRecord(p, { locale: 'en' }));
    expect(record).toContain('Kim');
    expect(record).toContain('Jan 2027');
    p.handover.points![point.key]!.settled = true;
    expect(of(p).some((x) => x.kind === 'change')).toBe(false);
  });

  it('believes the servers more than a tick', () => {
    const p = cluster();
    p.config.security.sshKeysOnly = true;
    const paper = () => JSON.stringify(buildReport({ ...p, config: { ...p.config, report: { ...p.config.report, level: 'full' } } }, { locale: 'en' }).report); // prettier-ignore
    for (const f of Object.values(p.servers)) f.setup = { corosyncLinks: 1, backupJobs: 1, sshPasswords: false }; // prettier-ignore
    expect(paper()).toContain('SSH with keys only');
    p.servers['1']!.setup!.sshPasswords = true;
    expect(paper()).not.toContain('SSH with keys only');
    expect(paper()).toContain('SSH still lets in passwords');
  });

  it('promises a clean stop at a power failure only after a test that was passed', () => {
    const p = cluster();
    expect(powerProof(p)).toBeNull();
    p.testResults = { 'validate.power': { result: 'failed', at: READ, note: '' } };
    expect(powerProof(p)).toBe('failed');
    p.checklistState['validate.power'] = true;
    expect(powerProof(p)).toBe('passed');
  });

  it('counts a restore that was tested with the round', () => {
    const s = store(cluster());
    s.getState().setRestoreTests({ done: [{ guest: 101, name: 'dc-01', day: '2026-12-31', result: 'ok' }] } as never); // prettier-ignore
    expect(s.getState().testResults?.['validate.restore']?.result).toBe('passed');
    expect(s.getState().checklistState['validate.restore']).toBe(true);
  });

  it('makes the messages on a cluster that others have set up', () => {
    const p = cluster();
    p.config.notifications.channel = 'smtp' as never;
    p.config.notifications.mailto = 'admin@example.com';
    const all = ensuredNotifications(p.config, 'en').join('\n');
    expect(all).toMatch(
      /pvesh get \S+endpoints\/smtp\/strataprox >\/dev\/null 2>&1 \|\| pvesh create /,
    );
    expect(all).toContain('matchers --name strataprox-errors');
  });
});

describe('switches, sockets and cables', () => {
  /** pve1, pve2 with 10 GbE slots, pve3 with 25 GbE, pve4 with RJ45; the switches with `plug`. */
  const four = (plug: 'sfp' | 'rj45'): ProjectConfig => {
    let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
    c.cluster.nodeCount = 4;
    c.storage.primary = 'ceph';
    c.backup.dualUplink = true;
    c.network.router = { kind: 'firewall', place: 'device', pair: false, bothSwitches: true, guests: [] }; // prettier-ignore
    c.network.nicGroups = [{ count: 4, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
    c.network.nodePorts = {
      3: { nicGroups: [{ count: 2, speed: '1G' }, { count: 2, speed: '25G' }] }, // prettier-ignore
      4: { nicGroups: [{ count: 4, speed: '1G' }, { count: 2, speed: '10G' }] }, // prettier-ignore
    };
    const groups = [{ count: 24, speed: '1G' as const, name: '' }, { count: 16, speed: '10G' as const, name: '' }]; // prettier-ignore
    c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
    c = withOwnJack(withServersJack(c, 'sfp'), [4], 'rj45');
    c = withSwitchJack(withSwitchJack(c, ['0'], 'sfp'), ['1'], plug);
    return withNetworkWay(c, 'switched') ?? c;
  };
  const lines = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c), 'en');

  it('asks for the ports the switch needs, and for a card that runs at its speed', () => {
    const list = lines(four('sfp'));
    const sw = list.find((l) => l.id === 'switches')!;
    expect(sw.reason).toContain('6 × 10 GbE SFP+');
    expect(sw.reason).not.toContain('SFP28');
    expect(list.find((l) => /SFP28/.test(l.item))!.reason).toContain('must also run at 10 GbE');
  });

  it('gives a machine on two different switches two different sockets', () => {
    const list = lines(four('rj45'));
    expect(list.find((l) => l.id === 'pbs')!.reason).toContain('1 × 10 GbE SFP+, 1 × 10 GbE RJ45');
    const each = list.filter((l) => l.id === 'switches' || l.id === 'switch-1');
    for (const l of each) expect(l.reason).toContain('1 for the backup server');
  });

  it('writes the speed of the port into the plan, and one link for the firewall', () => {
    const c = four('sfp');
    const rows = cableTables(c, planNetwork(c), {}, 'en').flatMap((x) => x.rows);
    expect(rows.filter((r) => r.host === 'pve3' && r.link === 'bond0').map((r) => r.speed)).toEqual(['10G', '10G']); // prettier-ignore
    const lan = rows.filter((r) => r.port.startsWith('LAN'));
    expect(new Set(lan.map((r) => r.lag)).size).toBe(1);
    expect(lan[0]!.lag).not.toBeNull();
    // Two switches that do not act as one take no such link.
    c.network.switch.lacp8023ad = false;
    expect(cableTables(c, planNetwork(c), {}, 'en').flatMap((x) => x.rows).filter((r) => r.port.startsWith('LAN')).every((r) => r.lag === null)).toBe(true); // prettier-ignore
  });

  it('has a way out when one server takes no module, also with switches that are there', () => {
    const c = withSwitchOwned(withSwitchOwned(four('rj45'), 0, true), 1, true);
    const p = { ...createDefaultProject(), config: c };
    const f = evaluate(c).findings.find((x) => x.ruleId === 'network.switch-ports')!;
    expect(f.title).toContain('no port that fits');
    const [fix] = fixesFor(p, f, 'en');
    expect(fix).toMatchObject({ id: 'modulesAndOut', left: null });
    expect(fix!.config.network.noCable).toEqual({ '3': ['1.1'] });
  });

  it('lists each bond by itself, with what it carries', () => {
    const c = four('sfp');
    const own = portGroups(c, 'en').find((g) => g.hosts.includes('pve1'))!;
    const bonds = own.lines.filter((l) => l.names.length === 2 && !l.free);
    expect(bonds.length).toBeGreaterThan(1);
    expect(bonds.map((l) => l.use).join()).toContain('Ceph');
  });

  it('says what changed on which server, from what to what', () => {
    const [a, b] = [createDefaultProject(), createDefaultProject()];
    a.config = four('sfp');
    b.config = structuredClone(a.config);
    b.config.network.nodePorts!['3']!.nicGroups[1]!.speed = '10G';
    const out = whatChanged(a, b, MESSAGES.en);
    expect(out.find((x) => x.label === 'Ports of pve3')).toMatchObject({ from: '2 × 1 GbE + 2 × 25 GbE', to: '2 × 1 GbE + 2 × 10 GbE' }); // prettier-ignore
  });
});

describe('a server that is off', () => {
  const NOW = Date.parse('2026-12-31T14:00:00Z');
  const off = () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) {
      if (f.host === 'pve2') continue;
      f.collectedAt = new Date(DIED + 60_000).toISOString();
      f.live.online = ['pve1', 'pve3'];
      f.live.corosyncDown = 1;
    }
    return p;
  };

  it('is one line, and nothing that only follows from it is a difference', () => {
    const p = off();
    expect([...offNow(p.servers)]).toEqual(['pve2']);
    const v = verifyServers(p.config, planNetwork(p.config), p.servers, 'en');
    expect(v.servers.find((s) => s.node.hostname === 'pve2')!.lines).toHaveLength(1);
    expect(v.cluster.filter((l) => l.state === 'fail').map((l) => l.text)).toEqual(['Not online: pve2']); // prettier-ignore
    expect(serverUpdates(p.config, p.servers).find((s) => s.host === 'pve2')!.updates).toBeNull();
  });

  it('lets a maintenance begin that a change asks for, and keeps red for what is dangerous', () => {
    const p = cluster();
    const target = structuredClone(p.config);
    target.cluster.compute.ramPerNodeGb *= 2;
    p.change = ChangeSchema.parse({ name: 'More memory', startedAt: READ, before: p.config });
    p.config = target;
    expect(changeStepFor(p, 1, 'en')).not.toBeNull();
    const about = beforeRound(p, NOW, 'en', false, 1).filter((l) => l.text.includes('More memory'));
    expect(about.map((l) => l.state)).toEqual(['pass']);
  });

  it('counts a read made after the server was seen off', () => {
    const p = cluster();
    const at = (m: number) => new Date(NOW + m * 60_000);
    const work = { ...startMaintenance(p.config, p.servers, 1, at(0)), part: 'update' as const };
    const next = nextPart({ ...work, away: at(5).toISOString() }, p.config, at(20));
    // A minute later: switching off takes a moment, and a read of before says nothing.
    expect(next).toMatchObject({ part: 'check', since: at(6).toISOString() });
    expect(nextPart(work, p.config, at(20)).since).toBe(at(20).toISOString());
  });

  it('objects to a tick that the servers contradict', () => {
    const p = cluster();
    const change = ChangeSchema.parse({ name: 'x', startedAt: '2026-12-31T09:00:00Z', before: p.config }); // prettier-ignore
    const target = structuredClone(p.config);
    target.cluster.compute.ramPerNodeGb = 4096;
    const step = { id: 'change.hw.pve1', key: 'change.hw.pve1', maintenance: 1 } as never;
    expect(objections([step], () => true, change, target, p.servers, 'en')['change.hw.pve1']).toContain('4096'); // prettier-ignore
    expect(objections([step], () => false, change, target, p.servers, 'en')).toEqual({});
  });
});

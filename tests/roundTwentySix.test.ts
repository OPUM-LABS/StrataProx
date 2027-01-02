// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { healthLines, notAsPlanned } from '../src/engine/changeChecks.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { objections } from '../src/engine/objections.ts';
import { diskPurpose, osdsOn } from '../src/engine/realStorage.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { believed } from '../src/lib/changeNext.ts';
import { osdSteps } from '../src/lib/missingOsds.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { withoutCable } from '../src/model/noCable.ts';
import { fillLines } from '../src/engine/storageFill.ts';
import { coverOf } from '../src/engine/guestCover.ts';
import { knownDead } from '../src/engine/deadServer.ts';
import { simulateReal } from '../src/engine/onServers.ts';
import { addBridge, moveBridge } from '../src/engine/moreBridges.ts';
import { fileFor } from '../src/engine/scriptFor.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { withDeviceCable } from '../src/model/order.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { ChangeSchema, UpdateRoundSchema, type ProjectData } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

function cluster(change: (s: Raw, i: number) => void = () => undefined): ProjectData {
  let i = 0;
  const r = importCluster(fakeCluster((s: Raw) => change(s, i++)) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
}
const START = '2026-12-31T12:00:00.000Z';
const at = (min: number) => new Date(Date.parse(START) + min * 60_000).toISOString();

describe('a disk of another Ceph', () => {
  const p = cluster();
  const want = p.servers['2']!.cephCluster!.osds.filter((o) => o.host === 'pve2').length;
  const f = p.servers['2']!;
  const model = f.disks[0]!;
  const names = Array.from({ length: want + 1 }, (_, i) => `nvme${i}n1`);
  f.disks = names.map((name, i) => ({ ...model, name, used: true, serial: `SN${i}` }));
  f.diskUse = [{ ...(f.diskUse?.[0] ?? { storages: [], usedBytes: null, sizeBytes: null }), kind: 'ceph', name: 'ceph', disks: names, storages: [] }] as never; // prettier-ignore

  it('is not offered with one click once the change is over', () => {
    const s = structuredClone(p.servers);
    for (const x of Object.values(s)) x.cephCluster!.osds = x.cephCluster!.osds.filter((o) => o.host !== 'pve2'); // prettier-ignore
    const [own] = osdSteps({ config: p.config, servers: s, guests: p.guests }, Date.parse(at(0)), 'en'); // prettier-ignore
    expect(own!.step.disks).toBeUndefined();
    expect(own!.step.commands).toContain(`LOOK FIRST: ${want + 1} disks`);
  });
  it('is in the design check, and so on Today and in the papers', () => {
    const q = structuredClone(p);
    const own = q.servers['2']!;
    const spare = { ...own.disks[0]!, name: 'sdz', serial: 'NTFS1', used: true };
    own.disks = [...own.disks, { ...spare, name: 'sda', serial: 'BOOT' }, spare];
    own.diskUse = [
      ...own.diskUse!,
      { kind: 'system', name: 'rpool', storages: [], disks: ['sda'] },
    ];
    const f = evaluate(q.config, {}, undefined, 'en', q.servers, []).findings.find((x) => x.ruleId === 'live.unknown-disks')!; // prettier-ignore
    expect(f.title).toBe('Nobody knows what is on 2 disks');
    expect(f.items.map((i) => i.name)).toEqual(['One Ceph disk of pve2', 'pve2 sdz (NTFS1)']);
    const { report } = buildReport({ ...q, config: { ...q.config, report: { ...q.config.report, level: 'overview' } } }, { locale: 'en' }); // prettier-ignore
    expect(reportMarkdown(report)).toContain('Nobody knows what is on 2 disks');
  });
  it('is called by its name where the disks are listed', () => {
    const all = Object.values(p.servers);
    expect(osdsOn(all, 'pve2')).toBe(want);
    expect(diskPurpose(f, names[0]!, '', 'another Ceph', want)).toBe('another Ceph');
    expect(diskPurpose(f, names[0]!, '', 'another Ceph', want + 1)).not.toBe('another Ceph');
  });
});

describe('a tick nobody has earned', () => {
  const p = cluster();
  const target = structuredClone(p.config);
  target.cluster.compute.ramPerNodeGb = p.config.cluster.compute.ramPerNodeGb * 4;
  const change = ChangeSchema.parse({ name: 'RAM', startedAt: START, before: p.config, guests: p.guests }); // prettier-ignore
  const steps = buildChangePlan(target, change, 'en', p.servers, undefined, p.guests).change;
  const step = steps.find((s) => s.maintenance === 2)!;
  const reads = (off: boolean) => {
    const s = structuredClone(p.servers);
    for (const [k, f] of Object.entries(s)) {
      f.collectedAt = at(k === '2' && off ? 5 : 30);
      f.live.online = ['pve1', 'pve2', 'pve3'];
      if (off && k !== '2') f.live.online = ['pve1', 'pve3'];
    }
    return s;
  };
  it('stays open when its server is switched off', () => {
    for (const off of [false, true]) {
      const against = objections(steps, (k) => k === step.key, change, target, reads(off), 'en');
      expect(believed({ [step.key]: true }, against)[step.key], `off: ${off}`).toBe(false);
    }
  });
  it('is no reason to say that the server was off before', () => {
    const { mine, earlier } = notAsPlanned(change, target, reads(true), p.guests, 'en');
    expect(earlier.map((l) => l.text).join()).not.toContain('Not online');
    expect(mine.map((l) => l.text).join()).toContain('pve2');
  });
  it('and a server that is out for the work is no fault', () => {
    const updateRound = UpdateRoundSchema.parse({ startedAt: at(0), for: 'maintenance', order: [2], done: {}, skipped: [], part: 'update', since: at(0), guests: [] }); // prettier-ignore
    const lines = healthLines(p.config, reads(true), 'en', {
      during: change,
      known: { updateRound },
    });
    expect(lines.filter((l) => l.state === 'fail').map((l) => l.text)).toEqual([]);
    const v = verifyServers(p.config, planNetwork(p.config), reads(true), 'en', { updateRound });
    expect(v.cluster.filter((l) => l.state === 'fail').map((l) => l.text)).toEqual([]);
    expect(v.cluster.map((l) => l.text).join()).toContain('pve2 is off, as it is out');
  });
});

describe('the last cable of a bond', () => {
  const config = cleanConfig();
  const plan = planNetwork(config);
  const bond = plan.links.find((l) => l.kind === 'bond' && l.members.length === 2 && l.purposes.some((x) => x !== 'unused'))!; // prettier-ignore
  const scenario = { kind: 'bond-cable', link: bond.name, node: 2 } as const;
  it('takes the bond with it, whichever port has none', () => {
    for (const gone of bond.members) {
      const c = withoutCable(config, 2, gone.ref, true);
      const r = simulateFailure(c, plan, scenario, 'en');
      const text = r.effects.map((e) => e.text).join(' ');
      expect(r.verdict, gone.name).not.toBe('ok');
      expect(r.verdict, gone.name).not.toBe('degraded');
      expect(text, gone.name).toContain(`pve2: ${bond.name} is down`);
      expect(text, gone.name).not.toMatch(/other port carries|keeps running|LACP/i);
    }
  });
  it('cannot fail where there is none', () => {
    const none = [1, 2, 3].reduce((c, n) => bond.members.reduce((x, m) => withoutCable(x, n, m.ref, true), c), config); // prettier-ignore
    const offered = (c: typeof config) => failureOptions(c, plan, 'en').some((o) => o.scenario.kind === 'bond-cable' && o.scenario.link === bond.name); // prettier-ignore
    expect(offered(config)).toBe(true);
    expect(offered(none)).toBe(false);
  });
});

describe('a server that leaves with a pool of its own', () => {
  it('has what lies there looked at before the pool is destroyed', () => {
    const p = cluster();
    const before = structuredClone(p.config);
    before.cluster.nodeCount = 4;
    before.storage.extra = [{ ...newExtraStorage(before, 'local-zfs'), id: 'archive', nodes: [4] }];
    const target = structuredClone(p.config);
    target.storage.extra = [];
    const change = ChangeSchema.parse({ name: 'Less', startedAt: START, before, guests: p.guests });
    const ids = buildChangePlan(target, change, 'en', p.servers, undefined, p.guests).change.map((s) => s.id); // prettier-ignore
    const save = ids.indexOf('change.extra.archive.save');
    expect(save).toBeGreaterThan(ids.indexOf('change.extra.archive.guests'));
    expect(save).toBeLessThan(ids.indexOf('change.extra.archive.remove'));
  });
});

describe('what one page knows the others know', () => {
  it('a full pool counts although the storage on it says less', () => {
    const p = cluster();
    const f = p.servers['1']!;
    f.diskUse = [{ kind: 'zfs', name: 'tank', storages: ['tank'], disks: [], sizeBytes: 100, usedBytes: 86 }]; // prettier-ignore
    f.live.storageStatus = [{ id: 'tank', type: 'zfspool', active: true, usedBytes: 1, totalBytes: 1000 }]; // prettier-ignore
    expect(fillLines(p.config, p.servers, 'en').map((l) => l.text).join()).toContain('tank is 86 % full'); // prettier-ignore
  });
  it('a failed backup is among those not saved when its server dies', () => {
    const p = cluster();
    const all = Object.values(p.servers);
    const some = coverOf(all[0]!.guests.list!, all, Date.now());
    const known = knownDead(p.config, p.servers, 1)!;
    for (const c of some.filter((x) => x.missed && x.guest.node === 'pve1')) expect(known.unsaved).toContain(c.guest.id); // prettier-ignore
  });
  it('a planned bridge no server has is not “everything goes on”', () => {
    const c = structuredClone(cleanConfig());
    c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
    const real = { config: c, plan: planNetwork(c) };
    const row = c.network.nicGroups.length - 1;
    const more = moveBridge(addBridge(c), 'vmbr1', `${row}.0`);
    const plan = planNetwork(more);
    const bridge = plan.bridges.find((b) => !real.plan.bridges.some((x) => x.name === b.name))!;
    const sims = [0, 1].map((index) =>
      simulateReal(more, plan, real, { kind: 'switch', index }, 'en'),
    );
    const [hit] = sims.filter((x) => x.unknown);
    expect(hit!.verdict).toBe('partly');
    expect(hit!.effects.map((e) => e.text).join(' ')).toContain(`Not known for the guests planned on ${bridge.name}`); // prettier-ignore
  });
});

describe('edits that are no work on the servers', () => {
  it('are in the papers at once, and stay when another edit is taken back', () => {
    const mem = new Map<string, string>();
    const store = createProjectStore({ getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }); // prettier-ignore
    const p = cluster();
    p.config.meta.running = true;
    delete p.asRuns;
    store.getState().loadProject(p);
    store.getState().updateBackup({ dataTb: 7 });
    store.getState().updateBackup({ retention: { ...p.config.backup.retention, daily: 21 } });
    const { asRuns } = store.getState();
    expect(asRuns?.backup.dataTb ?? store.getState().config.backup.dataTb).toBe(7);
    store.getState().undoEdits();
    expect(store.getState().config.backup.dataTb).toBe(7);
  });
});

describe('files for one of several customers', () => {
  it('say inside whose they are, also interfaces and pictures', () => {
    const of = (file: string, code: string) => fileFor(file, code, 'Praxis & Sohn', 'en');
    expect(of('2-servers/pve1/interfaces.pve1', 'auto lo\n')).toBe('# For: Praxis & Sohn\nauto lo\n'); // prettier-ignore
    expect(of('3-cluster/cluster.fw', '[OPTIONS]\n')).toMatch(/^# For: Praxis & Sohn\n/);
    expect(of('overview.svg', '<svg width="1"><g/></svg>')).toBe('<svg width="1"><desc>For: Praxis &amp; Sohn</desc><g/></svg>'); // prettier-ignore
    expect(of('a.csv', 'x\r\n')).toContain('For: Praxis & Sohn');
    expect(of('harbour.strataprox.json', '{}')).toBe('{}');
    expect(fileFor('hosts', 'a', '', 'en')).toBe('a');
  });
});

describe('a device with slots on a switch with jacks', () => {
  it('gets a module, as a server does, and the order names it', () => {
    let c = structuredClone(cleanConfig());
    c = withDeviceCable(c, 'pbs', { kind: 'copper', module: true, speed: '10G' });
    c.backup.pbsPlacement = 'dedicated';
    const lines = billOfMaterials(c, planNetwork(c), 'en');
    const text = lines.map((l) => `${l.item}: ${l.reason}`).join('\n');
    expect(text).toMatch(/RJ45 \(10GBASE-T\): .*into the backup server/);
    // Another kind takes the module back out.
    expect(withDeviceCable(c, 'pbs', { kind: 'dac' }).order?.cables?.pbs).toEqual({ kind: 'dac', speed: '10G' }); // prettier-ignore
  });
});

describe('what changed', () => {
  it('names the guest and the setting', () => {
    const [a, b] = [cluster(), cluster()];
    b.guests[0]!.name = 'renamed';
    const row = whatChanged(a, b, MESSAGES.en).find((x) => x.label.startsWith('VM or container'))!;
    expect([row.label, row.to]).toEqual([`VM or container ${a.guests[0]!.name} (${a.guests[0]!.id})`, 'renamed']); // prettier-ignore
  });
});

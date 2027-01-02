// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { provenSteps } from '../src/engine/changeChecks.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { homeEvents } from '../src/lib/projectHome.ts';
import { waitingChanges } from '../src/lib/pausedChange.ts';
import { goesOnAfter } from '../src/lib/goesOn.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import type { Guest } from '../src/model/guests.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { lastFinished, type ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { describedProject } from '../src/engine/asBuilt.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { backupLines } from '../src/engine/changeChecks.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { guestCover } from '../src/engine/guestCover.ts';
import { guestFacts } from '../src/engine/guestFacts.ts';
import { handoverRecord } from '../src/engine/handoverPackage.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { poolSize } from '../src/engine/poolSize.ts';
import { readiness } from '../src/engine/readiness.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { testCopies } from '../src/engine/testCopy.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { framedFindings, isAbout } from '../src/lib/fieldMarks.ts';
import { newsOf } from '../src/lib/notices.ts';
import { SAMPLES } from '../src/model/samples.ts';

const sampleOf = (id: string): ProjectData =>
  structuredClone(SAMPLES.find((x) => x.id === id)!.build(new Date('2026-12-31T08:00:00Z')));

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const DEAD = { kind: 'server', node: 2 } as const;

/** pve2 has a guest on its own pool, one on its boot disks and one on the shared storage. */
function withOwnDisks() {
  const p = imported();
  const host = p.servers['2']!.host;
  const [archive, system, shared] = p.guests.slice(0, 3) as [Guest, Guest, Guest];
  const mine = [archive.id, system.id, shared.id];
  for (const f of Object.values(p.servers))
    for (const g of f.guests.list!) {
      g.node = mine.includes(g.id) ? host : 'pve1';
      g.running = true;
      if (g.check) Object.assign(g.check, { ha: false, devices: [] });
    }
  p.config.cluster.haRequired = false;
  p.config.storage.extra = [
    { ...newExtraStorage(p.config, 'local-zfs'), id: 'archive', nodes: [2], place: 'own' },
    { ...newExtraStorage(p.config, 'local-zfs'), id: 'local-zfs', nodes: [2], place: 'system' },
  ];
  const at = (g: Guest, storage: string) => {
    const x = p.guests.find((y) => y.id === g.id)!;
    x.storage = storage;
    x.disks = [];
  };
  at(archive, 'archive');
  at(system, 'local-zfs');
  at(shared, '');
  return { p, host, archive, system, shared };
}
const deadPlan = (p: ProjectData) =>
  buildChangePlan(
    p.config,
    { name: 'x', startedAt: new Date().toISOString(), before: p.config, guests: p.guests, repair: DEAD }, // prettier-ignore
    ...(['en', p.servers, undefined, p.guests] as const),
  );

describe('a dead server with guests on its own disks', () => {
  it('keeps their configuration and their disks before anything is deleted', () => {
    const { p, host, archive, system } = withOwnDisks();
    const steps = deadPlan(p).change;
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    const leave = steps[at(`change.repair.${host}.leave`)]!.commands!.split('\n');
    const line = (re: RegExp) => leave.findIndex((l) => re.test(l));
    expect(line(/^mkdir -p .* && cp -r /)).toBeGreaterThan(-1);
    expect(line(/^mkdir -p/)).toBeLessThan(line(/pvecm delnode/));
    // Never without the copy.
    expect(leave.filter((l) => /rm -r/.test(l))).toEqual([
      expect.stringMatching(/^diff -r .*-guests\/qemu-server && diff -r .*-guests\/lxc && rm -r /),
    ]);
    expect(leave.join('\n')).toContain(`${archive.id}.conf`);
    const disks = steps[at(`change.repair.${host}.disks`)]!;
    expect(at(disks.id)).toBeLessThan(at(`change.add.${host}.prepare`));
    expect(disks.commands).toContain(`# archive: ${archive.name} (${archive.id})`);
    expect(disks.commands).toContain(`# local-zfs: ${system.name} (${system.id})`);
  });

  it('brings the pools and those guests back at the end, and the others home', () => {
    const { p, host, archive, system, shared } = withOwnDisks();
    const steps = deadPlan(p).change;
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    const back = steps[at(`change.repair.${host}.back`)]!;
    expect(at(back.id)).toBeGreaterThan(at(`change.add.${host}`));
    expect(back.commands).toMatch(/^zpool import -f archive/m);
    expect(back.commands).toMatch(/^zpool import -f -N <POOL-ID> rpool-old/m);
    expect(back.commands).toContain(`grep -E -- '-${system.id}-'`);
    expect(back.commands).not.toContain(`grep -E -- '-${archive.id}-'`);
    expect(back.commands).toMatch(new RegExp(`^cp /root/.*/${archive.id}\\.conf /etc/pve/nodes/${host}/`, 'm')); // prettier-ignore
    const home = steps[at(`change.repair.${host}.home`)]!;
    expect(home.commands).toMatch(new RegExp(`migrate ${shared.id} ${host}`));
    expect(home.commands).not.toMatch(new RegExp(`migrate ${archive.id} `));
  });

  it('takes the templates along, which run nowhere and so are missed by nobody', () => {
    const { p, host } = withOwnDisks();
    for (const f of Object.values(p.servers)) f.templates = [{ id: 120, name: 'debian', node: host }] as never; // prettier-ignore
    const steps = deadPlan(p).change;
    const cmds = (id: string) => steps.find((s) => s.id === `change.repair.${host}.${id}`)!.commands; // prettier-ignore
    expect(cmds('guests')).toMatch(new RegExp(`^mv /etc/pve/nodes/${host}/qemu-server/120\\.conf `, 'm')); // prettier-ignore
    expect(cmds('home')).toMatch(new RegExp(`^qm migrate 120 ${host} `, 'm'));
  });

  it('has none of these steps where every disk is shared', () => {
    const { p, host } = withOwnDisks();
    p.config.storage.extra = [];
    p.guests.forEach((g) => (g.storage = ''));
    // Of a disk in use that nobody knows the purpose of, it would be said to keep it.
    p.servers['2']!.diskUse!.push({ kind: 'system', name: '', storages: [], disks: ['sda'] });
    const ids = deadPlan(p).change.map((s) => s.id);
    expect(ids).not.toContain(`change.repair.${host}.disks`);
    expect(ids).not.toContain(`change.repair.${host}.back`);
  });

  it('is not set up again just because the old one answers', () => {
    const p = imported();
    const host = p.servers['2']!.host;
    const now = Date.now();
    for (const f of Object.values(p.servers)) f.collectedAt = new Date(now).toISOString();
    const change = { name: 'x', startedAt: new Date(now - 60_000).toISOString(), before: p.config, repair: DEAD }; // prettier-ignore
    const plan = buildChangePlan(p.config, change, 'en', p.servers);
    const proven = (done: string[]) =>
      provenSteps(plan, change, p.config, p.servers, (s) => done.includes(s.id), now, 'en');
    expect(proven([]).filter((k) => /^change\.(add|ceph)\./.test(k))).toEqual([]);
    expect(proven([`change.repair.${host}.leave`])).toContain(`change.add.${host}`);
  });
});

function open() {
  let time = Date.parse('2026-12-31T08:00:00Z');
  const store = createProjectStore(undefined, () => new Date((time += 1000)));
  const s = () => store.getState();
  s().loadProject(imported());
  s().startChange('Add pve4');
  s().updateCluster({ nodeCount: 4 });
  for (const k of ['change.before.health', 'change.add.pve4', 'change.net.pve2']) s().setChecklistStep(k, true); // prettier-ignore
  return { s, saved: () => pickProjectData(s()) };
}

describe('a repair that is cancelled half way', () => {
  it('lets the health be looked at again, and the steps of a server that was taken out', () => {
    const { s, saved } = open();
    s().startRepair('Replace pve2', DEAD);
    for (const k of ['dead', 'off', 'guests', 'ceph', 'leave']) s().setChecklistStep(`change.repair.pve2.${k}`, true); // prettier-ignore
    const repair = s().change!;
    s().cancelChange();
    expect(s().change!.name).toBe('Add pve4');
    expect(s().checklistState['change.before.health']).toBeUndefined();
    expect(s().checklistState['change.net.pve2']).toBeUndefined();
    expect(s().checklistState['change.add.pve4']).toBe(true);
    expect(goesOnAfter(repair, saved(), 'en')!.again.length).toBeGreaterThan(0);
    // It leaves a trace, which is no finished change.
    expect(s().history!.at(-1)).toMatchObject({ name: 'Replace pve2', left: 4 });
    expect(lastFinished(s().history)).toBeUndefined();
    expect(homeEvents(saved())).toContainEqual(expect.objectContaining({ kind: 'changeLeft', steps: 4 })); // prettier-ignore
    expect(parseProjectFile(serializeProject(saved(), new Date())).ok).toBe(true);
  });

  it('keeps the steps of a server that was only looked at, and leaves no trace of nothing', () => {
    const { s } = open();
    s().startRepair('Replace pve2', DEAD);
    s().cancelChange();
    expect(s().checklistState['change.net.pve2']).toBe(true);
    expect(s().checklistState['change.before.health']).toBeUndefined();
    expect(s().history ?? []).toEqual([]);
  });

  it('lets a repair wait as well when something else fails, but not a third', () => {
    const { s, saved } = open();
    const target = s().config.cluster;
    s().startRepair('Replace a disk', { kind: 'osd', node: 1 });
    s().setChecklistStep('change.repair.pve1.osd', true);
    s().startRepair('Replace pve2', DEAD);
    expect(waitingChanges(s().change).map((w) => w.change.name)).toEqual(['Replace a disk', 'Add pve4']); // prettier-ignore
    s().startRepair('A third', { kind: 'server', node: 3 });
    expect(s().change!.name).toBe('Replace pve2');
    const read = parseProjectFile(serializeProject(saved(), new Date()));
    expect(read.ok && waitingChanges(read.project.change)).toHaveLength(2);
    s().finishChange('x', 0);
    expect(s().change!.name).toBe('Replace a disk');
    expect(s().checklistState['change.repair.pve1.osd']).toBe(true);
    s().finishChange('y', 0);
    expect(s().change!.name).toBe('Add pve4');
    expect(s().config.cluster).toEqual(target);
  });

  it('says what the waiting change did on the dead server', () => {
    const { s } = open();
    s().changeHardware((c) => ({ ...c, cluster: { ...c.cluster, compute: { ...c.cluster.compute, ramPerNodeGb: 777 } } })); // prettier-ignore
    const step = buildChangePlan(s().config, s().change!, 'en', s().servers).change.find((x) => x.id === 'change.hardware.pve2')!; // prettier-ignore
    s().setChecklistStep(step.key, true);
    s().startRepair('Replace pve2', DEAD);
    const plan = buildChangePlan(s().config, s().change!, 'en', s().servers);
    expect(plan.change[0]!.detail).toContain(`“Add pve4” has already changed pve2: “${step.title}”`); // prettier-ignore
    const prepare = plan.change.find((x) => x.id === 'change.add.pve2.prepare')!;
    expect(prepare.detail).toContain('set up as it was before that');
  });
});

describe('servers that are there already', () => {
  it('are not ordered again, on the page and in the file', () => {
    const store = createProjectStore(undefined, () => new Date('2026-12-31T08:00:00Z'));
    const s = () => store.getState();
    s().loadProject(sampleOf('ceph-3-node'));
    s().setServerThere(1, true);
    s().setServerThere(2, true);
    const lines = () => billOfMaterials(s().config, planNetwork(s().config));
    const servers = lines().find((l) => l.id === 'servers')!;
    expect(servers).toMatchObject({ count: 1, perServer: [0, 0, 1] });
    expect(servers.each).toBeUndefined();
    // Of the memory they lack since then, it says for whom it is.
    const gb = s().config.cluster.compute.ramPerNodeGb * 2;
    s().changeHardware((c) => ({ ...c, cluster: { ...c.cluster, compute: { ...c.cluster.compute, ramPerNodeGb: gb } } })); // prettier-ignore
    const ram = lines().find((l) => l.id === `ram-${gb}`)!;
    expect(ram.count).toBe(3);
    expect(ram.reason).toMatch(/2 of them for pve1, pve2, already there with less/);
    s().setServerThere(3, true);
    expect(lines().find((l) => l.id === 'servers')!.there).toBe(true);
  });
});

describe('a further bridge with one cable', () => {
  it('goes down with its switch, and the design check says so', () => {
    const p = imported();
    const plan = planNetwork(p.config);
    const more = plan.links.find((l) => l.bridge && l.purposes.includes('bridge'));
    const c = structuredClone(p.config);
    c.network.switch.redundantSwitches = true;
    const on = planNetwork(c);
    if (!more) throw new Error('the fixture has none');
    const sims = [0, 1].map((index) => simulateFailure(c, on, { kind: 'switch', index }));
    const hit = sims.filter((x) => x.effects.some((e) => e.text.includes(`only cable of ${more.bridge}`))); // prettier-ignore
    expect(hit).toHaveLength(1);
    expect(hit[0]!.verdict).toBe('outage');
    // Somebody has said that there are two switches.
    c.meta.unread = [];
    c.meta.answers = { ...c.meta.answers, switches: 'yes' };
    const said = evaluate(c, {}).findings.find((f) => f.ruleId === 'spof.single-uplink');
    expect(said?.title).toContain(`VMs on ${more.bridge}`);
  });
});

describe('guests in no backup job', () => {
  const NOW = Date.parse('2026-12-31T12:00:00Z');
  const withStore = (saved: number[]) => {
    const p = imported();
    const list = p.servers['1']!.guests.list!;
    for (const f of Object.values(p.servers)) {
      f.collectedAt = new Date(NOW).toISOString();
      f.guests.list = structuredClone(list).map((g) => ({ ...g, check: { ...g.check!, backup: g.id !== list[0]!.id } })); // prettier-ignore
      f.backups = [{ end: NOW / 1000 - 3600, guest: null, result: 'ok' }];
      f.stored = [{ storage: 'pbs-main', type: 'pbs', guests: saved.map((id) => ({ id, count: 1, newest: NOW / 1000 - 7200, verified: true })) }] as never; // prettier-ignore
    }
    return { p, list };
  };
  const guestsOf = (p: ProjectData) => readiness(p, { now: NOW, service: true }).find((i) => i.id === 'guests')!; // prettier-ignore

  it('are not called lost while a backup of them exists', () => {
    const { p, list } = withStore([]);
    const ids = list.map((g) => g.id);
    expect(guestsOf(withStore(ids).p)).toMatchObject({ state: 'old', why: 'byHand' });
    expect(guestsOf(withStore(ids.slice(1)).p)).toMatchObject({ state: 'missing' });
    expect(guestsOf(withStore(ids.slice(1)).p).why).toBeUndefined();
    expect(p.servers['1']!.stored).toHaveLength(1);
  });

  it('are named when the last run left them out, also after one made by hand the same day', () => {
    const { p, list } = withStore(list0().map((g) => g.id));
    const [, mine] = list;
    for (const f of Object.values(p.servers)) {
      for (const g of f.guests.list!) Object.assign(g, { node: 'pve1', check: { ...g.check!, backup: true } }); // prettier-ignore
      const end = NOW / 1000 - 3600;
      f.backups = [{ end, guest: null, result: 'failed' }];
      for (const s of f.stored!) for (const g of s.guests) g.newest = g.id === mine!.id ? end - 13 * 3600 : end - 600; // prettier-ignore
    }
    const missed = guestCover(p.config, p.servers, NOW)!.filter((c) => c.missed);
    expect(missed.map((c) => c.guest.id)).toEqual([mine!.id]);
  });

  it('do not count the copy of a restore test, which is named instead', () => {
    const { p, list } = withStore(list0().map((g) => g.id));
    for (const f of Object.values(p.servers)) f.guests.list!.push({ ...structuredClone(list[0]!), id: 9000, name: `restore-test-${list[0]!.id}` }); // prettier-ignore
    expect(guestCover(p.config, p.servers, NOW)!.some((c) => c.guest.id === 9000)).toBe(false);
    expect(testCopies(p.servers).map((g) => g.id)).toEqual([9000]);
    const lines = backupLines(p.config, p.servers, NOW, 'en');
    expect(lines.find((l) => l.help === 'testCopy')?.command).toMatch(/(qm|pct) destroy 9000/);
  });
});
const list0 = () => imported().servers['1']!.guests.list!;

describe('the papers of a cluster that runs', () => {
  const paper = (p: ProjectData, level: 'full' | 'page' = 'full') =>
    reportMarkdown(buildReport(describedProject({ ...p, config: { ...p.config, report: { ...p.config.report, level } } }), { locale: 'en' }).report); // prettier-ignore

  it('say what is broken and what the servers do not have, also the one that is signed', () => {
    const p = imported();
    p.servers['1']!.zfs = [{ name: 'archive', well: false }] as never;
    p.config.network.bridges = [...(p.config.network.bridges ?? []), { name: 'vmbr7', note: 'Lab', vlanAware: false, subnet: '' }] as never; // prettier-ignore
    for (const text of [paper(p), reportMarkdown(handoverRecord(p, { locale: 'en' }))]) {
      expect(text).toMatch(/ZFS pool with a missing disk or errors: archive/);
      expect(text).toMatch(/vmbr7/);
      expect(text).toContain('Nobody is entered who gets the messages about failures');
    }
    expect(paper(p, 'page')).toMatch(/errors: archive/);
  });

  it('name the change that is under way, the one that waits, and an old read after one', () => {
    const { s, saved } = open();
    s().startRepair('Replace pve2', DEAD);
    expect(paper(saved())).toMatch(/A change is under way since .*\*\*Replace pve2\*\*/);
    expect(paper(saved())).toMatch(/waits meanwhile: \*\*Add pve4\*\*/);
    s().finishChange('x', 0);
    s().finishChange('y', 0);
    expect(paper(saved())).toMatch(/before the change \*\*Add pve4\*\* was finished/);
  });

  it('call a cluster that is not built a plan', () => {
    expect(paper(sampleOf('ceph-3-node'), 'page')).toContain('nothing of this runs yet');
  });
});

describe('a pool on larger disks', () => {
  /** Eight disks of 18 TB, of which the server says that 106 TB fit on them. */
  const pool = () => {
    const p = imported();
    const disks = { disks: 8, sizeTb: 18, media: 'hdd' as const };
    p.config.storage.extra = [{ ...newExtraStorage(p.config, 'local-zfs'), id: 'archive', nodes: [1], place: 'own', layout: 'raidz2', disks } as never]; // prettier-ignore
    const f = p.servers['1']!;
    const like = f.disks[0]!;
    f.disks = Array.from({ length: 8 }, (_, i) => ({ ...like, name: `sd${i}`, sizeBytes: 18e12, rotational: true })); // prettier-ignore
    f.diskUse = [{ kind: 'zfs', name: 'archive', storages: ['archive'], disks: f.disks.map((d) => d.name), layout: 'raidz2', sizeBytes: 106e12, usedBytes: 90e12 }]; // prettier-ignore
    const larger = structuredClone(p.config);
    (larger.storage.extra[0] as { disks: { sizeTb: number } }).disks.sizeTb = 20;
    return { p, larger };
  };

  it('has one size everywhere, before and after the change', () => {
    const { p, larger } = pool();
    expect(poolSize(p.config, p.servers, 'archive')).toMatchObject({ sizeTb: 106, other: false });
    const after = poolSize(larger, p.servers, 'archive')!;
    expect(Math.round(after.sizeTb)).toBe(118);
    const facts = changePicture(p.config, larger, [], {}, 'en', undefined, p.servers).facts;
    expect(facts.some((f) => f.from?.includes('106 TB') && f.to?.includes('118 TB'))).toBe(true);
  });

  it('gets its disks one by one, with the broken one first', () => {
    const { p, larger } = pool();
    p.servers['1']!.zfs = [{ name: 'archive', well: false }] as never;
    const plan = buildChangePlan(larger, { name: 'x', startedAt: new Date().toISOString(), before: p.config }, 'en', p.servers); // prettier-ignore
    expect(plan.unplanned).toEqual([]);
    const grow = plan.change.find((s) => s.id.startsWith('change.extra.archive.grow.'))!;
    expect(grow.detail).toMatch(/Begin with that one/);
    expect(grow.commands).toMatch(/zpool set autoexpand=on archive[\s\S]*zpool replace archive <OLD-DISK>/); // prettier-ignore
    // Neither Ceph nor the quorum knows about a pool.
    expect(plan.before.find((s) => s.id === 'change.before.health')!.commands).toMatch(/zpool status -x/); // prettier-ignore
    expect(plan.before.some((s) => s.id === 'change.before.backup')).toBe(true);
  });
});

describe('servers beside their design', () => {
  it('differ in the number of ports as well', () => {
    const p = imported();
    const texts = (c: ProjectData['config']) =>
      verifyServers(c, planNetwork(c), p.servers, 'en').servers[0]!.lines.filter((l) => l.state === 'fail').map((l) => l.text); // prettier-ignore
    for (const f of Object.values(p.servers)) for (const n of f.nics) n.maxMbps ??= n.speedMbps ?? 1000; // prettier-ignore
    expect(texts(p.config).filter((t) => t.startsWith('Network ports'))).toEqual([]);
    const c = structuredClone(p.config);
    c.network.nicGroups[0]!.count += 2;
    for (const own of Object.values(c.network.nodePorts ?? {})) own.nicGroups[0]!.count += 2;
    expect(texts(c).some((t) => /^Network ports: .*, the design has /.test(t))).toBe(true);
  });
});

describe('a VM that is larger after a change', () => {
  it('is among what differs', () => {
    const p = imported();
    const [g] = p.guests as [Guest];
    const facts = guestFacts(p.config, p.guests, p.guests.map((x) => (x.id === g.id ? { ...x, diskGb: x.diskGb + 100 } : x)), 'en'); // prettier-ignore
    expect(facts).toHaveLength(1);
    expect(facts[0]!.label).toMatch(new RegExp(`\\(${g.id}\\), disks`));
  });
});

describe('an address that is entered in two steps', () => {
  it('is marked in both', () => {
    const p = sampleOf('ceph-3-node');
    const c = p.config;
    c.backup = { ...c.backup, solution: 'pbs', pbsPlacement: 'dedicated', offsiteCopy: true, pbsAddress: '10.10.10.5', offsiteAddress: '10.10.10.5' } as never; // prettier-ignore
    const f = evaluate(c, {}).findings.find((x) => x.ruleId === 'network.address-conflict')!;
    expect(f.also).toContainEqual({ step: 'backup', field: 'backup.pbsAddress' });
    expect(isAbout(f, 'backup')).toBe(true);
    expect(framedFindings([f]).has('backup.offsiteAddress')).toBe(true);
  });
});

describe('what the bell calls news', () => {
  it('leaves out a read that failed and went well since', () => {
    const at = (m: number) => new Date(Date.parse('2026-12-31T08:00:00Z') + m * 60_000).toISOString(); // prettier-ignore
    const read = (id: string, state: 'done' | 'failed', m: number) => ({ id, kind: 'read' as const, state, name: 'pve1', server: 's1', since: at(m), end: at(m) }); // prettier-ignore
    const marks = { seen: '', read: new Set<string>() };
    const news = (finished: ReturnType<typeof read>[]) => newsOf({ waiting: [], finished: finished as never }, [], marks).major; // prettier-ignore
    expect(news([read('a', 'failed', 0)])).toEqual(['a']);
    expect(news([read('a', 'failed', 0), read('b', 'done', 5)])).toEqual([]);
    expect(news([read('b', 'done', 0), read('a', 'failed', 5)])).toEqual(['a']);
  });
});

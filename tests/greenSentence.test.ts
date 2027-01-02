// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describedProject } from '../src/engine/asBuilt.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { netsApart } from '../src/engine/guestCompare.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import { withServerPortOn } from '../src/engine/serverCabling.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { planForNode } from '../src/engine/networkGenerator.ts';
import { qdeviceReached } from '../src/engine/switchNet.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { notAsPlanned, provenSteps } from '../src/engine/changeChecks.ts';
import { logLines } from '../src/engine/changeLog.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { jobsApart } from '../src/engine/jobsApart.ts';
import { onServers } from '../src/engine/onServers.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { putBack, putInAgain } from '../src/engine/putBack.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { wayBack } from '../src/engine/wayBack.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';

/** Round 30: a sentence is green only over what was really compared. */

const START = '2027-01-01T10:00:00.000Z';
const LATER = '2027-01-01T11:00:00.000Z';

function grown() {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  return p;
}
const at = (
  servers: Record<string, ServerFacts>,
  when: string,
  edit: (f: ServerFacts) => void = () => undefined,
) =>
  // prettier-ignore
  Object.fromEntries(
    Object.entries(structuredClone(servers)).map(([k, f]) => {
      f.collectedAt = when;
      edit(f);
      return [k, f];
    }),
  );

describe('the backup jobs', () => {
  const p = grown();
  it('are read with their time, and compared', () => {
    expect(Object.values(p.servers)[0]!.backupJobs).toMatchObject([{ id: 'backup-1234', schedule: '22:30', storage: 'backup1', all: true }]); // prettier-ignore
    expect(jobsApart(p.config, p.servers, 'en')).toEqual([]);
    const { notCompared } = verifyServers(p.config, planNetwork(p.config), p.servers);
    expect(notCompared).not.toContain('backupJob');
  });
  it('are not compared, and that is said, where no read has them', () => {
    const old = at(p.servers, START, (f) => delete f.backupJobs);
    expect(jobsApart(p.config, old, 'en')).toBeNull();
    expect(verifyServers(p.config, planNetwork(p.config), old).notCompared).toContain('backupJob');
  });

  const target = structuredClone(p.config);
  const jobs = target.backup.jobs;
  if (jobs?.length) jobs[0]!.schedule = '19:00';
  else target.backup.schedule = '19:00';
  const change = { name: 'Later backup', startedAt: START, before: p.config };
  const plan = (reads: Record<string, ServerFacts>) =>
    buildChangePlan(target, change, 'en', reads, undefined, []);

  it('that were only ticked are named, and nothing is “as the target says”', () => {
    const reads = at(p.servers, LATER);
    const steps = plan(reads);
    const job = steps.change.find((s) => /backup\.jobs?$/.test(s.id))!;
    expect(job).toBeDefined();
    const all = new Set([...steps.before, ...steps.change].map((s) => s.key));
    const proven = (servers: Record<string, ServerFacts>) =>
      provenSteps(steps, change, target, servers, (s) => all.has(s.key), Date.parse(LATER) + 1000, 'en'); // prettier-ignore
    expect(notAsPlanned(change, target, reads, [], 'en').mine.map((l) => l.text).join()).toContain('runs at 22:30, planned at 19:00'); // prettier-ignore
    expect(proven(reads)).not.toContain('change.after.verify');
    // Done for real, the read proves both.
    const done = at(p.servers, LATER, (f) => (f.backupJobs![0]!.schedule = '19:00'));
    expect(notAsPlanned(change, target, done, [], 'en').mine).toEqual([]);
    expect(proven(done)).toContain(job.key);
  });

  it('name their way back when the change is cancelled, and a read settles it', () => {
    const did = plan(at(p.servers, LATER)).change.filter((s) => /backup\.jobs?$/.test(s.id));
    const way = wayBack(target, change, did, p.servers, [], 'en');
    expect(way.undo.join('\n')).toContain('22:30');
    const h = { left: 1, finishedAt: LATER, about: way.about };
    const night = (time: string) => at(p.servers, '2027-01-01T12:00:00.000Z', (f) => (f.backupJobs![0]!.schedule = time)); // prettier-ignore
    expect(putBack(h, night('19:00'), p.config)).toBe(false);
    expect(putBack(h, night('22:30'), p.config)).toBe(true);
    // One from before it was cancelled says nothing.
    expect(putBack(h, at(p.servers, START), p.config)).toBeNull();
  });
});

it('a backup server no server has a storage for has saved nothing', () => {
  const p = grown();
  const without = at(p.servers, LATER, (f) => {
    // Every server has this one; without any storage in it, a read tells nothing.
    f.storages = [...f.storages.filter((s) => s.type !== 'pbs'), { id: 'local', type: 'dir' }];
    f.live.storageStatus = f.live.storageStatus?.filter((s) => s.type !== 'pbs') ?? null;
    if (f.stored) f.stored = f.stored.filter((s) => s.type !== 'pbs');
  });
  const real = (servers: Record<string, ServerFacts>) =>
    onServers(p.config, planNetwork(p.config), servers).plan.derived.usesPbs;
  expect(real(p.servers)).toBe(true);
  expect(real(without)).toBe(false);
});

it('a Ceph disk taken out without a tick is found by the next read, a failed one is not blamed', () => {
  const h = { left: 0, replaced: { kind: 'osd' as const, host: 'pve2' }, osdsWere: [4, 5, 6], finishedAt: START }; // prettier-ignore
  const read = (osds: [number, boolean, boolean][]) =>
    ({ '1': { host: 'pve1', collectedAt: LATER, guests: { list: null }, live: {}, cephCluster: { osds: osds.map(([id, up, isIn]) => ({ id, host: 'pve2', up, in: isIn })) } } }) as never; // prettier-ignore
  const out = read([[4, true, true], [5, true, false], [6, true, true]]); // prettier-ignore
  expect(putBack(h, out)).toBe(false);
  expect(putInAgain(h, out)).toEqual(['ceph osd in 5']);
  expect(putBack(h, read([[4, true, true], [5, false, false], [6, true, true]]))).toBe(true); // prettier-ignore
  expect(putBack(h, read([[4, true, true], [6, true, true]]))).toBe(false); // prettier-ignore
  const entry = { name: 'x', startedAt: START, added: [], removed: [], areas: [], open: 0, note: '', ...h }; // prettier-ignore
  expect(logLines(entry, 'en', { servers: out }).join()).toContain('pve2 is out of Ceph');
  expect(logLines(entry, 'en')).toEqual(['Cancelled without a ticked step']);
});

describe('a switch that takes the QDevice along', () => {
  const four = () => {
    let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
    c.cluster.nodeCount = 4;
    c.cluster.qdevice = 'available';
    c.cluster.qdeviceDualUplink = false;
    c.cluster.qdeviceUplink = 'b';
    c.network.nicGroups = [{ count: 4, speed: '1G' }];
    // Every cable of Corosync of two servers goes to Switch B.
    for (const n of [1, 2]) {
      const p = planForNode(c, n, planNetwork(c));
      for (const a of p.assignments.filter((x) => /^corosync/.test(x.role)))
        for (const m of p.links.find((l) => l.name === a.link)!.members) c = withServerPortOn(c, n, m.ref, 1); // prettier-ignore
    }
    return c;
  };
  it('takes its vote too, in the simulation and in the design check', () => {
    const c = four();
    const plan = planNetwork(c);
    const votes = (index: number) => {
      const gone = !qdeviceReached(c, plan, { down: [index], lost: [1, 2] });
      const sim = simulateFailure(c, plan, { kind: 'switch', index });
      return { gone, lost: sim.verdict === 'outage' && sim.effects.some((e) => e.text.includes('loses quorum')) }; // prettier-ignore
    };
    // On whichever switch it hangs: two servers and its vote are not the majority of five.
    expect(votes(1)).toEqual({ gone: true, lost: true });
    const f = evaluate(c).findings.find((x) => x.ruleId === 'spof.single-uplink')!;
    expect(f.severity).toBe('critical');
    expect(f.detail).toContain('no majority any more');
  });
});

it('a VLAN on the bridge and the VNet with it are one network', () => {
  const c = createDefaultConfig(new Date(0));
  c.network.stack = 'sdn';
  c.network.sdn.zoneType = 'vlan';
  c.network.sdn.vnets = [{ ...c.network.sdn.vnets[0]!, id: 'vnet100', tag: 100 }];
  const networks = guestNetworks(c, planNetwork(c));
  const on = (bridge: string, tag: number | null) => netsApart({ network: 'vnet100', nets: [] } as never, { check: { nets: [{ bridge, tag }] } } as never, networks).length; // prettier-ignore
  expect([on('vnet100', null), on('vmbr0', 100), on('vmbr0', 101), on('vmbr0', null)]).toEqual([0, 0, 1, 1]); // prettier-ignore
});

describe('a cluster StrataProx has built, and the backup server is still to come', () => {
  const p = grown();
  delete p.config.meta.running;
  delete p.config.meta.unread;
  delete p.config.meta.answers;
  p.config.security.osdEncryption = false;
  p.config.backup.solution = 'pbs';
  p.config.backup.encrypt = true;
  p.deployed = { at: START, complete: true };
  p.servers = at(p.servers, LATER, (f) => {
    f.storages = [{ id: 'local', type: 'dir' }];
    f.live.storageStatus = [];
    delete f.stored;
    f.backupJobs = [];
  });
  const text = (level: 'overview' | 'full' | 'emergency') =>
    reportMarkdown(buildReport({ ...describedProject(p), config: { ...describedProject(p).config, report: { ...p.config.report, level, chapters: { full: { security: true } } } } }, { now: new Date(LATER) }).report); // prettier-ignore
  const say = MESSAGES.en.engine.report;

  it('has papers that claim no protection nobody has set up or confirmed', () => {
    const full = text('full');
    for (const claim of [
      say.security.planned.secondFactor,
      say.security.planned.dataDisksEncrypted,
      say.security.planned.disksEncrypted,
      say.security.planned.backupsEncrypted,
      say.security.planned.backup,
      say.security.planned.backupVerified,
    ])
      // prettier-ignore
      expect(full).not.toContain(claim);
    expect(full).toContain(say.security.open.disksPlain);
    for (const level of ['overview', 'full'] as const)
      expect(text(level)).toContain(say.summary.backups.notYet);
    expect(text('overview')).not.toContain(say.summary.backups.unknown);
  });
  it('sends nobody to a backup on the emergency sheet', () => {
    expect(text('emergency')).not.toMatch(/the oldest backups go back|restore them from a backup/i);
  });
});

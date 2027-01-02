// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { storedLines } from '../src/engine/backupState.ts';
import { guestsBack } from '../src/engine/changeGuests.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { assumedAt, openQuestions, withAnswer } from '../src/engine/confirm.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { openItems } from '../src/engine/openItems.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { pruneChange } from '../src/engine/pruneChange.ts';
import { candidates } from '../src/engine/restoreTest.ts';
import { registry, evaluate } from '../src/engine/rulesEngine.ts';
import { SCOPED_RULES } from '../src/engine/rules/scope.ts';
import { storageCapacity } from '../src/engine/storageCapacity.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { untouched } from '../src/lib/untouched.ts';
import { openRounds } from '../src/lib/openRounds.ts';
import { problemsIn, summarizeOutput } from '../src/lib/scriptOutput.ts';
import {
  backupProgress,
  deployProgress,
  stillSettingUp,
  type Deployment,
  type DeployRun,
  type DeployStep,
} from '../src/lib/serviceTypes.ts';
import type { BackupServerFacts } from '../src/model/backupFacts.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import type { Guest } from '../src/model/guests.ts';
import type { ProjectConfig, Retention } from '../src/model/schema.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { cleanConfig, splitRooms } from './helpers.ts';

describe('a check counts as passed only when it was one', () => {
  it('claims nothing for an untouched design', () => {
    const e = evaluate(createDefaultConfig());
    const passed = e.passed.map((p) => p.id);
    // No SAN, no UPS and no RAM: nothing there can be fine.
    for (const id of ['storage.multipath', 'power.short-runtime', 'compute.ha-headroom'])
      expect(passed, id).not.toContain(id);
    expect(e.unchecked.map((u) => [u.ruleId, u.field])).toContainEqual([
      'compute.ha-headroom',
      'cluster.compute.ramPerNodeGb',
    ]);
    expect(passed.filter((id) => e.unchecked.some((u) => u.ruleId === id))).toEqual([]);
  });

  it('checks once the values are there', () => {
    const c = cleanConfig();
    Object.assign(c.cluster.compute, { ramPerNodeGb: 256, plannedRamGb: 100 });
    const e = evaluate(c);
    expect(e.passed.map((p) => p.id)).toContain('compute.ram-fit');
    expect(e.unchecked.map((p) => p.ruleId)).not.toContain('compute.ram-fit');
  });

  it('has a scope only for rules that exist', () => {
    const ids = new Set(registry.map((r) => r.id));
    expect(SCOPED_RULES.filter((id) => !ids.has(id))).toEqual([]);
  });
});

describe('ZFS replication over two rooms', () => {
  const rooms = (a: number, b: number, plannedDataTb: number): ProjectConfig => {
    const c = createDefaultConfig();
    c.cluster.nodeCount = a + b;
    c.storage.primary = 'zfs-replication';
    Object.assign(c.storage.zfs, {
      place: 'own',
      layout: 'mirror',
      disksPerNode: 4,
      diskSizeTb: 2,
    });
    c.storage.plannedDataTb = plannedDataTb;
    Object.assign(c.rooms, splitRooms(a, b));
    return c;
  };
  const lost = (c: ProjectConfig, site: 0 | 1) =>
    simulateFailure(c, planNetwork(c), { kind: 'site', site });

  it('counts the space of the smaller room, as each one holds every VM', () => {
    // 4 TB per server: three servers hold 6 TB with one copy each, but room B only 4.
    expect(storageCapacity(rooms(2, 1, 0))).toMatchObject({ usableTb: 4, twoRooms: true });
    expect(storageCapacity(rooms(3, 0, 0))).toMatchObject({ usableTb: 6 });
    expect(storageCapacity(rooms(3, 0, 0))!.twoRooms).toBeUndefined();
  });

  it('does not survive a room when the copies have no place in the other one', () => {
    const c = rooms(2, 1, 5);
    const a = lost(c, 0);
    expect(a.verdict).toBe('outage');
    expect(a.effects.map((e) => e.text).join()).toContain('do not fit in room B: 5 TB');
    expect(
      lost(c, 1)
        .effects.map((e) => e.text)
        .join(),
    ).toContain('only start from copies in room A');
    expect(evaluate(c).findings.map((f) => f.ruleId)).toContain('storage.capacity');
  });

  it('replicates to the other room, not to the server next to it', () => {
    const step = (c: ProjectConfig) =>
      generateChecklist(c, planNetwork(c), 'en').find((s) => s.id === 'storage.zfs-replication')!;
    const c = rooms(2, 2, 1);
    expect(step(c).commands).toMatch(/100-0 pve3 .*\n.*101-0 pve1 /);
    expect(step(c).detail).toContain('has to be in the other room');
    expect(step(rooms(4, 0, 1)).commands).toMatch(/100-0 pve2 /);
  });
});

describe('backups', () => {
  const now = Date.parse('2026-12-24T08:00:00Z');
  const s = now / 1000;
  const guest = (id: number, backup: boolean) =>
    ({ id, name: `g${id}`, node: 'pve1', type: 'vm', memoryGb: 2, check: { backup } }) as LiveGuest;
  const stored = (id: number, verified: boolean) => ({
    ...{ id, count: 3, newest: s - 3600, verified, lastGood: verified ? s : null, damaged: 0 },
  });
  const reads = [
    {
      host: 'pve1',
      stored: [{ storage: 'pbs1', type: 'pbs', guests: [stored(100, true), stored(300, false)] }],
    },
  ] as unknown as ServerFacts[];

  it('are damaged also for a guest in no job, and that comes first', () => {
    const lines = storedLines([guest(100, true), guest(300, false)], reads, now, 'en');
    expect(lines[0]).toMatchObject({ state: 'fail', key: 'stored:damaged' });
    expect(lines[0]!.text).toContain('g300 (300)');
    // Without any job at all it is still said.
    expect(storedLines([guest(300, false)], reads, now, 'en')).toHaveLength(1);
  });

  it('are offered for a test last when they are damaged', () => {
    const servers = {
      '1': {
        ...reads[0]!,
        collectedAt: '2026-12-24T07:00:00Z',
        guests: { list: [guest(300, true), guest(100, true)] },
      } as unknown as ServerFacts,
    };
    const list = candidates(cleanConfig(), servers, undefined);
    expect(list.map((c) => [c.guest.id, c.damaged])).toEqual([
      [100, false],
      [300, true],
    ]);
  });

  const keep = (k: Partial<Retention> = {}): Retention => ({
    ...{ last: 0, daily: 0, weekly: 0, monthly: 0, yearly: 0 },
    ...k,
  });
  const server = (jobs: Partial<BackupServerFacts['jobs'][number]>[]): BackupServerFacts => ({
    ...{ collectedAt: '2026-12-24T07:00:00Z', host: 'bkp1', version: '4.1' },
    datastores: [{ name: 'store1', totalBytes: 1, usedBytes: 0, failed: false }],
    jobs: jobs.map((j) => ({
      ...{ kind: 'prune' as const, id: 'nightly', store: 'store1', remote: false },
      ...{ schedule: '02:00', end: null, ok: null },
      ...j,
    })),
  });
  const wants = (retention: Retention) => {
    const c = createDefaultConfig();
    c.backup.retention = retention;
    return c;
  };
  const runs = (p: { commands: string[] }) => p.commands.filter((l) => !l.startsWith('#')).slice(1);

  it('are never kept shorter than today without somebody choosing it', () => {
    const now14 = server([{ keep: { hourly: 0, ...keep({ daily: 14, weekly: 4, yearly: 1 }) } }]);
    const p = pruneChange(wants(keep({ daily: 7, weekly: 3, monthly: 12 })), now14, 'en');
    // The rule goes by its real name, and keeps the larger number of each.
    expect(runs(p)).toEqual([
      'proxmox-backup-manager prune-job update nightly --keep-daily 14 --keep-weekly 4 --keep-monthly 12 --keep-yearly 1',
    ]);
    expect(p.detail).toContain('Today bkp1 keeps 14 daily, 4 weekly, 1 yearly.');
    // Less is there as a comment, and takes the yearly one away for real.
    expect(p.commands.at(-1)).toBe(
      '# proxmox-backup-manager prune-job update nightly --keep-daily 7 --keep-weekly 3 --keep-monthly 12 --delete keep-yearly',
    );
    // Nothing to do when the server keeps more of everything.
    expect(runs(pruneChange(wants(keep({ daily: 7 })), now14, 'en'))).toEqual([]);
  });

  it('are not deleted by a first rule, nor by guessing', () => {
    expect(runs(pruneChange(wants(keep({ daily: 7 })), server([]), 'en'))).toEqual([]);
    const blind = pruneChange(wants(keep({ daily: 7 })), undefined, 'en');
    expect(runs(blind)).toEqual([
      expect.stringContaining('update <JOB> --keep-daily 7   # only if'),
    ]);
    const c = wants(keep({ daily: 7 }));
    c.backup.jobs = [
      {
        ...{ schedule: '21:00', storage: 'pbs1', all: true, guests: [], pool: '', node: '' },
        retention: keep({ daily: 7, weekly: 3 }),
      },
    ];
    expect(pruneChange(c, server([]), 'en').detail).toContain(
      'its backup jobs keep 7 daily, 3 weekly',
    );
  });
});

describe('the way back from a change', () => {
  const guest = (id: number, more: Partial<Guest> = {}) =>
    ({ id, name: `g${id}`, ...more }) as Guest;

  it('takes along what was planned with it, but not what is on the servers', () => {
    const before = [guest(100), guest(101)];
    const now = [guest(100, { name: 'other' }), guest(102), guest(103, { seen: true })];
    const r = guestsBack(now, before);
    expect(r.guests.map((g) => [g.id, g.name])).toEqual([
      [100, 'g100'],
      [101, 'g101'],
      [103, 'g103'],
    ]);
    expect(r.dropped).toEqual(['g102 (102)']);
    expect(r.restored).toEqual(['g100 (100)', 'g101 (101)']);
    // A change from before v2.1 has no guests of its own.
    expect(guestsBack(now, undefined).guests).toEqual(now);
  });
});

describe('a run that reports problems', () => {
  const run = (n: number, step: DeployStep, problems?: number): DeployRun => ({
    ...{ n, server: 1, step, apply: true, at: '', end: 'x', result: 'ok', refused: null, detail: '' }, // prettier-ignore
    ...(problems ? { problems } : {}),
  });
  const deployment = (runs: DeployRun[]): Deployment => ({
    ...{ project: '', cluster: '', createdAt: '', publicKey: '', open: true, runs },
    servers: [{ index: 1, hostname: 'pve1', address: '192.0.2.1', fingerprint: 'x' }],
  });

  it('is not simply done, until a later one has none', () => {
    const bad = deployment([run(3, 'cluster', 4), run(2, 'setup'), run(1, 'check')]);
    expect(deployProgress(bad)[0]).toMatchObject({ stage: 'done', left: { services: 4 } });
    const good = deployment([run(4, 'cluster'), ...bad.runs]);
    expect(deployProgress(good)[0]).toEqual({ stage: 'done', next: false, waits: null });
    const backup = { ...bad.servers[0]!, index: 0 };
    const of = [
      { ...run(2, 'backup', 1), server: 0 },
      { ...run(1, 'check'), server: 0 },
    ];
    expect(backupProgress(backup, of).left).toEqual({ backup: 1 });
  });

  it('says at the server where something is missing, not only where the script ran', () => {
    const d = deployment([{ ...run(3, 'cluster', 1), missing: { pve2: ['3 of the 4 planned OSDs (SSD).'] }, leftDisks: { pve1: ['sdb'] } }, run(2, 'setup'), run(1, 'check')]); // prettier-ignore
    const two = { ...d, servers: [...d.servers, { ...d.servers[0]!, index: 2, hostname: 'pve2' }] };
    const joined = { ...two, runs: [{ ...run(1, 'join'), server: 2 }, { ...run(1, 'setup'), server: 2 }, ...d.runs] }; // prettier-ignore
    const [first, second] = deployProgress(joined);
    expect(first).toMatchObject({ problems: 1, leftDisks: ['sdb'] });
    expect(first!.missing).toBeUndefined();
    expect(second).toMatchObject({ stage: 'done', missing: ['3 of the 4 planned OSDs (SSD).'] });
  });

  it('shows a changed DNS server among what changed, and does not rate a new plan', () => {
    const before = createDefaultProject().config;
    const after = structuredClone(before);
    after.network.addressing.dnsServer = '192.0.2.53';
    const { facts } = changePicture(before, after, [], {}, 'en');
    expect(facts).toMatchObject([{ from: before.network.addressing.dnsServer, to: '192.0.2.53' }]);
    // Of the same time, as a file is that nobody has changed here: but it is a plan.
    expect(untouched(before)).toBe(true);
    expect(untouched(after)).toBe(false);
  });

  it('keeps the firewall open that went off again, whatever a dry run says', () => {
    const before = [run(2, 'setup'), run(1, 'check')];
    const off = { ...run(3, 'cluster', 1) };
    const dry: DeployRun = { ...run(4, 'cluster'), apply: false, nothing: true, problems: 0, open: ['firewall'] }; // prettier-ignore
    expect(deployProgress(deployment([off, ...before]))[0]).toMatchObject({ problems: 1 });
    const after = deployProgress(deployment([dry, off, ...before]))[0]!;
    // Still done as a step, but with the button to run it and the reason why.
    expect(after).toMatchObject({ stage: 'done', left: { services: 1 }, open: ['firewall'] });
    const on = deployment([{ ...run(5, 'cluster') }, dry, off, ...before]);
    expect(deployProgress(on)[0]).toEqual({ stage: 'done', next: false, waits: null });
  });

  it('names disks somebody left out as a choice, not as a problem', () => {
    const chose = deployment([{ ...run(3, 'cluster'), leftOut: 2 }, run(2, 'setup'), run(1, 'check')]); // prettier-ignore
    expect(deployProgress(chose)[0]).toMatchObject({ left: { services: 2 }, chosen: 2 });
    const both = deployment([{ ...run(3, 'cluster', 1), leftOut: 2 }, ...chose.runs.slice(1)]);
    expect(deployProgress(both)[0]).toMatchObject({ left: { services: 3 } });
    expect(deployProgress(both)[0]!.chosen).toBeUndefined();
  });

  it('does not forget what somebody refused in the setup script', () => {
    const before = [run(1, 'check')];
    const refused = (open: DeployRun['open'], dry = false): DeployRun => ({
      ...run(2, 'setup'),
      ...(dry ? { apply: false, nothing: true } : {}),
      open,
    });
    for (const dry of [false, true]) {
      // Without the planned network it is not set up; the updates are a choice.
      const net = deployment([refused(['updates', 'network'], dry), ...before]);
      expect(deployProgress(net)[0]).toMatchObject({ stage: 'setup', open: ['updates', 'network'] }); // prettier-ignore
      const updates = deployment([refused(['updates'], dry), ...before]);
      expect(deployProgress(updates)[0]).toMatchObject({
        stage: 'services',
        left: { setup: 1 },
        chosen: 1,
        open: ['updates'],
      });
    }
    // It restarts now: the next run tells.
    const restarts = deployment([{ ...refused(['updates']), reboot: true }, ...before]);
    expect(deployProgress(restarts)[0]).toEqual({ stage: 'setup', next: true, waits: null });
  });

  it('knows whether servers are still being set up, when reading them would be too early', () => {
    const through = [run(3, 'cluster'), run(2, 'setup'), run(1, 'check')];
    expect(stillSettingUp(deployment(through))).toBe(false);
    expect(stillSettingUp(deployment(through.slice(1)))).toBe(true);
    // Left lying: then they can be read.
    expect(stillSettingUp({ ...deployment(through.slice(1)), open: false })).toBe(false);
    const runs = [{ ...run(4, 'cluster'), end: null, result: null }, ...through];
    expect(stillSettingUp({ ...deployment(runs), open: false })).toBe(true);
  });

  it('tells a problem from a note', () => {
    const { sshWarning, toolFailed } = MESSAGES.de.engine.script.msg;
    const text = ['== Netzwerk ==', sshWarning, toolFailed].join('\n');
    expect(problemsIn(text)).toBe(1);
    expect(summarizeOutput(text)[0]!.lines.map((l) => l.mark)).toEqual(['note', 'problem']);
  });
});

describe('what is open', () => {
  it('names a round that somebody began, and whose turn it is', () => {
    const p = createDefaultProject();
    expect(openRounds(p)).toEqual([]);
    p.updateRound = {
      ...{ startedAt: '2026-12-23T20:00:00Z', order: [2, 1, 3], done: { '2': 'x' }, skipped: [] },
      ...{ part: 'empty', since: '2026-12-23T20:00:00Z', guests: [] },
    };
    expect(openRounds(p)).toMatchObject([{ kind: 'updates', name: 'pve1', route: { view: 'updates' } }]); // prettier-ignore
  });

  it('asks about the DNS server that was left behind', () => {
    const c = createDefaultConfig();
    c.meta.confirmed = ['disks', 'ports', 'rack', 'vms', 'asOne'];
    c.network.jacks = { servers: 'sfp' };
    const ids = () => openItems(c, [], 0).flatMap((i) => (i.kind === 'confirm' ? [i.id] : []));
    expect(ids()).toEqual(['addresses']);
    Object.assign(c.network.addressing, { gateway: '192.0.2.1' });
    c.network.addressing.vlans.management.subnet = '192.0.2.0/24';
    expect(ids()).toEqual(['dns']);
    c.meta.confirmed.push('dns');
    expect(ids()).toEqual([]);
  });

  it('marks what no server tells, until somebody says that it is right', () => {
    const c = createDefaultConfig();
    expect(assumedAt(c).size).toBe(0);
    c.meta.running = true;
    c.meta.unread = ['spof.single-switch'];
    const at = assumedAt(c).get('network.switch.redundantSwitches')!;
    expect(at).toEqual({ id: 'switches', answer: 'yes' });
    const next = withAnswer(c, at.id, at.answer!);
    expect(openQuestions(next)).not.toContain('switches');
    expect(next.network).toEqual(c.network);
  });
});

describe('small things', () => {
  it('leaves a formatted price alone', () => {
    const { num } = MESSAGES.de.common;
    expect(num('3.84 TB; Listenpreis 1.110 €')).toBe('3,84 TB; Listenpreis 1.110 €');
    expect(num('1.234.500 €, 2.5 GbE')).toBe('1.234.500 €, 2,5 GbE');
  });

  it('undoes a cancelled change', () => {
    const data = new Map<string, string>();
    const store = createProjectStore({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    });
    const s = store.getState;
    s().startChange('More RAM');
    s().updateCompute({ ramPerNodeGb: 512 });
    expect(s().change?.guests).toEqual([]);
    s().cancelChange();
    expect(s().change).toBeUndefined();
    expect(s().config.cluster.compute.ramPerNodeGb).not.toBe(512);
  });
});

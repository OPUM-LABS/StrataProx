// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, describe, expect, it } from 'vitest';
import { backupNight, later, minutesOf, nightProblem } from '../src/engine/backupNight.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { changedCommands } from '../src/engine/changeUpdate.ts';
import { renderClusterScript } from '../src/engine/clusterScript.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { storageBackups } from '../src/engine/storageBackups.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { LOCALES } from '../src/i18n/types.ts';
import {
  canRemoveJob,
  productBlocked,
  withBackupNas,
  withJob,
  withNewJob,
  withoutJob,
  withoutProduct,
  withoutStorageTarget,
  withProduct,
  withRetention,
  withStorageTarget,
  withTime,
} from '../src/model/backupEdit.ts';
import {
  hasBackup,
  plannedJobs,
  retentionOf,
  storageTargets,
  WEEKLY_RETENTION,
} from '../src/model/backupTargets.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { derive } from '../src/model/derive.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { withContent, withoutStorage, withStorageId } from '../src/model/storageEdit.ts';
import { clusterSandbox, type ClusterSandbox } from './clusterSandbox.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';

const start = () => cleanConfig({ backup: { solution: 'pbs', pbsPlacement: 'dedicated' } });
const bare = () => cleanConfig({ backup: { solution: 'none', offsiteCopy: false } });
const nasOf = (c: ProjectConfig) => planStorages(c).find((p) => p.id === 'nas')!;
const step = (c: ProjectConfig, id: string) =>
  buildDeploymentPlan(c, planNetwork(c)).cluster.find((s) => s.id === id);
const finding = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);

describe('the targets of the backups', () => {
  it('come and go one by one, in any order', () => {
    let c = bare();
    expect(hasBackup(c)).toBe(false);
    c = withProduct(c, 'veeam');
    c = withProduct(c, 'pbs');
    expect(c.backup.solution).toBe('pbs+veeam');
    expect(productBlocked(c, 'other')).toBe('oneProduct');
    expect(withProduct(c, 'other')).toBe(c);
    c = withProduct(withoutProduct(c, 'veeam'), 'other');
    expect(c.backup.solution).toBe('pbs+other');
    expect(derive(c)).toMatchObject({ usesPbs: true, usesOther: true, usesVeeam: false });
    c = withoutProduct(withoutProduct(c, 'pbs'), 'other');
    expect(c.backup.solution).toBe('none');
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
  });

  it('can be a NAS alone, which counts as a backup', () => {
    const c = withBackupNas(bare());
    expect(storageTargets(c).map((p) => p.id)).toEqual(['nas']);
    expect(nasOf(c).content).toEqual(['backup']);
    expect(derive(c)).toMatchObject({ hasBackup: true, onlyStorage: true, usesPbs: false });
    // A recommendation, no longer the critical one.
    expect(finding(c, 'backup.none')!.severity).toBe('info');
    expect(finding(c, 'backup.no-offsite')!.detail).toContain('NAS');
    expect(step(c, 'backup.pbs-connect')).toBeUndefined();
    expect(step(c, 'backup.job')!.commands).toContain(
      "--id strataprox-2 --schedule '21:00' --storage nas --all 1 --prune-backups keep-daily=7,keep-weekly=4",
    );
    for (const locale of LOCALES) {
      const text = exportMarkdown({ ...createDefaultProject(), config: c }, { locale });
      expect(text).toContain('(nas)');
      expect(text).not.toMatch(/undefined|\[object/);
    }
  });

  it('beside a backup server a NAS gets one copy a week', () => {
    const c = withBackupNas(start());
    expect(plannedJobs(c).map((j) => [j.storage, j.schedule])).toEqual([
      ['pbs1', '21:00'],
      ['nas', 'sun 10:00'],
    ]);
    expect(retentionOf(c, plannedJobs(c)[0]!)).toEqual(c.backup.retention);
    expect(retentionOf(c, plannedJobs(c)[1]!)).toEqual(WEEKLY_RETENTION);
    // Without it the design is what it was: a NAS for nothing but backups goes along.
    const back = withoutStorageTarget(c, 'nas');
    expect(back.backup).toEqual(start().backup);
    expect(nasOf(back)).toBeUndefined();
    const files = withContent(c, nasOf(c), ['backup', 'iso']);
    expect(nasOf(withoutStorageTarget(files, 'nas'))).toBeDefined();
  });

  it('takes its jobs along when the storage goes, and keeps them when it is renamed', () => {
    const c = withBackupNas(start());
    expect(withoutStorage(c, nasOf(c)).backup).toEqual(start().backup);
    expect(withContent(c, nasOf(c), ['iso']).backup.jobs).toBeUndefined();
    const renamed = withStorageId(c, nasOf(c), 'vault');
    expect(storageTargets(renamed).map((p) => p.id)).toEqual(['vault']);
    expect(hasBackup(withoutStorage(withBackupNas(bare()), nasOf(withBackupNas(bare()))))).toBe(false); // prettier-ignore
  });

  it('a storage that may hold backups is no target before a job writes there', () => {
    const nas = withBackupNas(start());
    const c = withoutStorageTarget(withContent(nas, nasOf(nas), ['backup', 'iso']), 'nas');
    expect(storageTargets(c)).toEqual([]);
    expect(storageTargets(withStorageTarget(c, 'nas')).map((p) => p.id)).toEqual(['nas']);
    expect(withStorageTarget(c, 'gone')).toBe(c);
  });
});

describe('the backup jobs', () => {
  it('one plain job stays the schedule of the design', () => {
    const c = withJob(start(), 0, { schedule: '22:00' });
    expect(c.backup.schedule).toBe('22:00');
    expect(c.backup.jobs).toBeUndefined();
    expect(canRemoveJob(c)).toBe(false);
    expect(withoutJob(c, 0)).toBe(c);
  });

  it('one more has an ID of its own, never one that is taken', () => {
    let c = withNewJob(withNewJob(start()));
    expect(plannedJobs(c).map((j) => j.id)).toEqual([undefined, 'strataprox-2', 'strataprox-3']);
    c = withNewJob(withoutJob(c, 1));
    expect(plannedJobs(c).map((j) => j.id)).toEqual([undefined, 'strataprox-3', 'strataprox-2']);
  });

  it('a job that moves to a storage says itself how many stay', () => {
    const c = withBackupNas(start());
    const moved = withJob(c, 0, { storage: 'nas' });
    expect(plannedJobs(moved)[0]!.retention).not.toBeNull();
    expect(plannedJobs(withJob(moved, 0, { storage: 'pbs1' }))[0]!.retention).toBeNull();
  });

  it('the retention is that of the server, or of the job on a storage', () => {
    const c = withBackupNas(start());
    const keep = { last: 0, daily: 3, weekly: 0, monthly: 0, yearly: 0 };
    expect(withRetention(c, 0, keep).backup.retention).toEqual(keep);
    const nas = withRetention(c, 1, keep);
    expect(nas.backup.retention).toEqual(c.backup.retention);
    expect(nas.backup.jobs![1]!.retention).toEqual(keep);
  });

  it('changes by its ID on a cluster that runs, and goes by it', () => {
    const t = MESSAGES.en.engine.change.update;
    const commands = (c: ProjectConfig) => step(c, 'backup.job')!.commands!;
    const was = withBackupNas(start());
    const only = withJob(was, 1, { all: false, guests: [100] });
    const change = changedCommands(commands(was), commands(only), t);
    expect(change).toHaveLength(1);
    expect(change[0]).toMatch(/^pvesh set \/cluster\/backup\/strataprox-2 .*--vmid 100 .*--delete all$/); // prettier-ignore
    expect(changedCommands(commands(was), commands(start()), t)).toEqual([
      expect.stringMatching(/^pvesh delete \/cluster\/backup\/strataprox-2 /),
    ]);
  });

  it('the last ones to a storage are stopped by a step of their own', () => {
    const before = withBackupNas(bare());
    const change = { name: 'x', startedAt: '2026-12-27T00:00:00.000Z', before };
    const plan = buildChangePlan(withoutStorageTarget(before, 'nas'), change);
    const text = JSON.stringify(plan);
    expect(text).toContain('pvesh delete /cluster/backup/strataprox-2');
    expect(text).toContain('Stop the backups to nas');
  });
});

describe('the space of full copies', () => {
  it('counts every copy that stays', () => {
    let c = withBackupNas(bare());
    expect(storageBackups(c, 'nas')).toBeNull();
    c = { ...c, backup: { ...c.backup, dataTb: 2 } };
    const need = storageBackups(c, 'nas')!;
    expect(need.points).toBe(11);
    expect(need.mostTb).toBeCloseTo((11 * 2) / 0.8);
    expect(need.usualTb).toBeCloseTo((11 * 2 * 0.7) / 0.8);
  });

  it('is told when it does not fit, and in the copy elsewhere too', () => {
    const c = withBackupNas(bare());
    c.backup.dataTb = 2;
    expect(finding(c, 'backup.storage-size')).toBeUndefined();
    c.storage.extra[0]!.sizeTb = 18;
    expect(finding(c, 'backup.storage-size')!.severity).toBe('warning');
    c.storage.extra[0]!.sizeTb = 4;
    expect(finding(c, 'backup.storage-size')!.severity).toBe('critical');
    c.storage.extra[0]!.sizeTb = 40;
    expect(finding(c, 'backup.storage-size')).toBeUndefined();
    const copy = start();
    Object.assign(copy.backup, { dataTb: 5, offsiteCopy: true, offsiteDiskTb: 1 });
    expect(finding(copy, 'backup.storage-size')!.title).toContain('offsite');
  });
});

describe('the night of the backup server', () => {
  it('reads plain schedules only', () => {
    expect(minutesOf('21:00')).toBe(1260);
    expect(minutesOf('mon..fri 22:30')).toBe(1350);
    expect(minutesOf('*-*-* 02:00:00')).toBe(120);
    for (const s of ['hourly', '*/2:00', '8..17:00', '25:00']) expect(minutesOf(s)).toBeNull();
    expect(later('05:00', 120)).toBe('07:00');
    expect(later('sat 23:30', 60)).toBe('sat 00:30');
    expect(later('hourly', 60)).toBe('hourly');
  });

  it('is fine as it starts, and says what is in the wrong order or too close', () => {
    const c = start();
    c.backup.offsiteCopy = true;
    expect(backupNight(c)!.map((s) => s.what)).toEqual(['backup', 'prune', 'gc', 'sync']);
    expect(nightProblem(backupNight(c))).toBeNull();
    expect(finding(c, 'backup.night')).toBeUndefined();
    const early = withTime(c, 'gc', '00:30');
    expect(nightProblem(backupNight(early))).toMatchObject({ kind: 'order' });
    expect(finding(early, 'backup.night')!.severity).toBe('info');
    expect(nightProblem(backupNight(withTime(c, 'gc', '02:10')))).toMatchObject({ kind: 'close' });
    expect(nightProblem(backupNight(withTime(c, 'prune', '20:30')))).not.toBeNull();
    // Back to the usual ones nothing is kept.
    expect(withTime(early, 'gc', '03:00').backup.times).toBeUndefined();
  });

  it('stands in the commands, the copy elsewhere two hours after it was fetched', () => {
    let c = start();
    c.backup.offsiteCopy = true;
    c = withTime(withTime(c, 'gc', '04:00'), 'sync', '06:00');
    expect(step(c, 'backup.pbs-maintenance')!.commands).toContain("--gc-schedule '04:00'");
    const copy = step(c, 'backup.offsite')!.commands!;
    expect(copy).toContain("--schedule '06:00' --remove-vanished");
    expect(copy).toContain("--schedule '08:00'");
    expect(copy).toContain("--gc-schedule '09:00'");
  });

  it('of a cluster that was read is not known without its server', () => {
    const c = start();
    c.meta.running = true;
    expect(backupNight(c)).toBeNull();
    expect(finding(c, 'backup.night')).toBeUndefined();
  });
});

describe('the cluster script', SCRIPT_TEST, () => {
  let box: ClusterSandbox | undefined;
  afterEach(() => box?.cleanup());

  it('makes every job once, also those straight to a NAS', () => {
    const { config } = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0));
    config.backup.pbsAddress = '192.0.2.50';
    config.notifications.channel = 'none';
    const c = withNewJob(withBackupNas(config));
    c.storage.extra[0]!.addresses = ['192.0.2.60'];
    box = clusterSandbox(renderClusterScript(c, planNetwork(c), {})!.code);
    box.run(['--apply'], 'y\n'.repeat(30));
    const jobs = () => box!.log().filter((l) => l.includes('pvesh create /cluster/backup '));
    const first = jobs();
    expect(first).toHaveLength(3);
    expect(first[1]).toMatch(/--id strataprox-3 .*--storage pbs1/);
    expect(first[2]).toMatch(/--id strataprox-2 .*--storage nas/);
    const again = box.run(['--apply'], 'y\n'.repeat(30));
    expect(jobs()).toHaveLength(3);
    expect(again.out).toContain('= The backup job to nas (sun 10:00) exists');
  });
});

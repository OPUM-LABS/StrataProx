// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { nightReport as mailText } from '../service/nightText.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { mergeProjects, onlyPrepared } from '../src/lib/mergeProjects.ts';
import { fitOf, isEmptyDraft, withPrepared } from '../src/lib/prepared.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { stalled } from '../src/lib/stalled.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-25T10:00:00');
const cluster = (): ProjectData => {
  const p = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date('2026-12-01T08:00:00Z'));
  p.config.meta.running = true;
  return p;
};
const open = (project = cluster()) => {
  const store = createProjectStore(undefined, () => NOW);
  store.getState().loadProject(project);
  return { store, s: () => store.getState(), saved: () => pickProjectData(store.getState()) };
};

describe('a change prepared while another runs', () => {
  it('leaves the project, its open change and its servers alone', () => {
    const { s, saved } = open();
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    const before = saved();
    const id = s().prepareChange('Longer backups', 'Vera')!;
    expect(s().change?.name).toBe('Longer backups');
    s().updateBackup({ retention: { ...s().config.backup.retention, monthly: 12 } });
    s().updateCluster({ nodeCount: 5 });
    const now = saved();
    expect(now.change).toEqual(before.change);
    expect(now.config.cluster.nodeCount).toBe(4);
    expect(now.config.backup).toEqual(before.config.backup);
    expect(now.prepared).toHaveLength(1);
    expect(now.prepared![0]).toMatchObject({ id, name: 'Longer backups', by: 'Vera' });
    expect(now.prepared![0]!.config.cluster.nodeCount).toBe(5);
    expect(now.asRuns).toBeUndefined();
    s().leavePrepared();
    expect(s().preparing).toBeUndefined();
    expect(s().change?.name).toBe('Add pve4');
    expect(s().config.cluster.nodeCount).toBe(4);
    // It is a file like any other.
    const read = parseProjectFile(serializeProject(saved(), NOW));
    expect(read.ok && read.project.prepared).toEqual(saved().prepared);
  });

  it('cannot start, finish or cancel the one that runs by mistake', () => {
    const { s, saved } = open();
    s().startChange('Add pve4');
    s().prepareChange('Later');
    const before = saved();
    s().cancelChange();
    expect(s().finishChange('x')).toBeNull();
    s().startChange('Another');
    s().startRemoval('Remove', 1);
    expect(saved().change).toEqual(before.change);
    s().leavePrepared();
    // One after the other.
    expect(s().startPrepared(saved().prepared![0]!.id)).toBe(false);
  });

  it('builds on the cluster as the one that ran left it, and starts then', () => {
    const { s, saved } = open();
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    const id = s().prepareChange('Longer backups')!;
    s().updateBackup({ retention: { ...s().config.backup.retention, monthly: 12 } });
    s().leavePrepared();
    s().updateCluster({ qdevice: 'available' });
    s().finishChange('before');
    expect(s().startPrepared(id)).toBe(true);
    expect(s().change).toMatchObject({ name: 'Longer backups' });
    expect(s().change!.before.cluster).toMatchObject({ nodeCount: 4, qdevice: 'available' });
    expect(s().config.cluster).toMatchObject({ nodeCount: 4, qdevice: 'available' });
    expect(s().config.backup.retention.monthly).toBe(12);
    expect(saved().prepared).toBeUndefined();
  });

  it('does not bring back what was cancelled', () => {
    const { s } = open();
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    const id = s().prepareChange('Longer backups')!;
    s().updateBackup({ retention: { ...s().config.backup.retention, monthly: 12 } });
    s().leavePrepared();
    s().cancelChange();
    expect(s().startPrepared(id)).toBe(true);
    expect(s().config.cluster.nodeCount).toBe(3);
    expect(s().config.backup.retention.monthly).toBe(12);
  });

  it('asks which value counts when both changed the same, and takes the answer', () => {
    const { s, saved } = open();
    const id = s().prepareChange('Five servers')!;
    s().updateCluster({ nodeCount: 5 });
    s().leavePrepared();
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    s().finishChange('before');
    const p = saved().prepared![0]!;
    const fit = fitOf(p, s().config);
    expect(fit.moved).toBe(true);
    expect(fit.clashes).toEqual([{ path: ['cluster', 'nodeCount'], mine: 5, theirs: 4 }]);
    expect(s().startPrepared(id)).toBe(false);
    expect(s().openPrepared(id)).toBe(false);
    s().settlePrepared(id, withPrepared(fit.config!, fit.clashes)!);
    expect(s().startPrepared(id)).toBe(true);
    expect(s().config.cluster.nodeCount).toBe(5);
    expect(s().change!.before.cluster.nodeCount).toBe(4);
  });

  it('says when servers left meanwhile, and when nothing is in it', () => {
    const { s, saved } = open();
    s().prepareChange('Nothing');
    s().leavePrepared();
    const p = saved().prepared![0]!;
    expect(isEmptyDraft(p)).toBe(true);
    const fewer = structuredClone(s().config);
    fewer.cluster.nodeCount = 2;
    expect(fitOf(p, fewer).fewer).toBe(true);
  });

  it('goes on on this page when somebody else saves the project, and ends with it', () => {
    const { s, saved } = open();
    const id = s().prepareChange('Later')!;
    s().updateCluster({ nodeCount: 5 });
    const theirs = structuredClone(saved());
    theirs.config.backup.pbsDiskTb = 99;
    s().loadProject(theirs);
    expect(s().preparing?.id).toBe(id);
    expect(s().config.cluster.nodeCount).toBe(5);
    expect(saved().config.backup.pbsDiskTb).toBe(99);
    // Somebody took it away.
    const without = structuredClone(theirs);
    delete without.prepared;
    s().loadProject(without);
    expect(s().preparing).toBeUndefined();
    expect(s().config.cluster.nodeCount).toBe(3);
    // Another project never shows it.
    s().prepareChange('Again');
    s().loadProject(SAMPLES[1]!.build());
    expect(s().preparing).toBeUndefined();
  });

  it('can be renamed and taken away, also while it is open', () => {
    const { s, saved } = open();
    const id = s().prepareChange('Later')!;
    s().namePrepared(id, 'Much later');
    expect(s().change?.name).toBe('Much later');
    expect(saved().prepared![0]!.name).toBe('Much later');
    s().removePrepared(id);
    expect(s().preparing).toBeUndefined();
    expect(saved().prepared).toBeUndefined();
  });

  it('does not lose a new name of the project', () => {
    const { s, saved } = open();
    s().prepareChange('Later');
    s().updateMeta({ name: 'Office' });
    expect(saved().config.meta.name).toBe('Office');
    s().leavePrepared();
    expect(s().config.meta.name).toBe('Office');
  });

  it('is in no shared link', () => {
    const { s, saved } = open();
    s().prepareChange('Secret');
    expect(JSON.stringify(sharedProject(saved()))).not.toContain('Secret');
  });
});

describe('two people at once', () => {
  it('one may prepare while the other starts, goes on with or finishes a change', () => {
    const a = open();
    const base = a.saved();
    a.s().startChange('Add pve4');
    a.s().updateCluster({ nodeCount: 4 });
    const running = a.saved();
    const b = open(structuredClone(base));
    b.s().prepareChange('Longer backups', 'Ben');
    b.s().updateBackup({ changeRatePct: 7 });
    for (const [mine, theirs] of [
      [b.saved(), running],
      [running, b.saved()],
    ] as const) {
      const r = mergeProjects(base, mine, theirs)!;
      expect(r.clashes).toEqual([]);
      expect(r.project.change?.name).toBe('Add pve4');
      expect(r.project.config.cluster.nodeCount).toBe(4);
      expect(r.project.prepared?.map((p) => [p.name, p.config.backup.changeRatePct])).toEqual([
        ['Longer backups', 7],
      ]);
    }
  });

  it('is no news to the other as long as it is only prepared', () => {
    const a = open();
    const base = a.saved();
    a.s().prepareChange('Later');
    a.s().updateCluster({ nodeCount: 5 });
    expect(onlyPrepared(base, a.saved())).toBe(true);
    a.s().leavePrepared();
    a.s().startChange('Now');
    expect(onlyPrepared(base, a.saved())).toBe(false);
  });

  it('both may prepare one of their own', () => {
    const base = open().saved();
    const by = (who: string) => {
      const x = open(structuredClone(base));
      x.s().prepareChange(who, who);
      const p = x.saved();
      p.prepared![0]!.id = who;
      return p;
    };
    const r = mergeProjects(base, by('anna'), by('ben'))!;
    expect(r.project.prepared!.map((p) => p.name).sort()).toEqual(['anna', 'ben']);
  });
});

describe('the reminder', () => {
  it('stands in the nightly report, with a heading of its own', () => {
    const p = cluster();
    p.change = { name: 'Add pve4', startedAt: '2026-12-01T09:00:00.000Z', before: p.config };
    const night = nightReport(p, new Date('2026-12-20T02:30:00'), 'en', (d) => d);
    const { body, keys } = mailText('en', [], [{ id: 'p1', ...night }]);
    expect(body).toContain('Begun and not finished:\n- Change “Add pve4”');
    expect(keys.some((k) => k.startsWith('p1:stalled:change'))).toBe(true);
  });

  const on = (day: string) => new Date(`${day}T02:30:00`);
  const says = (p: ProjectData, day: string) => stalled(p, on(day), 'en', (d) => d);
  const changed = (
    over: Partial<NonNullable<ProjectData['change']>>,
    done = false,
  ): ProjectData => {
    const p = cluster();
    p.change = {
      name: 'Add pve4',
      startedAt: '2026-12-01T09:00:00.000Z',
      before: p.config,
      ...over,
    };
    if (done) p.checklistState = { 'change.before.backup': true };
    return p;
  };

  it('is silent while somebody works on the change', () => {
    expect(says(cluster(), '2026-12-25')).toEqual([]);
    expect(says(changed({ touched: '2026-12-24' }, true), '2026-12-25')).toEqual([]);
    expect(says(changed({}), '2026-12-10')).toEqual([]);
  });

  it('comes sooner once steps are done, and again only a week later', () => {
    const p = changed({ touched: '2026-12-10' }, true);
    expect(says(p, '2026-12-12')).toEqual([]);
    const [first] = says(p, '2026-12-13');
    expect(first!.text).toContain('Add pve4');
    expect(first!.text).toContain('1 step done, nothing for 3 days');
    // The same matter, so no second message, until the week is over.
    expect(says(p, '2026-12-19')[0]!.key).toBe(first!.key);
    expect(says(p, '2026-12-20')[0]!.key).not.toBe(first!.key);
    // Nothing done yet: two weeks.
    expect(says(changed({}), '2026-12-14')).toEqual([]);
    expect(says(changed({}), '2026-12-15')).toHaveLength(1);
  });

  it('waits until the day somebody gave, and asks on it', () => {
    const p = changed({ waitUntil: '2026-12-20', waitFor: 'delivery of pve4' }, true);
    expect(says(p, '2026-12-19')).toEqual([]);
    expect(says(p, '2026-12-20')[0]!.text).toContain('delivery of pve4');
    expect(says(p, '2026-12-21')).toEqual([]);
    expect(says(p, '2026-12-23')).toHaveLength(1);
  });

  it('comes the next morning for a server that is out, and after a week for a VM nobody confirmed', () => {
    const p = cluster();
    p.updateRound = {
      ...{ startedAt: '2026-12-10T09:00:00.000Z', since: '2026-12-10T09:00:00.000Z' },
      ...{ order: [1, 2, 3], done: {}, skipped: [], part: 'update', guests: [] },
    };
    expect(says(p, '2026-12-10')).toEqual([]);
    expect(says(p, '2026-12-11')).toHaveLength(1);
    const m = cluster();
    m.moves = [
      { id: 'm1', name: 'web', state: 'moved', day: '2026-12-10', disks: [] },
    ] as unknown as ProjectData['moves'];
    expect(says(m, '2026-12-16')).toEqual([]);
    expect(says(m, '2026-12-17')[0]!.text).toContain('web');
  });

  it('never speaks of a prepared change', () => {
    const { s, saved } = open();
    s().prepareChange('Later');
    expect(says(saved(), '2027-06-01')).toEqual([]);
  });

  it('starts anew with every step and every edit, and not with what is prepared', () => {
    const { s, saved } = open();
    s().startChange('Add pve4');
    expect(saved().change!.touched).toBeUndefined();
    s().prepareChange('Later');
    s().updateCluster({ nodeCount: 5 });
    s().leavePrepared();
    expect(saved().change!.touched).toBeUndefined();
    s().setChecklistStep('change.before.health', true);
    expect(saved().change!.touched).toBe('2026-12-25');
    s().setWait('2027-01-20', ' delivery ');
    expect(saved().change).toMatchObject({ waitUntil: '2027-01-20', waitFor: 'delivery' });
    s().setWait('', '');
    expect(saved().change!.waitUntil).toBeUndefined();
  });
});

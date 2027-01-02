// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { diffProjects } from '../src/engine/changePlan.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { intervalsOf, isAdjusted } from '../src/engine/tasks.ts';
import { calendarFile } from '../src/lib/calendarFile.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { dueAfter, dueNow, routinesOf } from '../src/lib/routines.ts';
import { ProjectDataSchema, type OwnTask } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { cleanConfig } from './helpers.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const TODAY = '2026-12-22';
function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}
const open = (running = false) => {
  const store = createProjectStore(memory(), () => NOW);
  store.getState().loadProject({
    ...pickProjectData(store.getState()),
    config: cleanConfig(running ? { meta: { running: true } } : {}),
  });
  const s = () => store.getState();
  const plan = () => buildDeploymentPlan(s().config, planNetwork(s().config));
  return {
    s,
    plan,
    step: (id: string) => plan().operate.find((x) => x.id === id),
    list: (today = TODAY) => routinesOf(plan().operate, s().routinesDone, today, s().taskLog),
    valid: () => ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(s()))).success,
  };
};
const task = (t: Partial<OwnTask> = {}): Omit<OwnTask, 'id'> => ({
  ...{ title: 'Renew the certificate', text: '', commands: '', who: '' },
  ...{ every: 'year', start: '2027-01-10' },
  ...t,
});

describe('changed predefined tasks', () => {
  it('take another interval, a person and a note, and go back to how they come', () => {
    const p = open();
    p.s().adjustTask('operate.disk-health', {
      every: 'twoWeeks',
      who: 'Anna',
      note: 'Also the PBS',
    });
    expect(p.step('operate.disk-health')).toMatchObject({
      ...{ every: 'twoWeeks', who: 'Anna', note: 'Also the PBS' },
    });
    expect(isAdjusted(p.s().config, 'operate.disk-health')).toBe(true);
    expect(p.valid()).toBe(true);
    p.s().adjustTask('operate.disk-health', null);
    expect(p.step('operate.disk-health')!.every).toBe('month');
    expect(p.s().config.operations.adjusted).toBeUndefined();
  });

  it('change the setting of the design where it has one', () => {
    const p = open();
    expect(intervalsOf('operate.updates')).toEqual(['week', 'month', 'quarter']);
    p.s().adjustTask('operate.updates', { every: 'week', who: 'Anna' });
    expect(p.s().config.operations.updateEvery).toBe('week');
    expect(p.s().config.operations.adjusted).toEqual({ 'operate.updates': { who: 'Anna' } });
    p.s().adjustTask('operate.updates', null);
    expect(p.s().config.operations.updateEvery).toBe('month');
    expect(isAdjusted(p.s().config, 'operate.updates')).toBe(false);
  });

  it('can be switched off and on again', () => {
    const p = open();
    p.s().adjustTask('operate.capacity', { off: true });
    expect(p.step('operate.capacity')).toBeUndefined();
    expect(p.plan().switchedOff.map((x) => x.id)).toEqual(['operate.capacity']);
    p.s().adjustTask('operate.capacity', { off: false });
    expect(p.step('operate.capacity')).toBeDefined();
    expect(p.plan().switchedOff).toEqual([]);
  });

  it('are no change to the cluster, with and without an open one', () => {
    const p = open(true);
    const before = structuredClone(p.s().config);
    p.s().adjustTask('operate.updates', { every: 'week' });
    p.s().saveTask(task());
    expect(p.s().asRuns).toBeUndefined();
    expect(diffProjects(before, p.s().config)).toEqual({ items: [], unplanned: [] });
    p.s().startChange('Add');
    p.s().saveTask(task({ title: 'During the change' }));
    p.s().cancelChange();
    expect(p.s().config.operations.own!.map((t) => t.title)).toEqual([
      'Renew the certificate',
      'During the change',
    ]);
  });
});

describe('own tasks', () => {
  it('come up on their first day, then in their interval', () => {
    const p = open();
    p.s().saveTask(task({ every: 'month' }));
    const row = (today: string) => p.list(today).find((r) => r.step.id === 'own.1')!;
    expect(row(TODAY)).toMatchObject({ state: 'later', due: '2027-01-10', last: null });
    expect(row('2027-01-10').state).toBe('today');
    p.s().recordRoutine('own.1', '2027-01-12', { title: 'Renew the certificate' });
    expect(row('2027-01-13')).toMatchObject({ state: 'later', due: '2027-02-12' });
    expect(p.valid()).toBe(true);
  });

  it('that are done once are over afterwards', () => {
    const p = open();
    p.s().saveTask(task({ every: null, start: '2026-12-20' }));
    expect(p.list().find((r) => r.step.own)!.state).toBe('overdue');
    p.s().recordRoutine('own.1', TODAY);
    expect(p.list().find((r) => r.step.own)!.state).toBe('done');
    expect(dueNow(p.list())).toEqual([]);
  });

  it('are changed and deleted, and never take the number of a deleted one', () => {
    const p = open();
    p.s().saveTask(task());
    p.s().saveTask({ ...task({ title: 'Renamed' }), id: 'own.1' });
    expect(p.s().config.operations.own).toHaveLength(1);
    p.s().recordRoutine('own.1', TODAY, { title: 'Renamed' });
    p.s().deleteTask('own.1');
    expect(p.s().config.operations.own).toBeUndefined();
    expect(p.s().routinesDone).toEqual({});
    // The log still says what was done.
    expect(p.s().taskLog).toHaveLength(1);
    p.s().saveTask(task());
    expect(p.s().config.operations.own![0]!.id).toBe('own.2');
  });
});

describe('the log', () => {
  it('keeps who did it and what came of it; a problem stays on top until it is well', () => {
    const p = open();
    const id = 'operate.ceph-health';
    p.s().recordRoutine(id, '2026-12-20', { who: 'Anna', result: 'problem', note: 'osd.4 slow' });
    const [first] = p.list();
    expect(first).toMatchObject({ state: 'problem', entry: { who: 'Anna', note: 'osd.4 slow' } });
    expect(dueNow(p.list())).toHaveLength(1);
    p.s().recordRoutine(id, TODAY, { who: 'Ben' });
    expect(p.list().find((r) => r.step.id === id)).toMatchObject({ state: 'later', last: TODAY });
    // Without the newest entry the one before it counts again.
    p.s().deleteLogEntry(1);
    expect(p.list()[0]!.state).toBe('problem');
    p.s().recordRoutine(id, null);
    expect(p.s().routinesDone).toEqual({});
    expect(p.s().checklistState[id]).toBe(false);
  });

  it('takes an entry for an earlier day without moving the next one back', () => {
    const p = open();
    const id = 'operate.backup-check';
    p.s().recordRoutine(id, TODAY);
    p.s().recordRoutine(id, '2026-12-10');
    expect(p.s().routinesDone![id]).toBe(TODAY);
    // A date from before there was a log is corrected by the first entry.
    const old = open();
    old.s().loadProject({ ...pickProjectData(old.s()), routinesDone: { [id]: TODAY } });
    old.s().recordRoutine(id, '2026-12-10');
    expect(old.s().routinesDone![id]).toBe('2026-12-10');
  });

  it('is a chapter only when asked for, as it names people', () => {
    const p = open();
    p.s().adjustTask('operate.disk-health', { who: 'Anna', note: 'Also the PBS' });
    p.s().saveTask(task({ title: 'Clean the filters' }));
    p.s().saveTask(task({ title: 'Call the electrician', every: null }));
    p.s().recordRoutine('own.1', TODAY, { title: 'Clean the filters', who: 'Ben', note: 'Dusty' });
    p.s().updateReport({ level: 'full' });
    const text = () =>
      reportMarkdown(buildReport(pickProjectData(p.s()), { locale: 'en', now: NOW }).report);
    expect(text()).not.toContain('Maintenance log');
    expect(text()).toContain('Responsible: Anna');
    expect(text()).toContain('Also the PBS');
    expect(text()).toContain('Clean the filters');
    expect(text()).not.toContain('Call the electrician');
    p.s().updateReport({ chapters: { full: { taskLog: true } } });
    expect(text()).toMatch(/\| 22 Dec 2026 \| Clean the filters \| Ben \| In order: Dusty \|/);
  });
});

describe('a shared link', () => {
  it('leaves out who does what, own tasks, the log and the history', async () => {
    const p = open();
    p.s().adjustTask('operate.disk-health', { every: 'week', who: 'Anna', note: 'Ask Ben' });
    p.s().saveTask(task({ title: 'Our own task' }));
    p.s().recordRoutine('operate.disk-health', TODAY, { who: 'Anna', note: 'Ticket 42' });
    p.s().startChange('Swap');
    p.s().finishChange('before');
    p.s().setHistoryNote(0, 'Ticket 43');
    const project = pickProjectData(p.s());
    const r = await decodeShare(await encodeShare(project));
    if (!r.ok) throw new Error(r.error.kind);
    expect(JSON.stringify(r.project)).not.toMatch(/Anna|Ben|Ticket|Our own task/);
    expect(r.project.config.operations.adjusted).toEqual({
      'operate.disk-health': { every: 'week' },
    });
    // The project itself keeps everything.
    expect(project.config.operations.own).toHaveLength(1);
  });
});

describe('days', () => {
  it('counts the new intervals', () => {
    expect(dueAfter('2026-12-31', 'day')).toBe('2027-01-01');
    expect(dueAfter('2026-12-22', 'twoWeeks')).toBe('2027-01-05');
    expect(dueAfter('2026-08-31', 'halfYear')).toBe('2027-02-28');
  });
});

describe('the calendar file', () => {
  const p = open();
  p.s().saveTask(task({ title: 'Zertifikat; prüfen, «neu» ' + 'x'.repeat(80), who: 'Anna, Büro' }));
  p.s().saveTask(task({ title: 'Month end', every: 'month', start: '2027-01-31' }));
  p.s().saveTask(task({ title: 'Once', every: null, start: '2027-03-01', commands: 'secret 10' }));
  p.s().recordRoutine('operate.backup-check', '2026-12-01');
  const file = calendarFile(p.list(), {
    ...{ project: 'Lab', of: '2026-01-01T00:00:00Z', today: TODAY, now: NOW },
    text: (who) => `${who}\nIn StrataProx`,
  });
  const unfolded = file.replace(/\r\n /g, '');
  const events = unfolded.split('BEGIN:VEVENT').slice(1);
  const event = (title: string) => events.find((e) => e.includes(title))!;

  it('keeps to the format', () => {
    expect(file.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(file.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of file.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(events).toHaveLength(p.list().length);
    expect(new Set(unfolded.match(/^UID:.*$/gm)).size).toBe(events.length);
    expect(event('Zertifikat')).toContain('SUMMARY:Lab: Zertifikat\\; prüfen\\, «neu» ');
    expect(event('Zertifikat')).toContain('DESCRIPTION:Anna\\, Büro\\nIn StrataProx');
  });

  it('repeats each task in its interval, also at the end of a month', () => {
    expect(event('Zertifikat')).toContain(
      'DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270111',
    );
    expect(event('Zertifikat')).toContain('RRULE:FREQ=MONTHLY;INTERVAL=12\r\n');
    expect(event('Month end')).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(event('Once')).not.toContain('RRULE');
    // Late: from today on.
    expect(event('Check the backups')).toContain('DTSTART;VALUE=DATE:20261222');
  });

  it('holds no commands', () => {
    expect(file).not.toMatch(/secret|pvesm|ceph -s/);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan, isTest, planProgress } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { FILED, handoverList, isInstalled, onceSteps, openSteps } from '../src/lib/handover.ts';
import { planNext } from '../src/lib/planNext.ts';
import { dueAfter, dueNow, localDay, routinesOf } from '../src/lib/routines.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

const { config } = createDefaultProject();
const plan = buildDeploymentPlan(config, planNetwork(config));
const all = [plan.prepare, ...plan.perNode, plan.cluster, plan.verify, plan.operate].flat();
const ticksOf = (steps: { key: string }[]) => Object.fromEntries(steps.map((s) => [s.key, true]));
const memory = () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} });

describe('when a routine is due again', () => {
  it('counts weeks and calendar months, and stays in the month it means', () => {
    expect(dueAfter('2026-12-28', 'week')).toBe('2027-01-04');
    expect(dueAfter('2026-12-15', 'month')).toBe('2027-01-15');
    expect(dueAfter('2027-01-31', 'month')).toBe('2027-02-28');
    expect(dueAfter('2026-11-30', 'quarter')).toBe('2027-02-28');
    expect(dueAfter('2028-02-29', 'year')).toBe('2029-02-28');
  });

  it('takes the day of the reader, not of Greenwich', () => {
    expect(localDay(new Date(2026, 11, 21, 23, 59))).toBe('2026-12-21');
    expect(localDay(new Date(2026, 11, 22, 0, 1))).toBe('2026-12-22');
  });

  it('puts what is due first, the longest overdue on top, then what has no date', () => {
    const list = (today: string, done: Record<string, string>) =>
      routinesOf(plan.operate, done, today).map((r) => `${r.step.id.slice(8)} ${r.state}`);
    // Weekly: backups and Ceph; monthly: updates and disks; the others have no date.
    const done = {
      'operate.backup-check': '2026-12-14',
      'operate.ceph-health': '2026-12-10',
      'operate.updates': '2026-12-01',
    };
    expect(list('2026-12-21', done)).toEqual([
      'ceph-health overdue',
      'backup-check today',
      'pbs-check never',
      'restore-test never',
      'disk-health never',
      'capacity never',
      'lifecycle never',
      'updates later',
    ]);
    expect(dueNow(routinesOf(plan.operate, done, '2026-12-21'))).toHaveLength(2);
    // The step that is done once is no routine.
    expect(list('2026-12-21', {}).some((x) => x.startsWith('firewall-on'))).toBe(false);
  });
});

describe('the dates of the routines in the project', () => {
  it('tick the routine, go into its file and away again', async () => {
    const store = createProjectStore(memory());
    store.getState().recordRoutine('operate.updates', '2026-12-21');
    const s = store.getState();
    expect(s.checklistState).toEqual({ 'operate.updates': true });
    const data = ProjectDataSchema.parse(pickProjectData(s));
    expect(data.routinesDone).toEqual({ 'operate.updates': '2026-12-21' });
    expect(ProjectDataSchema.safeParse({ ...data, routinesDone: { x: 'yesterday' } }).success).toBe(
      false,
    );
    const shared = await decodeShare(await encodeShare(data));
    expect(shared.ok && shared.project.routinesDone).toBeUndefined();
    s.recordRoutine('operate.updates', null);
    expect(store.getState().routinesDone).toEqual({});
    expect(store.getState().checklistState['operate.updates']).toBe(false);
    s.recordRoutine('operate.updates', '2026-12-21');
    s.loadProject(createDefaultProject());
    expect(store.getState().routinesDone).toBeUndefined();
  });

  it('are the next thing once everything is set up', () => {
    const next = (ticks: Record<string, boolean>, due: string[]) =>
      planNext({ plan, ticks, fromApp: false, deployment: false, failing: [], due }).task;
    expect(next(ticksOf(all), ['operate.updates'])).toEqual({
      ...{ kind: 'due', keys: ['operate.updates'] },
    });
    expect(next(ticksOf(all), [])).toEqual({ kind: 'done' });
    // Before that, setting up goes first.
    expect(next({}, ['operate.updates'])).toMatchObject({ kind: 'step' });
  });
});

describe('the list for the handover', () => {
  it('asks for what has to be kept outside the cluster', () => {
    const item = (ready: [number, number]) => list({ ready }).find((x) => x.id === 'ready');
    expect(item([1, 3])).toMatchObject({ done: false, count: [1, 3] });
    expect(item([3, 3])).toMatchObject({ done: true });
    // A lab needs no paper on the wall.
    expect(item([0, 0])).toBeUndefined();
  });

  type Input = Parameters<typeof handoverList>[0];
  const list = (i: Partial<Input> = {}) =>
    handoverList({
      ...{ plan, ticks: {}, routinesDone: undefined, findings: 0, change: false },
      ...{ deployment: null, ready: [0, 0], signed: false, running: false, ...i },
    });
  const open = (i?: Partial<Input>) =>
    list(i).flatMap((x) => (x.done ? [] : [`${x.id} ${x.count.join('/')}`]));
  const waits = (i?: Partial<Input>) =>
    Object.fromEntries(list(i).flatMap((x) => (x.after ? [[x.id, x.after]] : [])));

  it('counts what is left', () => {
    const tests = plan.verify.filter(isTest);
    const routines = plan.operate.filter((s) => s.every);
    const once = onceSteps(plan);
    const steps = all.length - tests.length - routines.length - once.length - 1;
    expect(open({ findings: 3, deployment: 'ends' })).toEqual([
      // It ends where the servers are set up, before what is left by hand.
      'deployment 1/2',
      `steps 0/${steps}`,
      `once 0/${once.length}`,
      `tests 0/${tests.length}`,
      'findings 3/3',
      `routines 0/${routines.length}`,
      'record 0/0',
      'filed 0/0',
    ]);
    const passed = ticksOf(tests.slice(1));
    expect(open({ ticks: passed })).toContain(`tests ${tests.length - 1}/${tests.length}`);
    expect(open({ routinesDone: { 'operate.updates': '2026-12-21' } })).toContain(
      `routines 1/${routines.length}`,
    );
  });

  it('counts the steps as the plan does, and names every one that is open', () => {
    const ticks = ticksOf([...plan.prepare, ...plan.perNode.flat()]);
    const item = list({ ticks }).find((x) => x.id === 'steps')!;
    const [done, total] = item.count;
    // With the tests and the filing, that is the number on the Overview.
    expect({ done, total: total + plan.verify.length }).toEqual(planProgress(plan, ticks));
    const open = openSteps(plan, ticks, false);
    expect(open).toHaveLength(total - done);
    expect(open.map((o) => o.step.key)).toEqual(plan.cluster.map((s) => s.key));
    expect(openSteps(plan, {}, false).find((o) => o.stage === 'node')).toMatchObject({
      ...{ node: 1, host: plan.nodes[0]!.hostname },
    });
    expect(openSteps(plan, {}, true).map((o) => o.step.key)).toEqual(
      plan.verify.filter(isTest).map((s) => s.key),
    );
  });

  it('has what needs people or VMs after the deployment, and HA only once there are VMs', () => {
    const ids = (p: typeof plan) => onceSteps(p).map((s) => s.id);
    expect(ids(plan)).toEqual([
      'operate.firewall-on',
      'security.2fa',
      'operate.test-message',
      'ha.resources',
    ]);
    const read = (list: unknown[]) =>
      ({ 1: { host: 'pve1', collectedAt: '', live: {}, disks: [], guests: { list } } }) as never;
    const network = planNetwork(config);
    const empty = buildDeploymentPlan(config, network, 'en', read([]));
    expect(ids(empty)).not.toContain('ha.resources');
    // Nor is there a backup to look at or to bring back: that waits, and nobody has to say it was done.
    const states = Object.fromEntries(
      routinesOf(empty.operate, undefined, '2026-12-21').map((r) => [r.step.id, r.state]),
    );
    expect(states).toMatchObject({
      'operate.restore-test': 'waits',
      'operate.backup-check': 'waits',
      'operate.updates': 'never',
    });
    const count = (p: typeof plan, done?: Record<string, string>) =>
      list({ plan: p, routinesDone: done }).find((x) => x.id === 'routines')!.count[1];
    expect(count(plan) - count(empty)).toBe(2);
    expect(count(empty, { 'operate.restore-test': '2026-12-21' })).toBe(count(empty) + 1);
    const every = [empty.prepare, ...empty.perNode, empty.cluster, empty.verify, empty.operate].flat(); // prettier-ignore
    const but = ticksOf(every.filter((s) => !s.waits));
    const input = { plan: empty, ticks: but, fromApp: false, deployment: false, failing: [], due: [] }; // prettier-ignore
    expect(planNext(input).task).toEqual({ kind: 'done' });
    expect(ids(buildDeploymentPlan(config, network, 'en', read([{ id: 100 }])))).toContain(
      'ha.resources',
    );
  });

  it('is done when nothing is left', () => {
    expect(open({ ticks: ticksOf(all), signed: true, deployment: 'none' })).toEqual([]);
    expect(open({ ticks: { ...ticksOf(all), [FILED]: false }, signed: true })).toEqual([
      'filed 0/0',
    ]);
  });

  it('has no steps for a cluster that ran before; its tests are asked for and hold up nothing', () => {
    expect(list({ running: true }).find((x) => x.id === 'record')!.after).toBeUndefined();
    const tests = plan.verify.filter(isTest).map((x) => x.key);
    expect(open({ running: true, tried: new Set(tests) }).join()).not.toContain('tests');
    expect(list({ running: true, deployment: 'ends' }).map((x) => x.id)).toEqual([
      'findings',
      'tests',
      'routines',
      'record',
    ]);
    expect(waits({ running: true })).toEqual({});
  });

  it('opens once something is installed, not for what is prepared', () => {
    expect(isInstalled(plan, {}, false)).toBe(false);
    expect(isInstalled(plan, ticksOf(plan.prepare), false)).toBe(false);
    expect(isInstalled(plan, { [plan.perNode[0]![0]!.key]: true }, false)).toBe(true);
    expect(isInstalled(plan, { [plan.cluster[0]!.key]: true }, false)).toBe(true);
    expect(isInstalled(plan, {}, true)).toBe(true);
  });

  it('has the record signed after the tests, and filed after that', () => {
    expect(waits()).toEqual({ record: 'steps', filed: 'record' });
    // What is done once after the deployment does not hold it up.
    const setUp = [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster];
    expect(waits({ ticks: ticksOf(setUp) })).toEqual({ record: 'tests', filed: 'record' });
    const tested = ticksOf(all.filter((s) => s.id !== FILED));
    // Open warnings do not hold it up: they are its open points.
    expect(waits({ ticks: tested, findings: 2 })).toEqual({ filed: 'record' });
    expect(waits({ ticks: tested, signed: true })).toEqual({});
  });

  it('puts an open change first', () => {
    const l = list({ change: true, running: true });
    expect(l[0]).toMatchObject({ id: 'change', done: false });
    expect(l.find((x) => x.id === 'record')!.after).toBe('change');
  });

  it('keeps the day of the signature with the project, not in a link', async () => {
    const store = createProjectStore(memory());
    store.getState().setRecordSigned('2026-12-22');
    const project = pickProjectData(store.getState());
    expect(project.recordSigned).toBe('2026-12-22');
    const file = parseProjectFile(serializeProject(project));
    expect(file.ok && file.project.recordSigned).toBe('2026-12-22');
    const shared = await decodeShare(await encodeShare(project));
    expect(JSON.stringify(shared)).not.toContain('recordSigned');
    store.getState().setRecordSigned(null);
    expect(pickProjectData(store.getState())).not.toHaveProperty('recordSigned');
    // Another project has not been signed.
    store.getState().setRecordSigned('2026-12-22');
    store.getState().resetProject();
    expect(store.getState().recordSigned).toBeUndefined();
  });
});

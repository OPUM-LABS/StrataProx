// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan, isTest, prepareGroup } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { notReady, serverParts, toBeReady } from '../src/lib/handProgress.ts';
import { planNext } from '../src/lib/planNext.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

const { config } = createDefaultProject();
const plan = buildDeploymentPlan(config, planNetwork(config));
const ticksOf = (steps: { key: string }[]) => Object.fromEntries(steps.map((s) => [s.key, true]));
const NOW = new Date('2026-12-21T09:00:00Z');
const memory = () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} });

describe('preparation in parts', () => {
  it('sorts every step into hardware, network or installation', () => {
    const of = (g: string) => plan.prepare.filter((s) => prepareGroup(s) === g).map((s) => s.id);
    expect(of('hardware')).toEqual(['prep.firmware', 'prep.virtualization', 'prep.hba']);
    expect(of('network')).toEqual(['prep.switches', 'prep.dns-ntp']);
    expect(of('install')).toEqual(['install.iso', 'install.media']);
  });
});

describe('servers set up by hand', () => {
  const states = (i: number, ticks: Record<string, boolean>) =>
    serverParts(plan.perNode[i]!, ticks).map((p) => `${p.id} ${p.state}`);

  it('shows how far each one is', () => {
    expect(states(0, {})).toEqual(['install now', 'script later', 'check later']);
    expect(states(0, { 'install.nodes@1': true })).toEqual([
      'install done',
      'script now',
      'check later',
    ]);
    expect(states(1, { 'install.nodes@1': true })[0]).toBe('install now');
  });

  it('waits with the cluster script for Proxmox VE and the setup script, not for the check', () => {
    expect(notReady(plan, {})).toEqual([0, 1, 2]);
    const first = ticksOf(toBeReady(plan.perNode[0]!));
    expect(notReady(plan, first)).toEqual([1, 2]);
    expect(states(0, first)).toEqual(['install done', 'script done', 'check now']);
  });
});

describe('tests of the Verify stage', () => {
  const tests = plan.verify.filter(isTest);

  it('are all but the filing of the documents, the failover tests in their parts', () => {
    expect(plan.verify.filter((s) => !isTest(s)).map((s) => s.id)).toEqual(['validate.document']);
    const s = tests.find((x) => x.id === 'validate.fail-switch-a')!;
    expect(s.test!.action).toContain('power Switch A off');
    expect(s.detail).toContain(s.test!.expect);
  });

  it('count a restore that worked for the routine too', () => {
    const store = createProjectStore(memory(), () => NOW);
    store.getState().recordTest('validate.restore', 'failed', '');
    expect(store.getState().routinesDone?.['operate.restore-test']).toBeUndefined();
    store
      .getState()
      .recordTest('validate.restore', 'passed', '', { at: '2026-12-26T12:00:00.000Z' });
    expect(store.getState().routinesDone).toEqual({ 'operate.restore-test': '2026-12-26' });
  });

  it('keep their result: passed is ticked, not passed stays open, both can be taken back', () => {
    const store = createProjectStore(memory(), () => NOW);
    const [a, b] = [tests[0]!, tests[1]!];
    store.getState().recordTest(a.key, 'passed', ' 40 s ');
    store.getState().recordTest(b.key, 'failed', '');
    const s = store.getState();
    expect(s.checklistState).toEqual({ [a.key]: true, [b.key]: false });
    expect(s.testResults![a.key]).toEqual({
      result: 'passed',
      note: '40 s',
      at: NOW.toISOString(),
    });
    // It is part of the project, and of its file.
    expect(ProjectDataSchema.parse(pickProjectData(s)).testResults).toEqual(s.testResults);
    s.clearTest(a.key);
    expect(store.getState().checklistState[a.key]).toBe(false);
    expect(store.getState().testResults![a.key]).toBeUndefined();
    s.resetChecklist();
    expect(store.getState().testResults).toBeUndefined();
  });

  it('do not go over to another project', () => {
    const store = createProjectStore(memory(), () => NOW);
    store.getState().recordTest(tests[0]!.key, 'passed', '');
    store.getState().loadProject(createDefaultProject());
    expect(store.getState().testResults).toBeUndefined();
  });

  it('come up again before the others when they did not pass', () => {
    const ticks = ticksOf([...plan.prepare, ...plan.perNode.flat(), ...plan.cluster]);
    const next = (failedTests: string[], more: { key: string }[] = []) =>
      planNext({
        plan,
        ticks: { ...ticks, ...ticksOf(more) },
        fromApp: false,
        deployment: false,
        failing: [],
        failedTests,
      }).task;
    expect(next([])).toMatchObject({ step: { key: tests[0]!.key } });
    expect(next([tests[1]!.key])).toMatchObject({ step: { key: tests[1]!.key } });
    const rest = plan.verify.slice(1);
    expect(next([tests[0]!.key], rest)).toMatchObject({ step: { key: tests[0]!.key } });
  });

  it('are in the handover record, and not in a shared link', async () => {
    const project = createDefaultProject();
    project.config.report.chapters = { overview: { handover: true } };
    project.checklistState = { [tests[0]!.key]: true, [tests[1]!.key]: false };
    project.testResults = {
      [tests[0]!.key]: { result: 'passed', at: NOW.toISOString(), note: 'back after 40 s' },
      [tests[1]!.key]: { result: 'failed', at: NOW.toISOString(), note: 'LACP was off' },
    };
    const { report } = buildReport(project, { locale: 'en', now: NOW });
    const text = JSON.stringify(report.chapters.find((c) => c.id === 'handover'));
    expect(text).toContain('back after 40 s');
    expect(text).toContain('LACP was off');
    const shared = await decodeShare(await encodeShare(project, { now: NOW }));
    expect(shared.ok).toBe(true);
    expect(JSON.stringify(shared).includes('LACP was off')).toBe(false);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isDone, isTest, type DeploymentPlan, type PlanStep } from '../engine/deploymentPlan.ts';

/** What is left before the installation is handed over, read from the project. */
export type HandoverId =
  | 'change'
  | 'deployment'
  | 'steps'
  | 'once'
  | 'tests'
  | 'broken'
  | 'findings'
  | 'ready'
  | 'routines'
  | 'record'
  | 'filed';

export interface HandoverItem {
  id: HandoverId;
  done: boolean;
  /** Left, or done of all, as the item counts. */
  count: [number, number];
  /** Its turn has not come: this one is first. */
  after?: HandoverId;
}

export const FILED = 'validate.document';

/** A step that is not ticked, and where it stands. */
export interface OpenStep {
  stage: 'prepare' | 'node' | 'cluster' | 'verify';
  step: PlanStep;
  /** Of one server: its number and name. */
  node?: number;
  host: string;
}

/** What is left in the plan: its steps, or its tests. */
export function openSteps(
  plan: DeploymentPlan,
  ticks: Record<string, boolean>,
  tests: boolean,
): OpenStep[] {
  const all: OpenStep[] = tests
    ? plan.verify.filter(isTest).map((step) => ({ stage: 'verify', step, host: '' }))
    : [
        ...plan.prepare.map((step): OpenStep => ({ stage: 'prepare', step, host: '' })),
        ...plan.perNode.flatMap((steps, i) =>
          steps.map((step): OpenStep => ({
            ...{ stage: 'node', step, node: i + 1, host: plan.nodes[i]!.hostname },
          })),
        ),
        ...plan.cluster.map((step): OpenStep => ({ stage: 'cluster', step, host: '' })),
      ];
  return all.filter((o) => !isDone(ticks, o.step.key));
}

/** What is left in the Verify stage: its tests, and filing the documents. */
export const openVerify = (plan: DeploymentPlan, ticks: Record<string, boolean>): OpenStep[] =>
  plan.verify
    .filter((step) => !isDone(ticks, step.key))
    .map((step) => ({ stage: 'verify', step, host: '' }));

/** Done once after the deployment, on the page “Operation”: no steps of the plan. */
export const onceSteps = (plan: Pick<DeploymentPlan, 'operate'>): PlanStep[] =>
  plan.operate.filter((s) => !s.every && !s.own);

/**
 * Whether there is an installation to hand over: a step on a server or the cluster is done, or
 * the servers show it. What is prepared before that is no installation yet.
 */
export const isInstalled = (
  plan: DeploymentPlan,
  ticks: Record<string, boolean>,
  running: boolean,
  /** A deployment from the app has a server connected: Proxmox VE is on it. */
  connected = false,
): boolean =>
  running ||
  connected ||
  plan.alreadyDone.some((d) => d.reason === 'cluster') ||
  [...plan.perNode.flat(), ...plan.cluster].some((s) => isDone(ticks, s.key));

export function handoverList({
  plan,
  ticks,
  routinesDone,
  findings,
  broken = [0, 0],
  deployment,
  ready,
  signed,
  running,
  change,
  outdated = false,
  tried = new Set<string>(),
}: {
  plan: DeploymentPlan;
  ticks: Record<string, boolean>;
  routinesDone: Record<string, string> | undefined;
  /** Open critical findings and warnings. */
  findings: number;
  /** Points that need somebody and a day: those that have both, of all. */
  broken?: [number, number];
  /** One from the app is open and `under` way, or only still to be ended; null where there can be none. */
  deployment: 'under' | 'ends' | 'none' | null;
  /** Kept outside the cluster for the day it is lost: done, of all; none = not asked for. */
  ready: [number, number];
  /** The handover record is signed. */
  signed: boolean;
  /** Imported from servers in use: the steps that set them up do not count. */
  running: boolean;
  /** A change is open: neither the cluster nor its documents are as they will be. */
  change: boolean;
  /** A change was finished after the documents were filed. */
  outdated?: boolean;
  /** Tests with a result, also one that was not passed. */
  tried?: ReadonlySet<string>;
}): HandoverItem[] {
  const tests = plan.verify.filter(isTest);
  // Without a guest there is no backup to look at or to restore: that waits for the first one.
  const known = (key: string) => !!routinesDone?.[key] || isDone(ticks, key);
  const routines = plan.operate.filter((s) => s.every && (!s.waits || known(s.key)));
  // The tests, what comes after the deployment and filing the documents are items of their own.
  const steps = [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster];
  const once = onceSteps(plan);
  const of = (list: { key: string }[], done: (key: string) => boolean): [number, number] => [
    list.filter((s) => done(s.key)).length,
    list.length,
  ];
  const ticked = (key: string) => isDone(ticks, key);
  const all = (id: HandoverId, count: [number, number]): HandoverItem => ({
    ...{ id, count, done: count[0] === count[1] },
  });
  const none: [number, number] = [0, 0];
  const ofTests: HandoverItem[] =
    tests.length === 0
      ? []
      : running
        ? // Of a cluster in use nobody has to fail everything: what was not passed is an open point.
          [{ ...all('tests', of(tests, ticked)), done: tests.every((s) => ticked(s.key) || tried.has(s.key)) }] // prettier-ignore
        : [all('tests', of(tests, ticked))];
  const list: HandoverItem[] = [
    ...(change ? [{ id: 'change' as const, done: false, count: none }] : []),
    // Where the servers are set up, the deployment ends before what is left by hand.
    ...(deployment === null || running
      ? []
      : [all('deployment', [deployment === 'none' ? 2 : deployment === 'ends' ? 1 : 0, 2])]),
    ...(running ? [] : [all('steps', of(steps, ticked))]),
    ...(running || once.length === 0 ? [] : [all('once', of(once, ticked))]),
    // Of a cluster in use the open points come first: a test switches something off on purpose.
    ...(running ? [] : ofTests),
    ...(broken[1] > 0 ? [all('broken', broken)] : []),
    { id: 'findings', done: findings === 0, count: [findings, findings] },
    ...(running ? ofTests : []),
    // Known to someone: done once, or ticked as one was before it kept a date.
    ...(routines.length === 0 ? [] : [all('routines', of(routines, known))]),
    // Last before the signature: what came before it still changes the file and the sheet.
    ...(ready[1] === 0 ? [] : [all('ready', ready)]),
  ];
  // The record holds the results of the tests, and what is filed is the signed record.
  const first = list.find((i) => !i.done && (running ? ['change'] : ['change', 'steps', 'tests']).includes(i.id))?.id; // prettier-ignore
  list.push({ id: 'record', done: signed, count: none, ...(first ? { after: first } : {}) });
  if (!running || outdated)
    list.push({
      ...{ id: 'filed', count: none },
      done: !outdated && plan.verify.some((s) => s.id === FILED && ticked(s.key)),
      ...(signed ? {} : { after: 'record' as const }),
    });
  return list;
}

import { isDone, isTest, type DeploymentPlan } from '../engine/deploymentPlan.ts';

/** What is left before the installation is handed over, read from the project. */
export type HandoverId =
  'change' | 'steps' | 'tests' | 'findings' | 'routines' | 'deployment' | 'record' | 'filed';

export interface HandoverItem {
  id: HandoverId;
  done: boolean;
  /** Left, or done of all, as the item counts. */
  count: [number, number];
  /** Its turn has not come: this one is first. */
  after?: HandoverId;
}

export const FILED = 'validate.document';

/**
 * Whether there is an installation to hand over: a step on a server or the cluster is done, or
 * the servers show it. What is prepared before that is no installation yet.
 */
export const isInstalled = (
  plan: DeploymentPlan,
  ticks: Record<string, boolean>,
  running: boolean,
): boolean =>
  running ||
  plan.alreadyDone.some((d) => d.reason === 'cluster') ||
  [...plan.perNode.flat(), ...plan.cluster].some((s) => isDone(ticks, s.key));

export function handoverList({
  plan,
  ticks,
  routinesDone,
  findings,
  deployment,
  signed,
  running,
  change,
}: {
  plan: DeploymentPlan;
  ticks: Record<string, boolean>;
  routinesDone: Record<string, string> | undefined;
  /** Open critical findings and warnings. */
  findings: number;
  /** A deployment from the app is still open; null where there can be none. */
  deployment: boolean | null;
  /** The handover record is signed. */
  signed: boolean;
  /** Imported from servers in use: the steps that set them up do not count. */
  running: boolean;
  /** A change is open: neither the cluster nor its documents are as they will be. */
  change: boolean;
}): HandoverItem[] {
  const tests = plan.verify.filter(isTest);
  const routines = plan.operate.filter((s) => s.every);
  // The tests, the routines and filing the documents are items of their own.
  const steps = [
    ...plan.prepare,
    ...plan.perNode.flat(),
    ...plan.cluster,
    ...plan.operate.filter((s) => !s.every && !s.own),
  ];
  const of = (list: { key: string }[], done: (key: string) => boolean): [number, number] => [
    list.filter((s) => done(s.key)).length,
    list.length,
  ];
  const ticked = (key: string) => isDone(ticks, key);
  const all = (id: HandoverId, count: [number, number]): HandoverItem => ({
    ...{ id, count, done: count[0] === count[1] },
  });
  const none: [number, number] = [0, 0];
  const list: HandoverItem[] = [
    ...(change ? [{ id: 'change' as const, done: false, count: none }] : []),
    ...(running ? [] : [all('steps', of(steps, ticked))]),
    ...(running || tests.length === 0 ? [] : [all('tests', of(tests, ticked))]),
    { id: 'findings', done: findings === 0, count: [findings, findings] },
    // Known to someone: done once, or ticked as one was before it kept a date.
    all(
      'routines',
      of(routines, (k) => !!routinesDone?.[k] || ticked(k)),
    ),
    ...(deployment === null || running
      ? []
      : [{ id: 'deployment' as const, done: !deployment, count: none }]),
  ];
  // The record holds the results of the tests, and what is filed is the signed record.
  const first = list.find((i) => !i.done && ['change', 'steps', 'tests'].includes(i.id))?.id;
  list.push({ id: 'record', done: signed, count: none, ...(first ? { after: first } : {}) });
  if (!running)
    list.push({
      ...{ id: 'filed', count: none },
      done: plan.verify.some((s) => s.id === FILED && ticked(s.key)),
      ...(signed ? {} : { after: 'record' as const }),
    });
  return list;
}

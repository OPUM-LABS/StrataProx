import { isDone, isTest, type DeploymentPlan } from '../engine/deploymentPlan.ts';

/** What is left before the installation is handed over, read from the project. */
export type HandoverId =
  'steps' | 'tests' | 'findings' | 'routines' | 'deployment' | 'record' | 'filed';

export interface HandoverItem {
  id: HandoverId;
  done: boolean;
  /** Left, or done of all, as the item counts. */
  count: [number, number];
}

export const FILED = 'validate.document';

export function handoverList({
  plan,
  ticks,
  routinesDone,
  findings,
  deployment,
  record,
  running,
}: {
  plan: DeploymentPlan;
  ticks: Record<string, boolean>;
  routinesDone: Record<string, string> | undefined;
  /** Open critical findings and warnings. */
  findings: number;
  /** A deployment from the app is still open; null where there can be none. */
  deployment: boolean | null;
  /** The handover record is a chapter of the document. */
  record: boolean;
  /** Imported from servers in use: the steps that set them up do not count. */
  running: boolean;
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
  const filed = plan.verify.some((s) => s.id === FILED && ticked(s.key));
  return [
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
      : [{ id: 'deployment' as const, done: !deployment, count: [0, 0] as [number, number] }]),
    { id: 'record', done: record, count: [0, 0] },
    ...(running ? [] : [{ id: 'filed' as const, done: filed, count: [0, 0] as [number, number] }]),
  ];
}

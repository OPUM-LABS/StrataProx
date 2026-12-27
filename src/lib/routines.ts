import type { PlanStep } from '../engine/deploymentPlan.ts';
import type { Interval, TaskLog } from '../model/schema.ts';

/**
 * Tasks of the Operation page: when each was last done and when it is due again. `problem`: the
 * last time something was wrong, so it stays on top until it is done well. `done`: a single one
 * that is over.
 */
export type RoutineState =
  | 'problem'
  | 'overdue'
  | 'today'
  | 'never'
  | 'later'
  /** For the first guest. */
  | 'waits'
  | 'done';

export interface Routine {
  step: PlanStep;
  /** Null = once, on its day. */
  every: Interval | null;
  /** Days as YYYY-MM-DD; null = no date was kept. */
  last: string | null;
  due: string | null;
  state: RoutineState;
  /** The newest entry of the log; missing for a date from before there was one. */
  entry?: TaskLog;
}

const MONTHS: Partial<Record<Interval, number>> = { month: 1, quarter: 3, halfYear: 6, year: 12 };
const DAYS: Partial<Record<Interval, number>> = { day: 1, week: 7, twoWeeks: 14 };
const day = (d: Date) => d.toISOString().slice(0, 10);

/** The day in the reader's own time zone. */
export const localDay = (d = new Date()): string =>
  day(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));

/** The same day of a later month, or its last one: a month after January 31 is February 28. */
export function dueAfter(last: string, every: Interval): string {
  const [y, m, d] = last.split('-').map(Number) as [number, number, number];
  const days = DAYS[every];
  if (days) return day(new Date(Date.UTC(y, m - 1, d + days)));
  const month = m - 1 + MONTHS[every]!;
  const end = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return day(new Date(Date.UTC(y, month, Math.min(d, end))));
}

const ORDER: RoutineState[] = ['problem', 'overdue', 'today', 'never', 'later', 'waits', 'done'];

/** The newest entry of each task; of the same day, the one recorded last. */
export function newestEntries(log: readonly TaskLog[]): Map<string, TaskLog> {
  const out = new Map<string, TaskLog>();
  for (const e of log) {
    const known = out.get(e.task);
    if (!known || e.day >= known.day) out.set(e.task, e);
  }
  return out;
}

/** What needs doing first comes first; the plan's order within. */
export function routinesOf(
  steps: PlanStep[],
  done: Record<string, string> | undefined,
  today: string,
  log: readonly TaskLog[] = [],
): Routine[] {
  const entries = newestEntries(log);
  return steps
    .flatMap((step): Routine[] => {
      // A one-time step of the plan is ticked where it stands.
      if (!step.every && !step.own) return [];
      const every = step.every ?? null;
      const last = done?.[step.key] ?? null;
      const entry = entries.get(step.key);
      const due = last ? every && dueAfter(last, every) : (step.start ?? null);
      const state: RoutineState =
        last && entry?.result === 'problem'
          ? 'problem'
          : last && !every
            ? 'done'
            : !due
              ? step.waits
                ? 'waits'
                : 'never'
              : due < today
                ? 'overdue'
                : due === today
                  ? 'today'
                  : 'later';
      return [{ step, every, last, due, state, ...(entry ? { entry } : {}) }];
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.due ?? '').localeCompare(b.due ?? ''),
    );
}

/** Due by their date, or gone wrong; one without a date is not counted: nobody knows when it is. */
export const dueNow = (list: Routine[]): Routine[] =>
  list.filter((r) => r.state === 'problem' || r.state === 'overdue' || r.state === 'today');

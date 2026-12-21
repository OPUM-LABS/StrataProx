import type { PlanStep } from '../engine/deploymentPlan.ts';
import type { Interval } from '../model/schema.ts';

/** Routines of the Operate stage: when each was last done and when it is due again. */
export type RoutineState = 'overdue' | 'today' | 'never' | 'later';

export interface Routine {
  step: PlanStep;
  /** Days as YYYY-MM-DD; null = no date was kept. */
  last: string | null;
  due: string | null;
  state: RoutineState;
}

const MONTHS: Record<Exclude<Interval, 'week'>, number> = { month: 1, quarter: 3, year: 12 };
const day = (d: Date) => d.toISOString().slice(0, 10);

/** The day in the reader's own time zone. */
export const localDay = (d = new Date()): string =>
  day(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));

/** The same day of a later month, or its last one: a month after January 31 is February 28. */
export function dueAfter(last: string, every: Interval): string {
  const [y, m, d] = last.split('-').map(Number) as [number, number, number];
  if (every === 'week') return day(new Date(Date.UTC(y, m - 1, d + 7)));
  const month = m - 1 + MONTHS[every];
  const end = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return day(new Date(Date.UTC(y, month, Math.min(d, end))));
}

const ORDER: RoutineState[] = ['overdue', 'today', 'never', 'later'];

/** What needs doing first comes first; the plan's order within. */
export function routinesOf(
  steps: PlanStep[],
  done: Record<string, string> | undefined,
  today: string,
): Routine[] {
  return steps
    .flatMap((step): Routine[] => {
      if (!step.every) return [];
      const last = done?.[step.key] ?? null;
      const due = last && dueAfter(last, step.every);
      const state = !due ? 'never' : due < today ? 'overdue' : due === today ? 'today' : 'later';
      return [{ step, last, due, state }];
    })
    .sort(
      (a, b) =>
        ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.due ?? '').localeCompare(b.due ?? ''),
    );
}

/** Due by their date; one without a date is not counted, as nobody knows when it is. */
export const dueNow = (list: Routine[]): Routine[] =>
  list.filter((r) => r.state === 'overdue' || r.state === 'today');

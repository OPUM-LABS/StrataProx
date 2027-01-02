// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  DEFAULT_OPERATIONS,
  INTERVALS,
  type Interval,
  type OwnTask,
  type ProjectConfig,
  type TaskAdjustment,
} from '../model/schema.ts';
import type { PlanStep } from './deploymentPlan.ts';

/**
 * The tasks of the Operation page: those that follow from the design, adjusted as the user wants
 * them, and the user's own. Commands of own tasks are only shown and copied, never run. Pure.
 */

/** Two intervals are a setting of the design, which the documents and the review use too. */
const IN_DESIGN = {
  'operate.updates': { key: 'updateEvery', every: ['week', 'month', 'quarter'] },
  'operate.restore-test': { key: 'restoreTestEvery', every: ['month', 'quarter', 'year'] },
} as const;
type InDesign = keyof typeof IN_DESIGN;
const inDesign = (id: string): id is InDesign => Object.hasOwn(IN_DESIGN, id);

/** The intervals a task can have. */
export const intervalsOf = (id: string): readonly Interval[] =>
  inDesign(id) ? IN_DESIGN[id].every : INTERVALS;

export const isOwn = (key: string): boolean => /^own\.\d+$/.test(key);

const ownStep = (t: OwnTask): PlanStep => ({
  id: t.id,
  key: t.id,
  phase: 'operate',
  kind: 'hand',
  title: t.title,
  detail: t.text,
  ...(t.commands.trim() ? { commands: t.commands } : {}),
  files: [],
  ...(t.every ? { every: t.every } : {}),
  ...(t.start ? { start: t.start } : {}),
  ...(t.who ? { who: t.who } : {}),
  own: true,
});

/** The steps of the Operate phase as adjusted, then the own tasks; and those switched off. */
export function adjustedSteps(
  config: ProjectConfig,
  steps: PlanStep[],
): { on: PlanStep[]; off: PlanStep[] } {
  const { adjusted = {}, own = [] } = config.operations;
  const on: PlanStep[] = [];
  const off: PlanStep[] = [];
  for (const s of steps) {
    // Only what comes round again: a one-time step is ticked, or it is not.
    const a = s.every ? adjusted[s.id] : undefined;
    const step: PlanStep = a
      ? {
          ...s,
          ...(a.every ? { every: a.every } : {}),
          ...(a.who ? { who: a.who } : {}),
          ...(a.note ? { note: a.note } : {}),
          ...(a.byHand ? { byHand: true as const } : {}),
        }
      : s;
    (a?.off ? off : on).push(step);
  }
  return { on: [...on, ...own.map(ownStep)], off };
}

/** Whether a predefined task differs from how it comes. */
export function isAdjusted(config: ProjectConfig, id: string): boolean {
  const a = config.operations.adjusted?.[id];
  if (a && Object.keys(a).length > 0) return true;
  return inDesign(id) && config.operations[IN_DESIGN[id].key] !== DEFAULT_OPERATIONS[IN_DESIGN[id].key]; // prettier-ignore
}

/** The project with an adjusted task; null puts it back to how it comes. */
export function withAdjustment(
  config: ProjectConfig,
  id: string,
  patch: TaskAdjustment | null,
): ProjectConfig {
  const operations = { ...config.operations };
  const all = { ...operations.adjusted };
  const { every, ...rest } = patch ?? {};
  const next: TaskAdjustment = patch ? { ...all[id], ...rest } : {};
  if (inDesign(id)) {
    const { key, every: allowed } = IN_DESIGN[id];
    const value = patch ? every : DEFAULT_OPERATIONS[key];
    if (value && (allowed as readonly Interval[]).includes(value))
      Object.assign(operations, { [key]: value });
  } else if (every) next.every = every;
  // Nothing is kept that says nothing.
  for (const k of ['off', 'who', 'note', 'byHand'] as const) if (!next[k]) delete next[k];
  if (Object.keys(next).length > 0) all[id] = next;
  else delete all[id];
  if (Object.keys(all).length > 0) operations.adjusted = all;
  else delete operations.adjusted;
  return { ...config, operations };
}

/** The project with an own task, new or changed. */
export function withOwnTask(config: ProjectConfig, task: OwnTask): ProjectConfig {
  const own = config.operations.own ?? [];
  return {
    ...config,
    operations: {
      ...config.operations,
      own: own.some((t) => t.id === task.id)
        ? own.map((t) => (t.id === task.id ? task : t))
        : [...own, task],
    },
  };
}

export function withoutOwnTask(config: ProjectConfig, id: string): ProjectConfig {
  const { own = [], ...operations } = config.operations;
  const left = own.filter((t) => t.id !== id);
  return { ...config, operations: { ...operations, ...(left.length ? { own: left } : {}) } };
}

/** An ID no task had before: the log still names those that were deleted. */
export function nextTaskId(config: ProjectConfig, known: Iterable<string>): string {
  const used = [...(config.operations.own ?? []).map((t) => t.id), ...known].map((k) =>
    isOwn(k) ? Number(k.slice(4)) : 0,
  );
  return `own.${Math.max(0, ...used) + 1}`;
}

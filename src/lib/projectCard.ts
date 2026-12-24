import { isBuilt } from '../engine/changePicture.ts';
import { buildDeploymentPlan, planProgress } from '../engine/deploymentPlan.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { evaluate } from '../engine/rulesEngine.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { openRounds, type OpenRound } from './openRounds.ts';
import { liveWarnings, operationOf, problemsOf, runningState, unknownOf } from './operation.ts';
import type { Route } from './routes.ts';
import { riskRoutines } from './risks.ts';
import { dueNow, localDay, routinesOf } from './routines.ts';

/** What the Projects page says about a project without opening it. Pure. */

export type ProjectState = 'planned' | 'building' | 'running';

export interface ProjectCard {
  state: ProjectState;
  /** The cluster stands, maybe with steps left. */
  inUse: boolean;
  /** The cluster as it runs, without an open change. */
  config: ProjectConfig;
  /** Name of the open change. */
  change: string | null;
  score: number;
  critical: number;
  warnings: number;
  /** Steps of the deployment plan. */
  progress: { done: number; total: number };
  /** What the last read found wrong, and the tasks that are due; once the cluster stands. */
  problems: number;
  due: number;
  /** When the servers were last read, '' = never; an old read tells no problems. */
  readAt: string;
  stale: boolean;
  /** Things the last read could not tell. */
  unknown: number;
  /** Rounds that somebody began on the servers and did not finish. */
  rounds: OpenRound[];
}

/** `deploying`: StrataProx is setting its servers up. */
export function projectCard(
  project: ProjectData,
  now: Date,
  locale: Locale,
  deploying = false,
): ProjectCard {
  const { config, servers, checklistState, riskAcceptances, guests } = project;
  const running = runningState(project).config;
  const plan = buildDeploymentPlan(config, planNetwork(config), locale, servers);
  const { counts, score, findings } = evaluate(
    ...([config, riskAcceptances, undefined, locale, servers, guests] as const),
  );
  const progress = planProgress(plan, checklistState);
  const inUse = isBuilt(running, servers, checklistState);
  // The checks afterwards may stay open; the steps before them make the cluster.
  const setup = planProgress({ ...plan, verify: [] }, checklistState);
  const finished = running.meta.running === true || setup.done === setup.total;
  const state: ProjectState =
    inUse && finished && !deploying
      ? 'running'
      : inUse || deploying || progress.done > 0
        ? 'building'
        : 'planned';
  const health = operationOf(project, now.getTime(), locale);
  return {
    state,
    inUse,
    config: running,
    change: project.change?.name ?? null,
    score,
    critical: counts.critical,
    warnings: counts.warning,
    progress: { done: progress.done, total: progress.total },
    problems:
      inUse && !health.stale ? problemsOf(health).length + liveWarnings(findings).length : 0,
    due: inUse
      ? dueNow([
          ...routinesOf(plan.operate, project.routinesDone, localDay(now), project.taskLog),
          ...riskRoutines(findings, localDay(now), locale),
        ]).length
      : 0,
    readAt: health.readAt,
    stale: health.stale,
    unknown: unknownOf(health).length,
    rounds: openRounds(project).filter((r) => r.kind !== 'change'),
  };
}

/** Where work on a project goes on. */
export function homeOf(state: ProjectState): Route {
  if (state === 'running') return { view: 'operation' };
  if (state === 'building') return { view: 'output', tab: 'overview' };
  return { view: 'wizard', step: 'servers' };
}

/** `name`, with a number when another project has it already. */
export function freeName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(name)) return name;
  let n = 2;
  while (names.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

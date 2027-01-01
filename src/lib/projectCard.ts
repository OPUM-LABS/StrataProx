import { straysOf } from './strays.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import { leftKey } from '../engine/changeLog.ts';
import { byUrgency } from './verdict.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { isInUse } from './inUse.ts';
import { builtConfig } from '../engine/asBuilt.ts';
import { isBuilt } from '../engine/changePicture.ts';
import { buildDeploymentPlan, planProgress, shownProgress } from '../engine/deploymentPlan.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { rulesDuring, evaluate } from '../engine/rulesEngine.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { openRounds, type OpenRound } from './openRounds.ts';
import { liveWarnings, operationOf, problemsOf, runningState, unknownOf } from './operation.ts';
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
  /** Cancelled changes with steps still done on the servers, in words. */
  left: string[];
  /** The worst of them in words; '' = nothing is wrong. */
  worst: string;
  due: number;
  /** When the servers were last read, '' = never; an old read tells no problems. */
  readAt: string;
  stale: boolean;
  /** Tasks that come round again and that nobody has ever done. */
  never: number;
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
  /** Its contracts and warranties that end. */
  ends = 0,
): ProjectCard {
  const { checklistState, riskAcceptances, guests } = project;
  const inUseNow = isInUse(project);
  const runs = runningState(project);
  const running = runs.config;
  // Before that, a change is a part of the plan.
  const { config, servers } = inUseNow ? runs : project;
  const plan = buildDeploymentPlan(config, planNetwork(config), locale, servers);
  const { counts, score, findings } = evaluate(
    ...([
      builtConfig(config, project),
      riskAcceptances,
      rulesDuring(project.change),
      locale,
      servers,
      guests,
      project.moves,
    ] as const),
  );
  const progress = planProgress(plan, checklistState);
  const inUse = isBuilt(running, runs.servers, checklistState, project.deployed);
  // The checks afterwards may stay open; the steps before them make the cluster.
  const setup = planProgress({ ...plan, verify: [] }, checklistState);
  const finished = inUseNow || setup.done === setup.total;
  const state: ProjectState =
    inUse && finished && !deploying
      ? 'running'
      : inUse || deploying || progress.done > 0
        ? 'building'
        : 'planned';
  const health = operationOf(project, now.getTime(), locale);
  const wrong = byUrgency(problemsOf(health));
  const t = MESSAGES[locale].home.open;
  const strays = project.updateRound ? null : straysOf(project);
  /** Given up, and part of it is on the servers: it waits for somebody, however long ago. */
  const left = (project.history ?? []).filter((h) => h.left && !project.handover?.points?.[leftKey(h)]?.settled).map((h) => t.left(h.name, h.left!)); // prettier-ignore
  return {
    state,
    inUse,
    config: running,
    change: project.change?.name ?? null,
    score,
    critical: counts.critical,
    warnings: counts.warning,
    progress: shownProgress(plan, checklistState),
    // Also from an old read: what was broken then is broken until somebody has seen it repaired.
    problems: inUse ? wrong.length + liveWarnings(findings).length : 0,
    // The text of a line can hold a command, which is of no use here.
    worst: inUse ? [...wrong.map(plain), ...liveWarnings(findings).map((f) => f.title), ''][0]! : '', // prettier-ignore
    left: [...(strays ? [t.strays(strays.guests.length, strays.host)] : []), ...left],
    never: inUse ? routinesOf(plan.operate, project.routinesDone, localDay(now), project.taskLog).filter((r) => r.every && !r.last && !r.due && r.state !== 'waits').length : 0, // prettier-ignore
    due: inUse
      ? dueNow([
          ...routinesOf(plan.operate, project.routinesDone, localDay(now), project.taskLog),
          ...riskRoutines(findings, localDay(now), locale),
        ]).length + ends
      : 0,
    readAt: health.readAt,
    stale: health.stale,
    unknown: unknownOf(health).length,
    rounds: openRounds(project).filter((r) => r.kind !== 'change' && r.kind !== 'waits'),
  };
}

const plain = (l: CheckLine): string => l.text.replace(/ `[^`]+`$/, '');

/** `name`, with a number when another project has it already. */
export function freeName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(name)) return name;
  let n = 2;
  while (names.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

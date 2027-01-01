import { builtConfig } from '../engine/asBuilt.ts';
import { forecastLines } from '../engine/forecast.ts';
import type { DaySummary } from '../engine/readHistory.ts';
import { isBuilt } from '../engine/changePicture.ts';
import { buildDeploymentPlan } from '../engine/deploymentPlan.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { isProvable, provenTasks } from '../engine/readTasks.ts';
import { openReady, readiness, type ReadyItem } from '../engine/readiness.ts';
import { rulesDuring, evaluate } from '../engine/rulesEngine.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData, TaskLog } from '../model/schema.ts';
import { liveWarnings, operationOf, problemsOf, runningState } from './operation.ts';
import { riskRoutines } from './risks.ts';
import { stalled } from './stalled.ts';
import { dueNow, localDay, routinesOf } from './routines.ts';
import { entryTexts, withLog } from './taskLog.ts';

/**
 * What a read of the servers does for a project: it completes the tasks it proves, and says what
 * needs someone. The self-hosted service does it at night, the page after a read. Both come to
 * the same project, so neither overwrites the other. Pure.
 */

/** Its tasks are those of the cluster as it runs: what a change will bring needs nobody yet. */
const planOf = (p: ProjectData, locale: Locale) => {
  const { config, servers } = runningState(p);
  return buildDeploymentPlan(config, planNetwork(config), locale, servers);
};

/**
 * The project with an entry in its log for each task that is due and that the read shows as
 * done; null when there is none. What a person found wrong stays until a person says it is well.
 */
export function completeTasks(project: ProjectData, now: Date): ProjectData | null {
  const state = runningState(project);
  if (!isBuilt(state.config, state.servers, project.checklistState, project.deployed)) return null;
  const proven = new Set<string>(
    provenTasks(state.config, state.servers, now.getTime(), 'en', project.backupServer),
  );
  if (proven.size === 0) return null;
  const today = localDay(now);
  const { operate } = planOf(project, 'en');
  const due = routinesOf(operate, project.routinesDone, today, project.taskLog)
    .filter((r) => r.state === 'overdue' || r.state === 'today' || r.state === 'never')
    .map((r) => r.step);
  const once = operate.filter((s) => !s.every && !s.own && !project.checklistState[s.key]);
  let next = project;
  for (const s of [...once, ...due]) {
    if (s.byHand || !isProvable(s.id) || !proven.has(s.id)) continue;
    const entry: TaskLog = {
      ...{ task: s.key, title: '', day: today, who: '', result: 'ok', note: '', by: 'read' },
    };
    next = { ...next, ...withLog(next, s.key, [...(next.taskLog ?? []), entry]) };
  }
  return next === project ? null : next;
}

export interface NightItem {
  /** The same as long as it is the same matter, whatever its text counts. */
  key: string;
  text: string;
}
export interface NightReport {
  project: string;
  problems: NightItem[];
  /** Tasks that are due. */
  due: NightItem[];
  /** What would be missing if the cluster were lost (engine/readiness.ts). */
  ready: NightItem[];
  /** Begun and not going on (lib/stalled.ts). */
  stalled: NightItem[];
  /** What the read completed today. */
  done: string[];
}

/**
 * What is open for the case of a loss and not told already: guests without a good backup are
 * among the problems, nobody can answer for Veeam or another product here, and an accepted risk is decided.
 */
function openForLoss(
  project: ProjectData,
  now: Date,
  accepted: ReadonlySet<string>,
  locale: Locale,
): NightItem[] {
  const { config, servers } = runningState(project);
  if (!isBuilt(config, servers, project.checklistState, project.deployed)) return [];
  const t = MESSAGES[locale].projects.ready;
  const told = (i: ReadyItem) =>
    i.names !== undefined ||
    i.why === 'veeam' ||
    i.why === 'other' ||
    (i.why === 'none' && accepted.has('backup.none')) ||
    (i.id === 'offsite' && accepted.has('backup.no-offsite'));
  return openReady(readiness(project, { now: now.getTime(), service: true }))
    .filter((i) => !told(i))
    .map((i) => ({
      key: `ready:${i.id}:${i.state}`,
      text: `${t.items[i.id].title}: ${t.states[i.state]}`,
    }));
}

/** What a project's servers and tasks say after the nightly read. */
export function nightReport(
  project: ProjectData,
  now: Date,
  locale: Locale,
  dayText: (day: string) => string,
  /** The days kept of its servers, for what will be full soon. */
  days: DaySummary[] = [],
): NightReport {
  const today = localDay(now);
  const state = operationOf(project, now.getTime(), locale);
  const runs = runningState(project);
  const { findings } = evaluate(
    ...[builtConfig(runs.config, project), project.riskAcceptances, rulesDuring(project.change), locale, runs.servers, project.guests] as const, // prettier-ignore
  );
  const routines = routinesOf(
    planOf(project, locale).operate,
    project.routinesDone,
    today,
    project.taskLog,
  );
  return {
    project: project.config.meta.name,
    problems: state.stale
      ? []
      : [
          ...problemsOf(state).map((l) => ({ key: l.key ?? l.text, text: l.text })),
          ...liveWarnings(findings).map((f) => ({
            key: `${f.ruleId}:${f.fingerprint}`,
            text: f.title,
          })),
          ...forecastLines(days, locale).map((l) => ({ key: l.key ?? l.text, text: l.text })),
        ],
    due: dueNow([...routines, ...riskRoutines(findings, today, locale)]).map((r) => ({
      key: `${r.step.key}:${r.due ?? r.last}`,
      text: [
        r.step.title,
        r.due && r.state !== 'problem' ? dayText(r.due) : '',
        r.state === 'problem' ? (r.entry?.note ?? '') : '',
        r.step.who ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    ready: openForLoss(
      project,
      now,
      new Set(findings.filter((f) => f.status === 'accepted').map((f) => f.ruleId)),
      locale,
    ),
    stalled: stalled(project, now, locale, dayText),
    done: (project.taskLog ?? [])
      .filter((e) => e.by === 'read' && e.day === today)
      .map((e) => entryTexts(e, locale).title),
  };
}

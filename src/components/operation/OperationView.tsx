import { ArrowRight, CircleCheck, CircleHelp, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { readiness } from '../../engine/readiness.ts';
import { openRounds } from '../../lib/openRounds.ts';
import { liveWarnings, problemsOf, unknownOf } from '../../lib/operation.ts';
import { hasService } from '../../lib/service.ts';
import { goToPart } from '../../lib/places.ts';
import { reviewDue } from '../../lib/risks.ts';
import { dueNow, localDay } from '../../lib/routines.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { FindingCard } from '../health/FindingCard.tsx';
import { useRisks } from '../health/useRisks.tsx';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { DoubtNote } from './DoubtNote.tsx';
import { OpenRounds } from './OpenRounds.tsx';
import { OperationPage } from './OperationPage.tsx';
import { TaskList } from './TaskList.tsx';
import {
  useClusterState,
  useFailedRead,
  useForecast,
  useNow,
  useRoutines,
} from './useOperation.ts';
import { useOperationCounts } from './useOperationCounts.ts';

import { byUrgency, urgencyOf, verdictOf, type Level } from '../../lib/verdict.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { Verdict } from './Verdict.tsx';

/** Everything that decides how the day begins, worked out once for the sentence and the list. */
function useToday() {
  const routines = useRoutines();
  const state = useClusterState();
  const evaluation = useEvaluation();
  const forecast = useForecast();
  const failedAt = useFailedRead(state.readAt);
  const project = useProject((s) => s);
  const now = useNow();
  const t = useT();
  const counts = useOperationCounts('operation');
  const attacked = counts.security?.attacked ?? 0;
  return useMemo(() => {
    const today = localDay(new Date(now));
    const due = dueNow(routines);
    const holes: CheckLine[] =
      attacked > 0
        ? [{ state: 'fail', help: 'attacked', text: t.output.operation.glance.attacked(attacked) }]
        : [];
    const problems = byUrgency([...problemsOf(state), ...holes, ...forecast]);
    const warnings = liveWarnings(evaluation.findings);
    const ready = readiness(pickProjectData(project), { now, service: hasService });
    const risks = evaluation.findings.filter((f) => reviewDue(f, today));
    const unknown = unknownOf(state).length;
    const doubt = state.readAt === '' || state.stale || failedAt !== undefined;
    return {
      counts,
      ...{ state, evaluation, failedAt, due, problems, warnings, ready, risks, unknown, doubt },
      undated: routines.filter((r) => !due.includes(r) && r.state === 'never').length,
      rounds: openRounds(project),
      verdict: verdictOf({
        ...{ problems, warnings: warnings.length, unknown, doubt },
        due: due.length + risks.length,
      }),
    };
  }, [routines, state, evaluation, forecast, failedAt, project, now, attacked, counts, t]);
}
type Day = ReturnType<typeof useToday>;

/** What the day begins with: what is wrong and due, and how the other pages stand. */
export function OperationView() {
  const o = useT().output.operation;
  const day = useToday();
  const alone = useProject((s) => s.config.cluster.deployment === 'standalone');
  return (
    <OperationPage title={o.today} intro={o.todayText}>
      <Verdict verdict={day.verdict} alone={alone} />
      <OpenRounds rounds={day.rounds} />
      <Glance day={day} />
      <Today day={day} />
    </OperationPage>
  );
}

/** The other pages in one line each, with how they stand as a colour and in words. */
function Glance({ day }: { day: Day }) {
  const t = useT();
  const g = t.output.operation.glance;
  const dates = useDateLocale();
  const n = day.counts;
  const { readAt } = day.state;
  const servers = useProject((s) => s.servers);
  const online = useMemo(() => {
    const reads = Object.values(currentReads(servers));
    const list = reads
      .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))
      .find((f) => f.live.online !== null)?.live.online;
    return list?.length ?? null;
  }, [servers]);
  const wrong = problemsOf(day.state);
  const health = wrong.filter((l) => day.state.health.includes(l));
  const open = day.ready.filter((i) => i.state !== 'ok').length;
  const read = new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const status: Level = day.doubt
    ? 'unknown'
    : health.some((l) => urgencyOf(l) === 'now')
      ? 'bad'
      : health.length > 0
        ? 'warn'
        : 'good';
  const holes = n.security;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
      <Tile
        route={{ view: 'status' }}
        title={t.output.operation.health}
        level={status}
        lines={[
          health.length > 0
            ? g.wrong(health.length)
            : online !== null && g.online(online, n.servers),
          readAt ? g.read(read) : g.neverRead,
        ]}
      />
      <Tile
        route={{ view: 'updates' }}
        title={t.guided.updates.section}
        level={n.updates === null ? 'unknown' : n.updates > 0 ? 'warn' : 'good'}
        lines={[n.updates === null ? g.unknown : g.updates(n.updates, n.servers)]}
      />
      <Tile
        route={{ view: 'security' }}
        title={t.security.title}
        level={
          !holes
            ? n.devices > 0
              ? 'warn'
              : 'unknown'
            : holes.attacked > 0
              ? 'bad'
              : holes.repair + n.devices > 0
                ? 'warn'
                : holes.waiting > 0
                  ? 'unknown'
                  : 'good'
        }
        lines={[
          holes
            ? holes.attacked > 0
              ? g.attacked(holes.attacked)
              : holes.waiting > 0 && holes.repair === 0
                ? g.comparing
                : g.repair(holes.repair)
            : g.notLooked,
          n.devices > 0 && g.devices(n.devices),
        ]}
      />
      <Tile
        route={{ view: 'loss' }}
        title={t.output.operation.loss}
        level={
          day.ready.some((i) => i.id === 'guests' && i.state === 'missing')
            ? 'bad'
            : open > 0
              ? 'warn'
              : 'good'
        }
        lines={[g.ready(open, day.ready.length)]}
      />
    </ul>
  );
}

const TILE: Record<Level, { icon: typeof CircleCheck; edge: string; className: string }> = {
  good: {
    ...{ icon: CircleCheck, edge: 'border-emerald-600 dark:border-emerald-500' },
    className: 'text-emerald-700 dark:text-emerald-400',
  },
  warn: {
    ...{ icon: TriangleAlert, edge: 'border-amber-500' },
    className: 'text-amber-700 dark:text-amber-400',
  },
  bad: {
    ...{ icon: OctagonAlert, edge: 'border-red-600 dark:border-red-500' },
    className: 'text-red-700 dark:text-red-400',
  },
  unknown: {
    ...{ icon: CircleHelp, edge: 'border-slate-300 dark:border-slate-700' },
    className: 'text-slate-600 dark:text-slate-400',
  },
};

function Tile({
  route,
  title,
  lines,
  level,
}: {
  route: Route;
  title: string;
  lines: (string | false)[];
  level: Level;
}) {
  const { levels } = useT().output.operation.glance;
  const { icon: Icon, edge, className } = TILE[level];
  return (
    <li>
      <a
        href={toHash(route)}
        className={`flex h-full items-start justify-between gap-2 rounded-md border-t-4 bg-slate-100 px-4 py-3 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-accent-500 dark:bg-slate-900 dark:hover:bg-slate-800 ${edge}`}
      >
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">
            {title}
            <span className="sr-only">: {levels[level]}</span>
          </span>
          {lines
            .filter((l) => l !== false)
            .map((l) => (
              <span key={l} className="block text-sm text-slate-600 dark:text-slate-400">
                {l}
              </span>
            ))}
        </span>
        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden />
      </a>
    </li>
  );
}

/** What needs someone now: what the last read found wrong, then the routines that are due. */
function Today({ day }: { day: Day }) {
  const t = useT();
  const o = t.output.operation;
  const { state, evaluation, failedAt, due, problems, warnings, ready, risks, unknown, doubt } =
    day;
  const { card, dialog } = useRisks();
  const unread = state.readAt === '';
  const wrong = problems.length + warnings.length;
  const notReady = ready.filter((i) => i.state !== 'ok').length;
  const { counts } = evaluation;
  /** Nothing of it is urgent, but it is not finished either. */
  const open = [
    ...(!doubt && unknown > 0
      ? [{ text: o.open.unknown(unknown), route: { view: 'status' } as Route }]
      : []),
    ...(counts.critical + counts.warning > 0
      ? [{ text: o.open.design(counts.critical, counts.warning), route: { view: 'health' } as Route }] // prettier-ignore
      : []),
    ...(notReady > 0
      ? [{ text: o.open.loss(notReady, ready.length), route: { view: 'loss' } as Route }]
      : []),
  ];
  const quiet = wrong === 0 && due.length === 0 && risks.length === 0;
  return (
    <FormSection id="op-today" terms={['osd', 'garbageCollection']} title={o.now}>
      <DoubtNote readAt={state.readAt} failedAt={failedAt} />
      {quiet && <p className="text-sm">{o.nothingDue}</p>}
      {(unread || (state.stale && !failedAt)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3">
          <p className="min-w-0 flex-1 basis-64 text-sm">{unread ? o.neverRead : o.oldRead}</p>
          <ReadLine primary />
        </div>
      )}
      {failedAt && !unread && <ReadLine primary />}
      {wrong > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{o.wrong(wrong)}</h3>
          {problems.length > 0 && <CheckLines lines={problems} />}
          {warnings.length > 0 && (
            <ul className="flex flex-col gap-2">
              {warnings.map((f) => (
                <FindingCard key={f.ruleId} finding={f} onOperation {...card} />
              ))}
            </ul>
          )}
        </div>
      )}
      {due.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t.output.view.guide.due(due.length)}</h3>
          <TaskList routines={due} />
        </div>
      )}
      {risks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold">{t.health.review.due(risks.length)}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.health.review.dueText}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {risks.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...card} />
            ))}
          </ul>
        </div>
      )}
      {open.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{o.open.title}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {open.map((x) => (
              <li key={x.text}>
                <a
                  href={toHash(x.route)}
                  className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                >
                  {x.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {day.undated > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {o.undated(day.undated)}
          <button
            type="button"
            onClick={() => goToPart('plan-routines')}
            className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.output.view.routines.open}
          </button>
        </p>
      )}
      {dialog}
    </FormSection>
  );
}

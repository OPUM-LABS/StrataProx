import { ArrowRight, CircleCheck } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { candidates, testedCount } from '../../engine/restoreTest.ts';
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

/** What the day begins with: what is wrong and due, and how the other pages stand. */
export function OperationView() {
  const routines = useRoutines();
  const o = useT().output.operation;
  const due = dueNow(routines);
  const undated = routines.filter((r) => !due.includes(r) && r.state === 'never').length;
  return (
    <OperationPage title={o.today} intro={o.todayText}>
      <Glance />
      <Today due={due} undated={undated} />
    </OperationPage>
  );
}

/** The other pages in one line each, for whoever looks for something. */
function Glance() {
  const t = useT();
  const g = t.output.operation.glance;
  const dates = useDateLocale();
  const n = useOperationCounts('operation');
  const { readAt, stale } = useClusterState();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const tests = useProject((s) => s.restoreTests);
  const guests = useMemo(() => candidates(config, servers, tests), [config, servers, tests]);
  const backup = config.backup.solution !== 'none';
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
      <Tile
        route={{ view: 'status' }}
        title={t.output.operation.health}
        open={!readAt || stale}
        text={readAt ? g.read(new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' })) : g.neverRead} // prettier-ignore
      />
      <Tile
        route={{ view: 'updates' }}
        title={t.guided.updates.section}
        open={(n.updates ?? 0) > 0}
        text={n.updates === null ? g.unknown : g.updates(n.updates, n.servers)}
      />
      <Tile
        route={{ view: 'security' }}
        title={t.security.title}
        open={(n.security?.attacked ?? 0) + n.devices > 0}
        text={
          n.security
            ? n.security.attacked > 0
              ? g.attacked(n.security.attacked)
              : g.repair(n.security.repair)
            : n.devices > 0
              ? g.devices(n.devices)
              : g.notLooked
        }
      />
      <Tile
        route={{ view: 'loss' }}
        title={t.output.operation.loss}
        open={false}
        text={
          !backup || guests.length === 0
            ? g.unknown
            : t.guided.restore.count(testedCount(guests), guests.length)
        }
      />
    </ul>
  );
}

function Tile({
  route,
  title,
  text,
  open,
}: {
  route: Route;
  title: string;
  text: ReactNode;
  /** Something is to do there. */
  open: boolean;
}) {
  return (
    <li>
      <a
        href={toHash(route)}
        className={`flex h-full items-start justify-between gap-2 rounded-md border-t-4 bg-slate-100 px-4 py-3 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-accent-500 dark:bg-slate-900 dark:hover:bg-slate-800 ${open ? 'border-amber-500' : 'border-slate-300 dark:border-slate-700'}`}
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block text-sm text-slate-600 dark:text-slate-400">{text}</span>
        </span>
        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden />
      </a>
    </li>
  );
}

/** What needs someone now: what the last read found wrong, then the routines that are due. */
function Today({
  due,
  undated,
}: {
  due: ReturnType<typeof useRoutines>;
  /** Routines nobody has ever recorded: whether they are due is not known. */
  undated: number;
}) {
  const t = useT();
  const o = t.output.operation;
  const state = useClusterState();
  const evaluation = useEvaluation();
  const { card, dialog } = useRisks();
  const forecast = useForecast();
  const problems = [...problemsOf(state), ...forecast];
  const today = localDay();
  const risks = evaluation.findings.filter((f) => reviewDue(f, today));
  const warnings = useMemo(() => liveWarnings(evaluation.findings), [evaluation.findings]);
  const wrong = problems.length + warnings.length;
  const unread = state.readAt === '';
  const failedAt = useFailedRead(state.readAt);
  const project = useProject((s) => s);
  const rounds = useMemo(() => openRounds(project), [project]);
  const now = useNow();
  const ready = useMemo(
    () => readiness(pickProjectData(project), { now, service: hasService }),
    [project, now],
  );
  const notReady = ready.filter((i) => i.state !== 'ok').length;
  const unknown = unknownOf(state).length;
  const { counts } = evaluation;
  const doubt = unread || state.stale || failedAt !== undefined;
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
  const well = quiet && !doubt && open.length === 0 && rounds.length === 0;
  return (
    <FormSection id="op-today" title={o.now}>
      <OpenRounds rounds={rounds} />
      <DoubtNote readAt={state.readAt} failedAt={failedAt} />
      {quiet && (
        <p className="flex items-start gap-2 text-sm">
          {well && (
            <CircleCheck
              aria-hidden
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
          )}
          {well ? o.allWell : doubt ? o.nothingDue : unknown > 0 ? o.nothingUrgent : o.nothingWrong}
        </p>
      )}
      {(unread || (state.stale && !failedAt)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-500/10 px-4 py-3">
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
      {undated > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {o.undated(undated)}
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

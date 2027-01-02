// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useOnceOpen } from './useOnceOpen.ts';
import { goToElement } from '../../lib/focusField.ts';
import { useRunning } from './useRunning.ts';
import { AgreedList } from './AgreedList.tsx';
import { StraysNote } from './StraysNote.tsx';
import { countStates, isTold } from '../../engine/serverState.ts';
import { Banner } from '../ui/Banner.tsx';
import { countReady, withoutBackups } from '../../engine/readiness.ts';
import { ArrowRight, CircleCheck, CircleHelp, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { problemsOf, statesOf } from '../../lib/operation.ts';
import { hasService } from '../../lib/service.ts';
import { goToPart, type Part } from '../../lib/places.ts';
import { urgencyOf, type Level } from '../../lib/verdict.ts';
import { useProject } from '../../store/projectStore.ts';
import { EndingFiles } from '../files/EndingFiles.tsx';
import { FindingLines } from '../health/FindingLines.tsx';
import { useRisks } from '../health/useRisks.tsx';
import { CheckLines } from '../output/CheckLines.tsx';
import { HistoryPanel } from '../service/HistoryPanel.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { LineBox, LineGroup } from '../ui/Lines.tsx';
import { DoubtNote } from './DoubtNote.tsx';
import { LastRead } from './LastRead.tsx';
import { Notice } from './Notice.tsx';
import { OpenRounds } from './OpenRounds.tsx';
import { OperationPage } from './OperationPage.tsx';
import { TaskList } from './TaskList.tsx';
import { useToday, type Day } from './useToday.ts';
import { Verdict } from './Verdict.tsx';

/** How the cluster is: what is wrong and due, how the other pages stand, and what a read tells. */
export function OperationView() {
  const o = useT().output.operation;
  const day = useToday();
  const alone = useProject((s) => s.config.cluster.deployment === 'standalone');
  return (
    <OperationPage title={o.today} intro={o.todayText}>
      <Notice />
      <Verdict verdict={day.verdict} alone={alone} news={day.news} />
      <OpenRounds rounds={day.rounds} />
      <Glance day={day} />
      <Today day={day} />
      <LastRead day={day} />
      {hasService && <HistoryPanel />}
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
  const known = useRunning();
  const states = useMemo(() => statesOf(known), [known]);
  const online = isTold(states) ? countStates(states).on : null;
  const unread = countStates(states).new;
  const wrong = problemsOf(day.state);
  const health = wrong.filter((l) => day.state.health.includes(l));
  /** As the list below counts them: with what the design check says of the servers. */
  const onServers = health.length + day.warnings.length;
  const ofBackups = wrong.length - health.length;
  const { open, total } = countReady(day.ready);
  const read = new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const status: Level = day.doubt
    ? 'unknown'
    : health.some((l) => urgencyOf(l) === 'now')
      ? 'bad'
      : onServers > 0
        ? 'warn'
        : 'good';
  const holes = n.security;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
      <Tile
        route={{ view: 'servers' }}
        title={t.servers.title}
        level={status}
        lines={[
          onServers > 0
            ? g.wrong(onServers)
            : online !== null && g.online(online, n.servers - unread),
          unread > 0 && g.unread(unread),
          readAt ? g.read(read) : g.neverRead,
        ]}
      />
      <Tile
        route={{ view: 'updates' }}
        title={t.guided.updates.section}
        level={day.doubt || n.updates === null ? 'unknown' : n.updates > 0 ? 'warn' : 'good'}
        lines={[n.updates === null ? g.unknown : day.doubt && n.updates === 0 ? g.wereUpToDate : g.updates(n.updates, n.servers)]} // prettier-ignore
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
        // Never red: the sentence on top says that nothing is urgent (round 31).
        level={open + ofBackups > 0 ? 'warn' : 'good'}
        lines={[
          ofBackups > 0 && g.wrong(ofBackups),
          g.ready(open, total),
          withoutBackups(day.ready) && g.noBackups,
        ]}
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

type Open = { text: string; part: Part } | { text: string; route: Route; at?: string };

/** What needs someone now: what the last read found wrong, then the routines that are due. */
function Today({ day }: { day: Day }) {
  const t = useT();
  const o = t.output.operation;
  const {
    state,
    evaluation,
    failedAt,
    due,
    ends,
    problems,
    warnings,
    ready,
    risks,
    agreed,
    unknown,
    doubt,
    differs,
    before,
  } = day;
  const { card, dialog } = useRisks();
  const unread = state.readAt === '';
  const wrong = problems.length + warnings.length;
  /** Each tile above counts its own; this number is all of them. */
  const ofBackups = problemsOf({ ...state, health: [] }).length;
  const loss = countReady(ready);
  const changing = useProject((s) => s.change !== undefined);
  const { counts } = evaluation;
  /** Done once after the setup, such as a test message: due on no day, and still the first thing to do (round 32). */
  const once = useOnceOpen();
  /** Nothing of it is urgent, but it is not finished either. */
  const open: Open[] = [
    ...(once.length > 0 ? [{ text: o.onceOpen(once.length, once.slice(0, 4).map((x) => x.title).join('; ')), part: 'op-once' as const }] : []), // prettier-ignore
    // What somebody has begun on the servers and given up, or left undone: as Home says it.
    ...day.half.flatMap((x): Open[] => (x.kind === 'left' ? [{ text: t.home.open.left(x.change, x.steps), route: { view: 'change' }, at: 'change-history' }] : x.kind === 'undone' ? [{ text: t.home.open.undone(x.change, x.steps.length), route: { view: 'change' }, at: 'change-history' }] : x.kind === 'leaves' ? [{ text: t.projects.change.swapNext(x.host), route: { view: 'change' } }] : [])), // prettier-ignore
    ...(!doubt && unknown > 0
      ? [{ text: o.open.unknown(unknown), part: 'op-health' as const }]
      : []),
    ...(counts.critical + counts.warning > 0
      ? [{ text: o.open.design(counts.critical, counts.warning, changing), route: { view: 'health' } as const }] // prettier-ignore
      : []),
    ...(differs > 0 ? [{ text: o.open.against(differs), route: { view: 'check' } as const }] : []),
    ...(loss.open > 0
      ? [{ text: o.open.loss(loss.open, loss.total), route: { view: 'loss' } as const }]
      : []),
  ];
  const quiet =
    wrong === 0 &&
    due.length === 0 &&
    risks.length === 0 &&
    ends.length === 0 &&
    agreed.length === 0;
  return (
    <FormSection id="op-today" terms={['osd', 'garbageCollection']} title={o.now}>
      <DoubtNote readAt={state.readAt} failedAt={failedAt} />
      {before && (
        <Banner tone="warning" title={o.readBefore(before)}>
          <p>{o.readBeforeText}</p>
        </Banner>
      )}
      <StraysNote />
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
          <h3 className="text-sm font-semibold">
            {o.wrong(wrong)}
            {ofBackups > 0 && ofBackups < wrong && ` (${o.wrongOf(wrong - ofBackups, ofBackups)})`}
          </h3>
          <LineBox>
            {problems.length > 0 && (
              <LineGroup title={o.brokenNow}>
                <CheckLines lines={problems} rows />
              </LineGroup>
            )}
            {warnings.length > 0 && (
              <FindingLines findings={warnings} by="consequence" onOperation {...card} />
            )}
          </LineBox>
        </div>
      )}
      {due.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t.output.view.guide.due(due.length)}</h3>
          <TaskList routines={due} />
        </div>
      )}
      {ends.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t.files.ends.due(ends.length)}</h3>
          <EndingFiles files={ends} />
        </div>
      )}
      {agreed.length > 0 && <AgreedList of={agreed} title={o.agreed.title(agreed.length)} />}
      {risks.length > 0 && (
        <div className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold">{t.health.review.due(risks.length)}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.health.review.dueText}</p>
          </div>
          <LineBox>
            <FindingLines findings={risks} {...card} />
          </LineBox>
        </div>
      )}
      {open.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{o.open.title}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {open.map((x) => (
              <li key={x.text}>
                {'part' in x ? (
                  <button
                    type="button"
                    onClick={() => goToPart(x.part)}
                    className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                  >
                    {x.text}
                  </button>
                ) : (
                  <a
                    href={toHash(x.route)}
                    onClick={(e) => {
                      if (!x.at) return;
                      e.preventDefault();
                      goToElement(toHash(x.route), [`[data-section="${x.at}"]`]);
                    }}
                    className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                  >
                    {x.text}
                  </a>
                )}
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

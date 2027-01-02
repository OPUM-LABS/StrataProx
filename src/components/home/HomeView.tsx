// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { needsBackup } from '../../engine/guestCover.ts';
import { useGuestCover } from '../operation/useGuestCover.ts';
import { notThere } from '../../engine/notThere.ts';
import { withoutBackups } from '../../engine/readiness.ts';
import { serverState } from '../../lib/serverState.ts';
import { hasBackup } from '../../model/backupTargets.ts';
import { goToElement } from '../../lib/focusField.ts';
import { ArrowRight, CircleCheck, CircleHelp, Construction, OctagonAlert, TriangleAlert } from 'lucide-react'; // prettier-ignore
import { useMemo } from 'react';
import { openItemText } from '../../engine/openItems.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { billOfMaterials, toOrder } from '../../engine/billOfMaterials.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { useOrdered } from '../output/useOrdered.ts';
import { useProject } from '../../store/projectStore.ts';
import { goToField } from '../../lib/focusField.ts';
import { openPage, toHash, type Route } from '../../lib/hashNav.ts';
import { lineGo } from '../../lib/lineHelpGo.ts';
import { goToPart } from '../../lib/places.ts';
import { showField } from '../../lib/focusField.ts';
import { homeEvents, type HomeItem } from '../../lib/projectHome.ts';
import { projectCode } from '../../lib/ownNumbers.ts';
import { customerName } from '../../lib/rightsText.ts';
import { urgencyOf } from '../../lib/verdict.ts';
import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { Verdict } from '../operation/Verdict.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { Box } from '../ui/Box.tsx';
import { Button } from '../ui/Button.tsx';
import { FreshTag } from '../ui/FreshTag.tsx';
import { StepCircle } from '../ui/StepGuide.tsx';
import { goToOpenItem } from '../wizard/goToOpenItem.ts';
import { railSummaries } from '../wizard/outcomes.ts';
import { EventList } from './EventList.tsx';
import { useEdits } from './useEdits.ts';
import { useHome, type HomeData } from './useHome.ts';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const linked =
  'cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
/** So much is read at a glance. */
const OPEN = 5;
const EVENTS = 6;

/** The first page of a project: where it stands, what to do next, and what happened last. */
export function HomeView() {
  const t = useT();
  const h = t.home;
  const data = useHome();
  const { project, card, day, home } = data;
  const { meta, cluster } = project.config;
  const { activeId } = useLibraryIndex();
  const access = useAccess();
  const customer = access.customers.find((x) => x.id === access.projects[activeId]?.customer);
  const number = access.projects[activeId]?.number;
  const whose = access.customers.length > 1 ? customer : undefined;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{meta.name}</h1>
        <p className={`mt-1 ${muted}`}>
          {!meta.kept && (
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {t.projects.page.states[card.state]}
              {' · '}
            </span>
          )}
          {whose && (
            <>
              <a href={toHash({ view: 'customers', customer: whose.id })} className={linked}>
                {customerName(whose, t)}
              </a>
              {' · '}
            </>
          )}
          {number && (
            <>
              {t.projects.numbers.of(projectCode(customer?.number, number))}
              {' · '}
            </>
          )}
          {h.purpose[meta.purpose ?? 'production']}
        </p>
      </header>
      {meta.kept ? (
        <Box>
          <p className="text-sm font-semibold">
            {(meta.kept.unsent ? t.projects.page.unsentOf : t.projects.page.keptOf)(meta.kept.of)}
          </p>
          <p className="text-sm">
            {meta.kept.unsent ? t.projects.page.unsentText : t.projects.page.keptTile}
          </p>
        </Box>
      ) : (
        <>
          {card.inUse && (
            <Verdict
              verdict={day.verdict}
              alone={cluster.deployment === 'standalone'}
              news={day.news}
            />
          )}
          <Next data={data} />
        </>
      )}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        {!meta.kept && home.next?.kind !== 'begin' && <Open data={data} />}
        {home.next?.kind !== 'begin' && <Facts data={data} />}
      </div>
      <Events data={data} />
    </div>
  );
}

type Tone = 'bad' | 'warn' | 'unknown' | 'round';
interface Said {
  tone: Tone;
  title: string;
  text?: string | false | undefined;
  go: () => void;
  /** On the button. */
  label: string;
  /** Not there the day before. */
  fresh?: true | undefined;
}

/** What each thing is called, and where it is done. */
function useSay({ plan }: HomeData): (item: HomeItem) => Said {
  const t = useT();
  const dates = useDateLocale();
  const { next, open } = t.home;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const o = t.output.operation;
  const changing = useProject((s) => s.change !== undefined);
  const to = (route: Route) => () => openPage(route);
  return (item) => {
    switch (item.kind) {
      case 'begin':
        return {
          ...{ tone: 'unknown', title: next.begin.title, text: next.begin.text },
          ...{ go: () => showField('servers', 'cluster.nodeCount'), label: next.begin.go },
        };
      case 'problem': {
        const { help } = item.line;
        const way = lineGo(item.line, config, change);
        return {
          tone: urgencyOf(item.line) === 'now' ? 'bad' : 'warn',
          title: item.line.text,
          text: item.asOf
            ? open.asOf(new Date(item.asOf).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' })) // prettier-ignore
            : help && t.engine.lineHelp.lines[help].means,
          go: () =>
            !way ? goToPart('op-today') : 'part' in way ? goToPart(way.part) : openPage(way.route),
          label: next.show,
          fresh: item.line.fresh,
        };
      }
      case 'round': {
        const { round } = item;
        const day = (d: string) =>
          new Date(`${d}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' });
        return {
          tone: 'round',
          title: round.waits
            ? open.waits(round.name, day(round.waits.until))
            : o.rounds.titles[round.kind] +
              (round.kind === 'change' || round.kind === 'waits' ? `: ${round.name}` : ''),
          text: round.waits
            ? round.waits.what
            : round.halfway
              ? o.rounds.halfway(round.halfway)
              : round.kind !== 'change' &&
                round.kind !== 'waits' &&
                round.name &&
                o.rounds.at[round.kind](round.name, round.begun),
          ...{ go: to(round.route), label: next.goOn },
        };
      }
      case 'read':
        return {
          tone: 'unknown',
          title: item.never ? next.read.never : next.read.again,
          text: item.never
            ? o.neverRead
            : item.before
              ? `${o.readBefore(item.before)}.`
              : item.failed
                ? next.read.failed
                : o.oldRead,
          ...{ go: to({ view: 'connections' }), label: next.show },
        };
      case 'due':
        return {
          ...{ tone: 'warn', title: t.output.view.guide.due(item.count), text: next.due.text },
          ...{ go: () => goToPart('op-today'), label: next.due.go },
        };
      case 'warning':
        return {
          ...{ tone: 'warn', title: item.finding.title, text: item.finding.detail },
          ...{ go: () => goToPart('op-today'), label: next.show },
        };
      case 'plan':
        return { tone: 'unknown', title: plan.title, text: plan.text, go: plan.go, label: next.goOn }; // prettier-ignore
      case 'undone':
        return {
          ...{ tone: 'warn', title: open.undone(item.change, item.steps.length) },
          text: open.undoneText(item.steps.join('; ')),
          go: () => goToElement(toHash({ view: 'change' }), ['[data-section="change-history"]']),
          label: next.show,
        };
      case 'strays': {
        const { guests, host, node } = item.strays;
        return {
          ...{ tone: 'warn', title: open.strays(guests.length, host) },
          text: open.straysText(guests.map((g) => g.name || String(g.id)).join(', ')),
          ...{ go: to({ view: 'servers', node }), label: next.show },
        };
      }
      case 'left':
      case 'leaves':
        return {
          tone: 'warn',
          title: item.kind === 'left' ? open.left(item.change, item.steps) : t.projects.change.swapNext(item.host), // prettier-ignore
          text: item.kind === 'left' ? open.leftText : t.projects.change.swapNextText,
          go: () => goToElement(toHash({ view: 'change' }), item.kind === 'left' ? ['[data-section="change-history"]'] : []), // prettier-ignore
          label: next.show,
        };
      case 'parcels':
        return {
          ...{ tone: 'unknown', title: open.parcels(item.left, item.of), text: open.parcelsText },
          ...{ go: to({ view: 'output', tab: 'order' }), label: next.show },
        };
      case 'refile':
        return {
          ...{ tone: 'warn', title: open.refile(item.change), text: open.refileText },
          ...{ go: () => goToElement(toHash({ view: 'output', tab: 'export' }), ['[data-section="plan-handover"]']), label: next.show }, // prettier-ignore
        };
      case 'design': {
        const { title, text } = openItemText(item.item, t);
        const bad = item.item.kind === 'finding' && item.item.severity === 'critical';
        return {
          tone: bad ? 'bad' : item.item.kind === 'finding' ? 'warn' : 'unknown',
          title,
          text: item.item.kind === 'finding' ? item.item.finding.detail : text,
          ...{ go: () => goToOpenItem(item.item), label: next.toDesign },
        };
      }
      case 'findings':
        return {
          tone: item.critical > 0 ? 'bad' : 'warn',
          title: o.open.design(item.critical, item.warnings, changing),
          ...{ go: to({ view: 'health' }), label: next.show },
        };
      case 'loss':
        return {
          tone: 'warn',
          title: o.open.loss(item.open, item.total),
          ...{ go: to({ view: 'loss' }), label: next.show },
        };
    }
  };
}

/** The one thing to do, with one button that leads to it. */
function Next({ data }: { data: HomeData }) {
  const h = useT().home.next;
  const say = useSay(data);
  const { home, card } = data;
  const item = home.next;
  const planned = card.state === 'planned' && item?.kind === 'plan';
  // Large enough for what? Of a cluster without VMs in the plan nobody can say.
  const noGuests = useProject((s) => s.guests.length === 0 && s.config.migration.vms === 0);
  const { ordered } = useOrdered();
  const config = useProject((s) => s.config);
  const { title, text, go, label, fresh } = !item
    ? {
        title: h.done[card.state],
        text: home.open.length > 0 ? h.restText : h.doneText,
        go: null,
        label: '',
        fresh: undefined,
      }
    : planned
      ? serverState(config) === 'planned'
        ? ordered
          ? {
              ...{ title: h.ordered.title, text: h.ordered.text, label: h.ordered.go },
              go: () => goToField('servers', 'meta.mode'),
              fresh: undefined,
            }
          : // Nobody can set up what nobody has bought.
            {
              ...{
                title: h.toOrder.title,
                text: noGuests ? `${h.sizeOpen} ${h.toOrder.text}` : h.toOrder.text,
                label: h.toOrder.go,
              },
              go: () => openPage({ view: 'output', tab: 'order' }),
              fresh: undefined,
            }
        : // Nothing of the plan yet: its first page comes first.
          {
            ...{ title: h.toPlan.title, text: h.toPlan.text, label: h.toPlan.go },
            go: () => openPage({ view: 'output', tab: 'overview' }),
            fresh: undefined,
          }
      : say(item);
  return (
    <section
      aria-labelledby="home-next"
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md border-l-4 px-4 py-4 ${item ? 'border-accent-500 bg-white dark:bg-slate-900' : 'border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-500/10'}`}
    >
      <div className="min-w-0 flex-1 basis-80">
        <h2 id="home-next" className={muted}>
          {h.title}
          {fresh && <FreshTag />}
        </h2>
        <p className="text-lg font-semibold wrap-anywhere">{title}</p>
        {text && <p className="mt-0.5 line-clamp-3 max-w-prose text-sm">{text}</p>}
      </div>
      {item?.kind === 'read' ? (
        <ReadLine primary />
      ) : (
        go && (
          <Button
            variant="primary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={go}
          >
            {label}
          </Button>
        )
      )}
    </section>
  );
}

const TONE: Record<Tone, { icon: typeof CircleCheck; className: string }> = {
  bad: { icon: OctagonAlert, className: 'text-red-700 dark:text-red-400' },
  warn: { icon: TriangleAlert, className: 'text-amber-700 dark:text-amber-400' },
  round: { icon: Construction, className: 'text-amber-700 dark:text-amber-300' },
  unknown: { icon: CircleHelp, className: 'text-slate-600 dark:text-slate-400' },
};

function Open({ data }: { data: HomeData }) {
  const t = useT();
  const o = t.home.open;
  const say = useSay(data);
  const { home, card, plan } = data;
  const shown = home.open.slice(0, OPEN);
  const states = t.service.deploy.guide.states;
  const building = card.state === 'building';
  /** Parts nobody can order yet, as their size is not said. */
  const config = useProject((s) => s.config);
  const locale = useLocale();
  const sizes = useMemo(() => {
    if (config.meta.running) return 0;
    return toOrder(billOfMaterials(config, planNetwork(config), locale, { prices: false })).filter(
      (l) => l.open,
    ).length;
  }, [config, locale]);
  return (
    <Box title={building ? o.stands : o.title}>
      {building && (
        <ol className="flex flex-col gap-2 text-sm">
          {plan.stages.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <StepCircle state={s.state}>{i + 1}</StepCircle>
              <span className={s.state === 'now' ? 'font-semibold' : ''}>{plan.stage(s.id)}</span>
              <span className={muted}>{states[s.state]}</span>
            </li>
          ))}
        </ol>
      )}
      {shown.length > 0 ? (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {shown.map((item, i) => {
            const { tone, title, go, fresh } = say(item);
            const { icon: Icon, className } = TONE[tone];
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={go}
                  className="flex w-full cursor-pointer items-start gap-2 rounded-sm py-2 text-left text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800"
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {item.kind === 'plan' ? `${plan.once ? o.once : o.plan}: ${title}` : title}
                    {fresh && <FreshTag />}
                  </span>
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        !building && !sizes && <p className="text-sm">{o.none}</p>
      )}
      {sizes > 0 && (
        <p className="text-sm">
          <a href={toHash({ view: 'output', tab: 'order' })} className={linked}>
            {o.sizes(sizes)}
          </a>
        </p>
      )}
      {(home.open.length > OPEN || card.inUse) && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {home.open.length > OPEN && <span>{o.more(home.open.length - OPEN)}</span>}
          <a href={toHash({ view: card.inUse ? 'operation' : 'health' })} className={linked}>
            {card.inUse ? o.toOperation : o.toDesign}
          </a>
        </p>
      )}
    </Box>
  );
}

/** What there is, in a line each. */
function Facts({ data }: { data: HomeData }) {
  const t = useT();
  const f = t.home.facts;
  const dates = useDateLocale();
  const { card, day, facts, project } = data;
  const own = useNetworkPlan();
  const { config } = card;
  // During a change the cluster still runs as it was.
  const rail = useMemo(
    () => railSummaries(config, config === project.config ? own : planNetwork(config), t),
    [config, project.config, own, t],
  );
  const { readAt } = day.state;
  const read = card.inUse && readAt !== '';
  const wrong = day.state.backups.filter((l) => l.state === 'fail').length;
  const unsaved = (useGuestCover() ?? []).filter(needsBackup).length;
  const { guests, fullest, services, online } = facts;
  const step = (s: 'servers' | 'cluster' | 'storage' | 'network' | 'backup'): Route => ({
    view: 'wizard',
    step: s,
  });
  const rows: { title: string; route: Route; lines: (string | false)[] }[] = [
    {
      ...{ title: t.common.steps.servers.title, route: read ? { view: 'servers' } : step('servers') }, // prettier-ignore
      lines: [
        read &&
          online !== null &&
          t.output.operation.glance.online(online, facts.servers - facts.unread),
        read && facts.unread > 0 && t.output.operation.glance.unread(facts.unread),
        // It no longer holds while one of them is off.
        read && online !== null && online < facts.servers ? f.byDesign(rail.servers) : rail.servers,
      ],
    },
    { title: t.common.steps.cluster.title, route: step('cluster'), lines: [rail.cluster] },
    {
      ...{ title: t.common.steps.storage.title, route: step('storage') },
      lines: [
        rail.storage,
        ...(read ? day.state.health.filter((l) => l.state === 'fail' && l.help === 'zfs').map((l) => l.text) : []), // prettier-ignore
        read && !!fullest && f.fullest(fullest.id, Math.round(fullest.share * 100)),
      ],
    },
    {
      ...{ title: t.common.steps.network.title, route: step('network') },
      // The line is of the design; what the servers have can be less.
      lines: [rail.network, read && facts.ports !== null && f.portsRead(facts.ports)], // prettier-ignore
    },
    {
      ...{ title: t.common.steps.backup.title, route: read ? { view: 'loss' } : step('backup') },
      lines: [
        rail.backup,
        read &&
          (wrong > 0
            ? f.backupWrong(wrong)
            : hasBackup(config) &&
              // A job into a storage that no server has saves nothing.
              // Asked of the reads: a cluster StrataProx built says nowhere that it runs (round 31).
              (notThere(config, planNetwork(config), project.servers ?? {}).backupServer
                ? f.backupNotYet
                : withoutBackups(day.ready)
                  ? t.output.operation.glance.noBackups
                  : unsaved > 0
                    ? f.backupLacks(unsaved)
                    : day.state.backups.some((l) => l.state === 'pass') &&
                      day.state.backups.every((l) => l.state === 'pass') &&
                      f.backupWell)),
      ],
    },
    {
      ...{ title: f.guests, route: { view: 'guests' } },
      lines: [
        read && guests.all !== null
          ? f.guestsLive(guests.all, guests.on)
          : f.guestsPlanned(guests.planned, t.common.num(String(guests.memoryGb))),
      ],
    },
    // Whatever it is about, memory or a VLAN: under one of the parts above it would mislead.
    ...(read && day.differs > 0
      ? [{ title: t.output.operation.against, route: { view: 'check' } as Route, lines: [t.output.operation.open.against(day.differs)] }] // prettier-ignore
      : []),
    ...(services.all > 0
      ? [
          {
            ...{ title: t.services.title, route: { view: 'services' } as Route },
            lines: [read ? f.services(services.on, services.all) : String(services.all)],
          },
        ]
      : []),
  ];
  return (
    <Box title={f.title}>
      <p className={muted}>
        {read
          ? f.read(new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' })) // prettier-ignore
          : card.inUse
            ? f.unread
            : f.planned}
      </p>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
        {rows.map((r) => (
          <div key={r.title} className="contents">
            <dt>
              <a href={toHash(r.route)} className={linked}>
                {r.title}
              </a>
            </dt>
            <dd className="wrap-anywhere max-sm:mb-1">
              {r.lines
                .filter((l) => l !== false)
                .map((l) => (
                  <span key={l} className="block">
                    {l}
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
    </Box>
  );
}

function Events({ data }: { data: HomeData }) {
  const t = useT();
  const { activeId } = useLibraryIndex();
  const edits = useEdits(activeId);
  const { project, plan } = data;
  const list = useMemo(
    () =>
      homeEvents(project, edits)
        .slice(0, EVENTS)
        .map((event) => ({ event })),
    [project, edits],
  );
  return (
    <Box title={t.home.events.title}>
      <EventList list={list} stepTitle={plan.stepTitle} />
    </Box>
  );
}

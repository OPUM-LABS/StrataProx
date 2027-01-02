// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { goesOn } from '../../lib/useScrollCurrentIntoView.ts';
import {
  ArrowRightLeft,
  BookOpen,
  Box,
  Boxes,
  ChevronDown,
  EqualNot,
  Info,
  Monitor,
  Plus,
  Search,
  Table2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { GUEST_VIEW, type GuestRow, guestRows, SEARCH_FROM } from '../../engine/guestStatus.ts';
import { guestNotices } from '../../engine/guestList.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash, useRoute } from '../../lib/hashNav.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { scrollBehavior } from '../../lib/scroll.ts';
import { useProject } from '../../store/projectStore.ts';
import { inputClass } from '../ui/Field.tsx';
import { JumpRail } from '../ui/JumpRail.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestRows } from './useGuestRows.ts';

/** As in Proxmox VE: green runs. The shape tells it without the colour too. */
const DOT = {
  running: 'rounded-full bg-emerald-500',
  stopped: 'rounded-[1px] bg-slate-400 dark:bg-slate-500',
  missing: 'rounded-full border border-slate-400 dark:border-slate-500',
};

const entry =
  'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500';
const look = (active: boolean) =>
  active
    ? 'bg-slate-200 font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900';

/** The left column of “VMs & containers”: every guest as in Proxmox VE, then the guide. */
export function GuestsRail() {
  const canEdit = useMayEdit();
  const { guests: t, moves: m, services } = useT();
  const r = t.rail;
  const guests = useProject((s) => s.guests);
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const [route, navigate] = useRoute();
  const guide = route.view === 'guests' && route.guide === true;
  const moving = route.view === 'moves';
  const serving = route.view === 'services';
  const elsewhere = guide || moving || serving;
  const { open, create } = useGuestActions();
  const id = route.view === 'guests' ? route.guest : undefined;
  const current = guests.some((g) => g.id === id) ? id : undefined;
  const link = (guest: number | undefined) => ({
    href: guest ? `#/guests/${guest}` : '#/guests',
    'aria-current': guest === current && !elsewhere ? ('page' as const) : undefined,
    onClick: (e: MouseEvent) => {
      e.preventDefault();
      open(guest);
    },
    className: `${entry} ${look(guest === current && !elsewhere)}`,
  });
  const all = useGuestRows();
  // What was searched belongs to its project.
  const project = config.meta.createdAt;
  const [typed, setTyped] = useState({ project, text: '' });
  const tools = guests.length >= SEARCH_FROM;
  const search = tools && typed.project === project ? typed.text : '';
  const find = (text: string) => setTyped({ project, text });
  const rows = search.trim() ? guestRows(all, { ...GUEST_VIEW, search }) : all;
  const drafts = rows.filter((x) => x.guest.draft);
  const notices = useMemo(
    () =>
      new Map(guests.map((g) => [g.id, guestNotices(g, guests, config, plan, servers, locale)])),
    [guests, config, plan, servers, locale],
  );
  const item = ({ guest: g, status, check: found }: GuestRow) => {
    // A draft need not be on the servers.
    const state =
      found && (found.live || !g.draft)
        ? found.live
          ? found.live.running
            ? 'running'
            : 'stopped'
          : 'missing'
        : null;
    const label =
      state && (state === 'missing' ? t.status.name[status] : r.state[state](found!.live!.node));
    const { warnings, notes } = notices.get(g.id)!;
    const reasons = [...warnings, ...notes];
    // Yellow only for what should be changed.
    const Sign = warnings.length > 0 ? TriangleAlert : Info;
    const Icon = g.kind === 'container' ? Box : Monitor;
    return (
      <li key={g.id} className="min-w-0 shrink-0">
        <a {...link(g.id)} title={`${g.id} (${g.name})`}>
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className={`min-w-0 flex-1 truncate ${g.draft ? 'italic' : ''}`}>
            <span className="font-mono text-xs">{g.id}</span> ({g.name})
          </span>
          {reasons.length > 0 && (
            <span
              role="img"
              aria-label={`${warnings.length > 0 ? r.warning : r.note}: ${reasons.join(' ')}`}
              title={reasons.join('\n')}
              className={`shrink-0 ${warnings.length > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'}`}
            >
              <Sign className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
          {found?.state === 'different' && (
            <span
              role="img"
              aria-label={r.state.different}
              title={[r.state.different, ...found.differences].join('\n')}
              className="shrink-0 text-amber-700 dark:text-amber-400"
            >
              <EqualNot className="h-3.5 w-3.5" aria-hidden />
            </span>
          )}
          {state && label && (
            <span
              role="img"
              aria-label={label}
              title={label}
              className={`h-2 w-2 shrink-0 ${DOT[state]}`}
            />
          )}
        </a>
      </li>
    );
  };
  /** Entries under the visible part of the list: macOS shows no scroll bar for them. */
  const list = useRef<HTMLUListElement>(null);
  const [below, setBelow] = useState(0);
  const count = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const end = el.getBoundingClientRect().bottom;
    setBelow([...el.children].filter((x) => x.getBoundingClientRect().top > end - 8).length);
  }, []);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    // Also when the window or the number of guests changes.
    const seen = new ResizeObserver(count);
    seen.observe(el);
    const changed = new MutationObserver(count);
    changed.observe(el, { childList: true });
    return () => {
      seen.disconnect();
      changed.disconnect();
    };
  }, [count]);
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <nav aria-label={t.list.title} className="print:hidden">
        <p className="mb-1 pl-3 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
          {r.guests}
          {guests.length > 0 && ` (${guests.length})`}
        </p>
        {canEdit && (
          <div className="mb-2 flex flex-wrap gap-1 pl-3">
            {(
              [
                ['linux', t.list.createVm],
                ['container', t.list.createContainer],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => create(kind)}
                className="inline-flex items-center gap-1 rounded-sm border border-slate-300 px-1.5 py-0.5 text-xs font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Plus className="h-3 w-3 shrink-0" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        )}
        {tools && (
          <div className="relative mb-2 ml-3">
            <Search
              className="pointer-events-none absolute top-2 left-2 h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
              aria-hidden
            />
            <input
              type="text"
              role="searchbox"
              autoComplete="off"
              spellCheck={false}
              aria-label={r.search}
              placeholder={r.search}
              value={search}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') find('');
                if (e.key === 'Enter' && search.trim() && rows[0]) open(rows[0].guest.id);
              }}
              className={`${inputClass} py-1! pr-7! pl-7! text-sm!`}
            />
            {search && (
              <button
                type="button"
                aria-label={r.clear}
                title={r.clear}
                onClick={() => find('')}
                className="absolute top-1.5 right-1.5 rounded-sm p-0.5 text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
            <p
              role="status"
              className={
                search.trim() ? 'mt-1 text-xs text-slate-600 dark:text-slate-400' : 'sr-only'
              }
            >
              {search.trim() && (rows.length > 0 ? r.found(rows.length, guests.length) : r.nothing)}
            </p>
          </div>
        )}
        <ul
          ref={list}
          onScroll={count}
          className={`flex gap-1 overflow-x-auto lg:max-h-[45vh] lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto ${goesOn}`}
        >
          <li className="shrink-0">
            <a {...link(undefined)}>{r.all}</a>
          </li>
          {guests.length > 1 && (
            <li className="shrink-0">
              <a
                href={toHash({ view: 'guests', table: true })}
                className={`${entry} ${look(false)}`}
              >
                <Table2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t.table.open}
              </a>
            </li>
          )}
          {rows.filter((x) => !x.guest.draft).map(item)}
          {drafts.length > 0 && (
            <li className="shrink-0 self-center px-3 py-1 text-xs font-semibold tracking-wide text-slate-600 uppercase lg:mt-2 lg:self-auto dark:text-slate-400">
              {r.drafts}
            </li>
          )}
          {drafts.map(item)}
        </ul>
        {below > 0 && (
          <button
            type="button"
            onClick={() => list.current?.scrollBy({ top: list.current.clientHeight * 0.8, behavior: scrollBehavior() })} // prettier-ignore
            className="hidden w-full items-center gap-1 border-t border-slate-300 px-3 py-1 text-left text-xs font-medium text-accent-700 hover:underline focus-visible:outline-2 focus-visible:outline-accent-500 lg:flex dark:border-slate-700 dark:text-accent-400"
          >
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {r.below(below)}
          </button>
        )}
      </nav>
      <div className="flex flex-col gap-1">
        <a
          href={toHash({ view: 'services' })}
          aria-current={serving ? 'page' : undefined}
          className={`${entry} ${look(serving)}`}
        >
          <Boxes className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {services.rail}
        </a>
        <a
          href={toHash({ view: 'guests', guide: true })}
          aria-current={guide ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            navigate({ view: 'guests', guide: true });
          }}
          className={`${entry} ${look(guide)}`}
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {r.guide}
        </a>
        <a
          href={toHash({ view: 'moves' })}
          aria-current={moving ? 'page' : undefined}
          className={`${entry} ${look(moving)}`}
        >
          <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {m.rail}
        </a>
        {guide && (
          <div className="lg:ml-3 lg:border-l lg:border-slate-300 lg:dark:border-slate-700">
            <JumpRail
              label={r.guide}
              items={[
                { id: 'guests-decide', title: t.decide.title },
                { id: 'guests-vm', title: t.guide.vm.title },
                { id: 'guests-windows', title: t.guide.windows.title },
                { id: 'guests-container', title: t.guide.container.title },
                { id: 'guests-devices', title: t.devices.title },
                { id: 'guests-mistakes', title: t.guide.mistakes.title },
              ]}
            />
          </div>
        )}
      </div>
    </div>
  );
}

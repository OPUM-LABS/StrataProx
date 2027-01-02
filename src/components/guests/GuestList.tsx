// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useOnOldDisks } from './useOnOldDisks.ts';
import { readGuests } from '../../engine/guestLoad.ts';
import { notHereYet } from '../../engine/moves.ts';
import { ArrowDown, ArrowUp, Box, Copy, Monitor, Search, Table2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { guestDiskGb, guestNotices, guestSystem, guestTotals } from '../../engine/guestList.ts';
import {
  GUEST_STATUS,
  GUEST_VIEW,
  guestRows,
  type GuestRow,
  type GuestSort,
  SEARCH_FROM,
  type GuestView,
} from '../../engine/guestStatus.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash, useRoute } from '../../lib/hashNav.ts';
import { GUEST_TAG } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { GoneGuests } from './GoneGuests.tsx';
import { GuestStatusTag } from './GuestStatusTag.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestRows } from './useGuestRows.ts';
import { useGuestWay } from './useGuestWay.ts';

/** Search and order stay when a guest is opened and closed again, but not for another project. */
let kept: { project: string; view: GuestView } | null = null;
const keep = (project: string, view: GuestView) => {
  kept = { project, view };
};

/** The guests saved in the project: where each stands, what comes next, and their totals. */
export function GuestList() {
  const t = useT();
  const l = t.guests.list;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const [, navigate] = useRoute();
  const project = config.meta.createdAt;
  const [view, setView] = useState(() => (kept?.project === project ? kept.view : GUEST_VIEW));
  const change = (patch: Partial<GuestView>) => {
    const next = { ...view, ...patch };
    keep(project, next);
    setView(next);
  };
  const all = useGuestRows();
  const warnings = useMemo(
    () =>
      new Map(
        guests.map((g) => [g.id, guestNotices(g, guests, config, plan, servers, locale).warnings]),
      ),
    [guests, config, plan, servers, locale],
  );
  const num = (x: number) => t.common.num(String(x));
  const moves = useProject((s) => s.moves);
  const coming = notHereYet(moves ?? [], new Set([...guests, ...(readGuests(config, servers)?.guests ?? [])].map((g) => g.id))).length; // prettier-ignore
  // Of a guest that is gone, the project first asks.
  const total = guestTotals(all.filter((r) => r.status !== 'gone').map((r) => r.guest));
  const tools = guests.length >= SEARCH_FROM;
  // A filter without its controls would hide guests for no visible reason.
  const rows = guestRows(all, tools ? view : { ...GUEST_VIEW, sort: view.sort, down: view.down });
  const states = GUEST_STATUS.filter((s) => s === view.status || all.some((r) => r.status === s));
  const head = (sort: GuestSort, right = false) => {
    const active = view.sort === sort;
    const Arrow = view.down ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        aria-sort={active ? (view.down ? 'descending' : 'ascending') : undefined}
        className={`px-2 py-1.5 text-xs font-medium ${right ? 'text-right' : 'text-left'}`}
      >
        <button
          type="button"
          onClick={() => change({ sort, down: active && !view.down })}
          className={`inline-flex items-center gap-1 rounded-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent-500 ${active ? 'text-slate-900 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
        >
          {l.col[sort]}
          {active && <Arrow className="h-3 w-3" aria-hidden />}
        </button>
      </th>
    );
  };
  return (
    <FormSection
      id="guests-list"
      title={l.title}
      description={l.intro(GUEST_TAG)}
      aside={
        guests.length > 1 && (
          <Button
            icon={<Table2 className="h-4 w-4" aria-hidden />}
            onClick={() => navigate({ view: 'guests', table: true })}
          >
            {t.guests.table.open}
          </Button>
        )
      }
    >
      {coming > 0 && (
        <p className="text-sm">
          {l.coming(coming)}{' '}
          <a
            href={toHash({ view: 'moves' })}
            className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {l.toMoves}
          </a>
        </p>
      )}
      {guests.length === 0 ? (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">{l.empty}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              onClick={() =>
                goToElement(toHash({ view: 'guests', guide: true }), [
                  '[data-section="guests-decide"]',
                ])
              }
            >
              {t.guests.decide.title}
            </Button>
          </div>
        </>
      ) : (
        <>
          <GoneGuests guests={all.filter((r) => r.status === 'gone').map((r) => r.guest)} />
          {tools && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-48 flex-1">
                <Search
                  className="pointer-events-none absolute top-2 left-2.5 h-4 w-4 text-slate-500 dark:text-slate-400"
                  aria-hidden
                />
                <input
                  type="search"
                  aria-label={l.search}
                  placeholder={l.search}
                  value={view.search}
                  onChange={(e) => change({ search: e.target.value })}
                  className={`${inputClass} pl-8`}
                />
              </div>
              <select
                aria-label={l.filterStatus}
                value={view.status}
                onChange={(e) => change({ status: e.target.value as GuestView['status'] })}
                className={`${inputClass} w-auto!`}
              >
                <option value="">{l.allStates}</option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {t.guests.status.name[s]} ({all.filter((r) => r.status === s).length})
                  </option>
                ))}
              </select>
              <select
                aria-label={l.filterKind}
                value={view.kind}
                onChange={(e) => change({ kind: e.target.value as GuestView['kind'] })}
                className={`${inputClass} w-auto!`}
              >
                <option value="">{l.allKinds}</option>
                <option value="vm">{l.onlyVms}</option>
                <option value="container">{l.onlyContainers}</option>
              </select>
            </div>
          )}
          <p role="status" className={rows.length < guests.length ? 'text-sm' : 'sr-only'}>
            {l.shown(rows.length, guests.length)}{' '}
            {rows.length < guests.length && (
              <button
                type="button"
                onClick={() => change({ search: '', status: '', kind: '' })}
                className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              >
                {l.showAll}
              </button>
            )}
          </p>
          {rows.length > 0 && (
            <PhoneTable className="bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {head('id')}
                    {head('name')}
                    {head('status')}
                    {head('cores', true)}
                    {head('memory', true)}
                    {head('disk', true)}
                    <th scope="col" className="px-2 py-1.5">
                      <span className="sr-only">{l.col.next}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((r) => (
                    <Row
                      key={r.guest.id}
                      row={r}
                      warnings={warnings.get(r.guest.id) ?? []}
                      num={num}
                    />
                  ))}
                </tbody>
              </table>
            </PhoneTable>
          )}
          <p className="text-sm font-medium">
            {l.total(total.count)}: {l.size(total.cores, num(total.memoryGb), num(total.diskGb))}
            {guests.some((g) => g.draft) && (
              <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
                {l.draftsHint}
              </span>
            )}
          </p>
        </>
      )}
    </FormSection>
  );
}

function Row({
  row: { guest: g, status, check, system },
  warnings,
  num,
}: {
  row: GuestRow;
  warnings: string[];
  num: (x: number) => string;
}) {
  const t = useT();
  const l = t.guests.list;
  const s = t.guests.status;
  const saveGuest = useProject((p) => p.saveGuest);
  const { open, copy, remove } = useGuestActions();
  const way = useGuestWay();
  const Icon = g.kind === 'container' ? Box : Monitor;
  const hash = toHash({ view: 'guests', guest: g.id });
  const old = useOnOldDisks(g.id);
  const next = {
    gone: () => open(g.id),
    different: () => open(g.id),
    incomplete: () => open(g.id),
    unread: () =>
      old
        ? goToElement('#/change', [])
        : goToElement('#/guests', ['[data-section="guests-check"]']),
    planned: way !== 'later' ? () => goToElement(hash, ['[data-section="guest-commands"]']) : null,
    draft: () => saveGuest({ ...g, draft: false }),
    matches: null,
  }[status];
  const label =
    status === 'planned' && way !== 'later'
      ? s.create[way]
      : status === 'unread' && old
        ? s.onOldDisksGo
        : status !== 'matches' && s.next[status];
  const td = 'px-2 py-2 align-top';
  const node = check?.live && s.on(check.live.node, check.live.running);
  return (
    <tr>
      <td className={`${td} font-mono text-xs leading-5`}>{g.id}</td>
      <td className={`${td} min-w-40`}>
        <a
          href={hash}
          onClick={(e) => {
            e.preventDefault();
            open(g.id);
          }}
          className="inline-flex items-start gap-1.5 font-medium break-all underline decoration-slate-400 underline-offset-4 hover:decoration-accent-500"
        >
          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="sr-only">{l.system[guestSystem(g)]}: </span>
          {g.name}
        </a>
        {system && <p className="text-xs break-words">{system}</p>}
        {g.purpose && (
          <p className="text-xs break-words text-slate-600 dark:text-slate-400">{g.purpose}</p>
        )}
        {warnings.map((w) => (
          <p key={w} className="text-xs text-amber-800 dark:text-amber-300">
            {w}
          </p>
        ))}
      </td>
      <td className={td}>
        <GuestStatusTag status={status} {...(old && { name: s.onNoServerName })} />
        {node && (
          <p className="text-xs whitespace-nowrap text-slate-600 dark:text-slate-400">{node}</p>
        )}
      </td>
      <td className={`${td} text-right tabular-nums`}>{g.cores}</td>
      <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{num(g.memoryGb)}</td>
      <td className={`${td} text-right whitespace-nowrap tabular-nums`}>{num(guestDiskGb(g))}</td>
      <td className={`${td} py-1!`}>
        <div className="flex items-center justify-end">
          {next && label && (
            <Button
              className="px-2! py-1! text-xs! whitespace-nowrap"
              aria-label={`${label}: ${g.name}`}
              onClick={next}
            >
              {label}
            </Button>
          )}
          <Button
            variant="ghost"
            className="px-1.5!"
            aria-label={l.copy(g.name)}
            title={l.copy(g.name)}
            icon={<Copy className="h-4 w-4" aria-hidden />}
            onClick={() => copy(g)}
          />
          <Button
            variant="danger"
            className="px-1.5!"
            aria-label={l.remove(g.name)}
            title={l.remove(g.name)}
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => remove(g)}
          />
        </div>
      </td>
    </tr>
  );
}

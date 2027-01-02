// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useReading } from '../service/useReading.ts';
import { ArrowDown, ArrowLeft, ArrowUp, Box, Download, Monitor, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { guestNotices, guestTotals } from '../../engine/guestList.ts';
import { GUEST_VIEW, guestRows } from '../../engine/guestStatus.ts';
import {
  guestTable,
  FROM_READS,
  NUMBERS,
  sortTable,
  TABLE_VIEWS,
  type TableCell,
  type TableSort,
  type TableView,
} from '../../engine/guestTable.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { csvFile } from '../../lib/csv.ts';
import { downloadText } from '../../lib/download.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { useProject } from '../../store/projectStore.ts';
import { openReadWindow } from '../../store/readWindow.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { useGuestRows } from './useGuestRows.ts';

interface View {
  columns: TableView;
  search: string;
  kind: 'vm' | 'container' | '';
  power: 'on' | 'off' | '';
  sort: TableSort;
  down: boolean;
}
const START: View = {
  ...{ columns: 'overview', search: '', kind: '', power: '' },
  ...{ sort: 'id', down: false },
};
/** Stays when a guest is opened and closed again, but not for another project. */
let kept: { project: string; view: View } | null = null;
const keep = (project: string, view: View) => {
  kept = { project, view };
};

const TONE = {
  warn: 'text-amber-800 dark:text-amber-300',
  muted: 'text-slate-500 dark:text-slate-400',
};
/** The first two columns stay when the others move, so they need a ground of their own. */
const ground = 'bg-white dark:bg-slate-900';
const cell = 'px-3 py-2 align-top';

/** All guests side by side. Only to look at: a guest is changed on its page, where its commands are. */
export function GuestTable() {
  const T = useT();
  const t = T.guests.table;
  const l = T.guests.list;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const { open } = useGuestActions();
  const project = config.meta.createdAt;
  const [view, setView] = useState(() => (kept?.project === project ? kept.view : START));
  const change = (patch: Partial<View>) => {
    const next = { ...view, ...patch };
    keep(project, next);
    setView(next);
  };
  const all = useGuestRows();
  const table = useMemo(
    () =>
      guestTable(
        all,
        config,
        plan,
        servers,
        new Map(
          guests.map((g) => [
            g.id,
            guestNotices(g, guests, config, plan, servers, locale).warnings,
          ]),
        ),
        locale,
      ),
    [all, guests, config, plan, servers, locale],
  );
  const { search, kind, power } = view;
  const found = new Set(guestRows(all, { ...GUEST_VIEW, search, kind }).map((r) => r.guest.id));
  const rows = sortTable(
    table.filter(
      ({ row }) =>
        found.has(row.guest.id) && (!power || row.check?.live?.running === (power === 'on')),
    ),
    view.sort,
    view.down,
  );
  const columns = TABLE_VIEWS[view.columns];
  const total = guestTotals(rows.map((r) => r.row.guest));
  const num = (x: number) => T.common.num(String(x));
  const sums: Partial<Record<TableSort, string>> = {
    cores: num(total.cores),
    memory: num(total.memoryGb),
    disk: num(total.diskGb),
  };
  const nameOf = (c: TableSort) => t.col[c];
  /** Columns with nothing in them because no read tells it: a dash alone says nothing. */
  const read = Object.keys(servers).length > 0;
  const connected = useReading('state').cluster !== null;
  /** None of them is on the servers yet: then no read has anything to tell. */
  const planned = rows.length > 0 && rows.every((r) => r.row.status === 'planned');
  const empty = columns.filter(
    (c) => FROM_READS.has(c) && table.length > 0 && table.every((r) => r.cells[c].sort === null),
  );

  const save = () =>
    downloadText(
      'guests.csv',
      csvFile(
        [nameOf('id'), nameOf('name'), ...columns.map(nameOf)],
        rows.map(({ row, cells }) => [
          row.guest.id,
          row.guest.name,
          ...columns.map((c) => (cells[c].sort === null ? '' : cells[c].text)),
        ]),
      ),
      'text/csv',
    );

  const head = (by: TableSort, extra = '') => {
    const active = view.sort === by;
    const Arrow = view.down ? ArrowDown : ArrowUp;
    return (
      <th
        key={by}
        scope="col"
        aria-sort={active ? (view.down ? 'descending' : 'ascending') : undefined}
        className={`sticky top-0 z-10 border-b border-slate-300 bg-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800 ${NUMBERS.has(by) ? 'text-right' : 'text-left'} ${extra}`}
      >
        <button
          type="button"
          onClick={() => change({ sort: by, down: active && !view.down })}
          className={`inline-flex items-center gap-1 rounded-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent-500 ${active ? 'text-slate-900 dark:text-white' : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'}`}
        >
          {nameOf(by)}
          {active && <Arrow className="h-3 w-3" aria-hidden />}
        </button>
      </th>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
            {config.meta.name}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
        </div>
        <Button
          variant="ghost"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => open()}
        >
          {T.guests.rail.all}
        </Button>
      </header>
      {guests.length === 0 ? (
        <p className="text-sm">{l.empty}</p>
      ) : (
        <>
          {empty.length > 0 && (
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span>{planned ? t.emptyPlanned(empty.map(nameOf).join(', ')) : t.emptyWhy(empty.map(nameOf).join(', '), read, connected)}</span>{/* prettier-ignore */}
              <button
                type="button"
                onClick={() =>
                  read && connected ? goToPart('connected-servers') : openReadWindow('state')
                }
                className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
              >
                {read && connected ? t.emptyRenew : t.emptyRead}
              </button>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label={t.show}
              hideLabel
              size="sm"
              value={view.columns}
              options={(Object.keys(TABLE_VIEWS) as TableView[]).map((v) => ({
                value: v,
                label: t.views[v],
              }))}
              onChange={(next) => change({ columns: next })}
            />
            <div className="relative min-w-48 flex-1">
              <Search
                className="pointer-events-none absolute top-2 left-2.5 h-4 w-4 text-slate-500 dark:text-slate-400"
                aria-hidden
              />
              <input
                type="search"
                aria-label={l.search}
                placeholder={l.search}
                value={search}
                onChange={(e) => change({ search: e.target.value })}
                className={`${inputClass} pl-8`}
              />
            </div>
            <select
              aria-label={l.filterKind}
              value={kind}
              onChange={(e) => change({ kind: e.target.value as View['kind'] })}
              className={`${inputClass} w-auto!`}
            >
              <option value="">{l.allKinds}</option>
              <option value="vm">{l.onlyVms}</option>
              <option value="container">{l.onlyContainers}</option>
            </select>
            <select
              aria-label={t.power.label}
              value={power}
              onChange={(e) => change({ power: e.target.value as View['power'] })}
              className={`${inputClass} w-auto!`}
            >
              <option value="">{t.power.all}</option>
              <option value="on">{t.power.on}</option>
              <option value="off">{t.power.off}</option>
            </select>
            <Button icon={<Download className="h-4 w-4" aria-hidden />} onClick={save}>
              {t.csv}
            </Button>
          </div>
          <p role="status" className="text-xs text-slate-600 dark:text-slate-400">
            {l.shown(rows.length, guests.length)} {t.legend}
          </p>
          <PhoneTable
            tabIndex={0}
            role="region"
            aria-label={t.title}
            className="sm:overflow-y-auto sm:max-h-[calc(100vh-var(--header-h,4rem)-2rem)] bg-white dark:bg-slate-900 rounded-sm border border-slate-300 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700"
          >
            {/* Separate borders: collapsed ones do not move along with sticky cells. */}
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  {head('id', 'sm:left-0 sm:z-20 min-w-20')}
                  {head('name', 'left-0 z-20 sm:left-20')}
                  {columns.map((c) => head(c))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ row: { guest: g }, cells }) => {
                  const Icon = g.kind === 'container' ? Box : Monitor;
                  const line = 'border-b border-slate-200 dark:border-slate-800';
                  return (
                    <tr key={g.id} className="group">
                      <td
                        className={`${cell} ${line} ${ground} min-w-20 font-mono text-xs leading-5 sm:sticky sm:left-0`}
                      >
                        {g.id}
                      </td>
                      <th
                        scope="row"
                        className={`${cell} ${line} ${ground} sticky left-0 max-w-40 min-w-32 text-left font-medium sm:left-20 sm:max-w-64 sm:min-w-40`}
                      >
                        <a
                          href={toHash({ view: 'guests', guest: g.id })}
                          onClick={(e) => {
                            e.preventDefault();
                            open(g.id);
                          }}
                          className="inline-flex items-start gap-1.5 break-all underline decoration-slate-400 underline-offset-4 hover:decoration-accent-500"
                        >
                          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                          {g.name}
                        </a>
                      </th>
                      {columns.map((c) => (
                        <Cell key={c} value={cells[c]} right={NUMBERS.has(c)} line={line} />
                      ))}
                    </tr>
                  );
                })}
              </tbody>
              {rows.length > 0 && columns.some((c) => sums[c]) && (
                <tfoot>
                  <tr className="font-medium">
                    <td className={`${cell} ${ground} sm:sticky sm:left-0`} />
                    <th
                      scope="row"
                      className={`${cell} ${ground} sticky left-0 text-left sm:left-20`}
                    >
                      {l.total(rows.length)}
                    </th>
                    {columns.map((c) => (
                      <td key={c} className={`${cell} text-right tabular-nums`}>
                        {sums[c]}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </PhoneTable>
        </>
      )}
    </div>
  );
}

function Cell({ value, right, line }: { value: TableCell; right: boolean; line: string }) {
  const { text, tone, title } = value;
  return (
    <td
      title={title}
      className={`${cell} ${line} group-hover:bg-slate-100 dark:group-hover:bg-slate-800 ${right ? 'text-right whitespace-nowrap tabular-nums' : 'max-w-72 min-w-24 break-words'} ${tone ? TONE[tone] : ''} ${title ? 'cursor-help underline decoration-dotted underline-offset-4' : ''}`}
    >
      {text}
      {title && <span className="sr-only"> ({title})</span>}
    </td>
  );
}

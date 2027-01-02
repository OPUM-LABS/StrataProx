// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import {
  chosen,
  customerOf,
  entryMore,
  entryText,
  EVERYTHING,
  journalCsv,
  whoOf,
  type JournalChoice,
} from '../../lib/journal.ts';
import { JOURNAL_DAYS, JOURNAL_KINDS, type JournalEntry, type JournalKind, type JournalState } from '../../lib/journalEvents.ts'; // prettier-ignore
import { localDay } from '../../lib/routines.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { journal, ServiceFailure } from '../../lib/serviceApi.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

const muted = 'text-slate-600 dark:text-slate-400';
const PAGE = 100;

/** Who did what, and when: for administrators of the self-hosted edition. */
export function JournalView() {
  const t = useT();
  const j = t.journal;
  const may = hasService && isAdmin;
  const [days, setDays] = useState<number>(30);
  const [state, setState] = useState<{ days: number; read: JournalState } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errors = t.service.failures;
  useEffect(() => {
    if (!may) return;
    let gone = false;
    journal(days).then(
      (read) => {
        if (gone) return;
        setState({ days, read });
        setError(null);
      },
      (e: unknown) => !gone && setError(errors[e instanceof ServiceFailure ? e.code : 'offline']),
    );
    return () => {
      gone = true;
    };
  }, [days, may, errors]);
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{j.title}</h1>
        <p className={`mt-1 max-w-3xl text-sm ${muted}`}>
          {!hasService ? t.service.access.onlyService : may ? j.intro : j.onlyAdmin}
        </p>
      </header>
      {error && <Banner tone="error" title={error} />}
      {may && !state && !error && <p className="text-sm">{j.loading}</p>}
      {state && (
        <Entries read={state.read} days={days} loading={state.days !== days} onDays={setDays} />
      )}
    </div>
  );
}

function Entries({
  read,
  days,
  loading,
  onDays,
}: {
  read: JournalState;
  days: number;
  loading: boolean;
  onDays: (days: number) => void;
}) {
  const t = useT();
  const j = t.journal;
  const { entries, first } = read;
  const [choice, setChoice] = useState<JournalChoice>(EVERYTHING);
  const [pages, setPages] = useState(1);
  const choose = (part: Partial<JournalChoice>) => {
    setChoice((c) => ({ ...c, ...part }));
    setPages(1);
  };
  const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
  const users = [...new Set(entries.map((e) => e.user))].map((u): [string, string] => [u, whoOf(u, first, t)]).sort(byName); // prettier-ignore
  // The newest name of each.
  const customers = [
    ...new Map(
      entries.flatMap((e): [string, string][] =>
        e.customer && e.customerName ? [[e.customer, e.customerName]] : [],
      ).toReversed(), // prettier-ignore
    ),
  ].sort(byName);
  const kinds = JOURNAL_KINDS;
  const found = useMemo(() => chosen(entries, choice, first, t), [entries, choice, first, t]);
  const shown = found.slice(0, pages * PAGE);
  const narrowed = JSON.stringify(choice) !== JSON.stringify(EVERYTHING);
  return (
    <section id="journal" className="flex flex-col gap-4">
      <div role="search" aria-label={j.filter} className="flex flex-wrap items-end gap-3">
        <Choice
          label={j.period}
          value={String(days)}
          options={JOURNAL_DAYS.map((d) => [String(d), j.days(d)])}
          onChange={(v) => onDays(Number(v))}
        />
        <Choice
          label={j.who}
          all={j.everybody}
          value={choice.user}
          options={users}
          onChoose={(user) => choose({ user })}
        />
        {customers.length > 0 && (
          <Choice
            label={j.customer}
            all={j.everyCustomer}
            value={choice.customer}
            options={customers}
            onChoose={(customer) => choose({ customer })}
          />
        )}
        <Choice
          label={j.kind}
          all={j.everyKind}
          value={choice.refused ? 'refused' : choice.kind}
          options={[...kinds.map((k): [string, string] => [k, j.kinds[k]]), ['refused', j.refusedOnly]]} // prettier-ignore
          onChoose={(k) =>
            choose({ refused: k === 'refused', kind: k === 'refused' ? null : (k as JournalKind) })
          }
        />
        <Field label={j.search} className="min-w-52 flex-1">
          {(id) => (
            <input
              id={id}
              type="search"
              className={inputClass}
              placeholder={j.searchHint}
              value={choice.text}
              onChange={(e) => choose({ text: e.target.value })}
            />
          )}
        </Field>
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p role="status" className={`text-sm ${muted}`}>
          {loading ? j.loading : j.shown(found.length, entries.length)}
        </p>
        <div className="flex flex-wrap gap-2">
          {narrowed && (
            <Button variant="ghost" onClick={() => choose(EVERYTHING)}>
              {j.clear}
            </Button>
          )}
          <Button
            icon={<Download className="h-4 w-4" aria-hidden />}
            disabled={found.length === 0}
            onClick={
              () =>
              downloadText(`${j.file}-${localDay()}.csv`, `\uFEFF${journalCsv(found, first, t)}`, 'text/csv') // prettier-ignore
            }
          >
            {j.export}
          </Button>
        </div>
      </div>
      {read.more && <Banner tone="info" title={j.tooMany(entries.length)} />}
      {found.length === 0 ? (
        <p className="text-sm">{entries.length === 0 ? j.empty : j.noMatch}</p>
      ) : (
        <List entries={shown} first={first} customers={customers.length > 0} />
      )}
      {found.length > shown.length && (
        <div>
          <Button onClick={() => setPages((n) => n + 1)}>
            {j.next(Math.min(PAGE, found.length - shown.length))}
          </Button>
        </div>
      )}
    </section>
  );
}

/** One thing to choose by. With `all`, the first choice is null: every one of them. */
function Choice({
  label,
  options,
  value,
  all,
  onChange,
  onChoose,
}: {
  label: string;
  options: (readonly [string, string])[];
  value: string | null;
  all?: string;
  onChange?: (value: string) => void;
  onChoose?: (value: string | null) => void;
}) {
  // By place: a value can be empty.
  const at = options.findIndex(([v]) => v === value);
  return (
    <Field label={label} className="min-w-40 flex-1 sm:flex-none">
      {(id) => (
        <select
          id={id}
          className={inputClass}
          value={at}
          onChange={(e) => {
            const v = options[Number(e.target.value)]?.[0] ?? null;
            onChoose?.(v);
            if (v !== null) onChange?.(v);
          }}
        >
          {all && <option value={-1}>{all}</option>}
          {options.map(([v, name], i) => (
            <option key={v} value={i}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function List({
  entries,
  first,
  customers,
}: {
  entries: readonly JournalEntry[];
  first: string;
  customers: boolean;
}) {
  const t = useT();
  const j = t.journal;
  const dates = useDateLocale();
  const dayOf = new Intl.DateTimeFormat(dates, { dateStyle: 'full' });
  const time = new Intl.DateTimeFormat(dates, { timeStyle: 'short' });
  const last = (e: JournalEntry) => new Date(e.until ?? e.at);
  const groups = new Map<string, JournalEntry[]>();
  for (const e of entries) {
    const day = dayOf.format(last(e));
    groups.set(day, [...(groups.get(day) ?? []), e]);
  }
  /** Of several in a row: when it began, with the day when that was another one. */
  const began = (e: JournalEntry) => {
    const [from, to] = [new Date(e.at), last(e)];
    return from.toDateString() === to.toDateString()
      ? time.format(from)
      : from.toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  };
  const head = customers ? j.head : j.head.filter((h) => h !== j.head[3]);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className={`text-xs ${muted}`}>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="py-1.5 pr-4 font-medium first:pl-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        {[...groups].map(([day, list]) => (
          <tbody
            key={day}
            className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800"
          >
            <tr>
              <th
                scope="rowgroup"
                colSpan={head.length}
                className="bg-slate-100 px-2 py-1.5 text-xs font-semibold dark:bg-slate-800/60"
              >
                {day}
              </th>
            </tr>
            {list.map((e) => {
              const more = entryMore(e, t);
              const whole = entryMore(e, t, true);
              return (
                <tr key={e.id} className="align-top">
                  <td className="py-2 pr-4 pl-2 whitespace-nowrap tabular-nums">
                    {began(e)}
                    {e.until && time.format(last(e)) !== time.format(new Date(e.at)) && (
                      <span className={`block text-xs ${muted}`}>
                        {j.until(time.format(last(e)))}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 break-words">{whoOf(e.user, first, t)}</td>
                  <td className="min-w-56 py-2 pr-4 break-words">
                    {e.refused && (
                      <span className="mr-2 rounded-sm bg-amber-500/20 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                        {j.refused}
                      </span>
                    )}
                    {entryText(e, t)}
                    {(e.count ?? 1) > 1 && (
                      <span className={`ml-2 text-xs ${muted}`}>{j.times(e.count!)}</span>
                    )}
                    {more && (
                      <span
                        title={whole === more ? undefined : whole}
                        className={`block text-xs ${muted}`}
                      >
                        {more}
                      </span>
                    )}
                    {e.projectName && e.about && (
                      <span className={`block text-xs ${muted}`}>{e.projectName}</span>
                    )}
                  </td>
                  {customers && <td className="py-2 pr-4 break-words">{customerOf(e, t)}</td>}
                  <td className={`py-2 pr-2 text-xs ${muted}`}>
                    <span className="block font-mono">{e.address}</span>
                    {e.browser}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

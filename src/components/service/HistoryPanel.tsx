// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { checkOf } from '../../engine/designCheck.ts';
import { asBuilt } from '../../engine/asBuilt.ts';
import { CLOCK, parseClock } from '../../lib/clock.ts';
import { daysUntilFull, daysUntilWorn, inDays, WARN_DAYS } from '../../engine/forecast.ts';
import { useEffect, useMemo, useState } from 'react';
import { applyRead } from '../../engine/applyRead.ts';
import {
  changesBetween,
  ssdTrends,
  storageRole,
  storageTrends,
  type DaySummary,
  type Trend,
} from '../../engine/readHistory.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import {
  dayRead,
  readDays,
  serviceState,
  ServiceFailure,
  setReadSchedule,
} from '../../lib/serviceApi.ts';
import type { ServiceServer, ServiceState } from '../../lib/serviceTypes.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { setZone } from '../../lib/accessApi.ts';
import { browserZone, sameClock } from '../../lib/firstSteps.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Sparkline } from '../ui/Sparkline.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { useConnectedServers } from './useConnectedServers.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const head = 'py-1.5 pr-3 font-medium';
const line = 'border-b border-slate-200 last:border-0 dark:border-slate-800';

/**
 * The servers of the project over the days the service kept (PLAN.md v2.0 item 4): which
 * server the project follows, when it is read, the trends of SSDs and storage, and what
 * changed since a chosen day.
 */
export function HistoryPanel() {
  const t = useT().service.history;
  const errors = useT().service.failures;
  const follows = useProject((s) => s.follows ?? null);
  const setFollows = useProject((s) => s.setFollows);
  const [state, setState] = useState<ServiceState | null>(null);
  const [history, setHistory] = useState<{ id: string; days: DaySummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(errors[e instanceof ServiceFailure ? e.code : 'offline']);

  useEffect(() => {
    serviceState().then(setState, fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // One that is not connected has no days: the choice below says so.
    if (!follows || !state?.servers.some((s) => s.id === follows)) return;
    let gone = false;
    readDays(follows).then(
      (days) => !gone && setHistory({ id: follows, days }),
      (e: unknown) => !gone && fail(e),
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follows, state]);
  const days = history && history.id === follows ? history.days : null;
  const { own, others } = useConnectedServers(state?.servers);
  const option = (s: ServiceServer) => (
    <option key={s.id} value={s.id}>
      {s.last?.name ? `${s.last.name} (${s.address})` : s.address}
    </option>
  );

  return (
    <FormSection id="history" title={t.title} description={t.intro} startsFolded={follows !== null}>
      {state?.servers.every((s) => s.machine) && <p className="text-sm">{t.noServers}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {follows && !days && !error && state?.servers.some((s) => s.id === follows) && (
        <p className="text-sm">{t.loading}</p>
      )}
      {follows && days?.length === 0 && <p className="text-sm">{t.empty}</p>}
      {follows && days && days.length > 0 && <Days server={follows} days={days} />}
      {state?.servers.some((s) => !s.machine) && (
        <Fold
          id="history-set"
          title={t.settings}
          text={follows ? t.setText(state.schedule.at, state.schedule.keepDays) : t.none}
          startsOpen={!follows}
        >
          <div className="flex flex-wrap items-end gap-4">
            <Field label={t.follows} hint={t.followsHint} className="min-w-64 flex-1">
              {(id, hint) => (
                <select
                  id={id}
                  aria-describedby={hint}
                  className={inputClass}
                  value={follows ?? ''}
                  onChange={(e) => setFollows(e.target.value || null)}
                >
                  <option value="">{t.none}</option>
                  {own.map(option)}
                  {others.length > 0 && <optgroup label={t.others}>{others.map(option)}</optgroup>}
                </select>
              )}
            </Field>
            <Schedule state={state} onSaved={setState} />
          </div>
        </Fold>
      )}
    </FormSection>
  );
}

function Schedule({ state, onSaved }: { state: ServiceState; onSaved: (s: ServiceState) => void }) {
  const t = useT().service.history;
  const errors = useT().service.failures;
  const [at, setAt] = useState(state.schedule.at);
  const [keep, setKeep] = useState(String(state.schedule.keepDays));
  const [note, setNote] = useState<string | null>(null);
  const here = browserZone();
  const changed = at !== state.schedule.at || keep !== String(state.schedule.keepDays);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      aria-label={t.schedule}
      onSubmit={(e) => {
        e.preventDefault();
        const time = parseClock(at);
        if (!time) return;
        setAt(time);
        const schedule = { at: time, keepDays: Number(keep) };
        setReadSchedule(schedule).then(
          () => {
            onSaved({ ...state, schedule });
            setNote(t.saved);
          },
          (e: unknown) => setNote(errors[e instanceof ServiceFailure ? e.code : 'offline']),
        );
      }}
    >
      <Field label={`${t.schedule}: ${t.at}`} hint={t.atHint(state.zone)}>
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            // Not a time field: that one follows the browser and asks for AM or PM.
            type="text"
            required
            pattern={CLOCK}
            title={t.atTitle}
            placeholder="02:30"
            autoComplete="off"
            className={`${inputClass} w-24`}
            value={at}
            onBlur={() => setAt(parseClock(at) ?? at)}
            onChange={(e) => {
              setAt(e.target.value);
              setNote(null);
            }}
          />
        )}
      </Field>
      <Field label={t.keep} hint={t.keepHint}>
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            type="number"
            min={7}
            max={730}
            required
            className={`${inputClass} w-24`}
            value={keep}
            onChange={(e) => {
              setKeep(e.target.value);
              setNote(null);
            }}
          />
        )}
      </Field>
      <div className="flex items-center gap-2 pb-6">
        <Button type="submit" disabled={!changed}>
          {t.save}
        </Button>
        {!sameClock(state.zone, here) && (
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              void setZone(here).then(
                () => onSaved({ ...state, zone: here }),
                () => setNote(errors.offline),
              )
            }
          >
            {t.useZone(here)}
          </Button>
        )}
        <span role="status" className={muted}>
          {note}
        </span>
      </div>
    </form>
  );
}

function Days({ server, days }: { server: string; days: DaySummary[] }) {
  const t = useT().service.history;
  const locale = useLocale();
  const dates = useDateLocale();
  const n = (value: number, digits = 0) =>
    value.toLocaleString(locale, { maximumFractionDigits: digits, useGrouping: false });
  const dayText = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' });
  const ssds = useMemo(() => ssdTrends(days), [days]);
  const storages = useMemo(() => storageTrends(days), [days]);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{t.days(days.length, dayText(days[0]!.day))}</p>

      <SubPanel title={t.ssds}>
        {ssds.length === 0 ? (
          <p className="px-4 py-3 text-sm">{t.noSsds}</p>
        ) : (
          <div className="overflow-x-auto px-4 py-2">
            <p className={`${muted} pb-1`}>{t.ssdsIntro}</p>
            <table className="w-full min-w-[360px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className={head}>
                    {t.disk}
                  </th>
                  <th scope="col" className={head}>
                    {t.wear}
                  </th>
                  <th scope="col" className={head}>
                    {t.perDay}
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    {t.errors}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ssds.map((s) => {
                  const last = s.points.at(-1);
                  const first = s.points[0];
                  const average =
                    s.perDay.length > 0
                      ? s.perDay.reduce((a, p) => a + p.value, 0) / s.perDay.length
                      : null;
                  return (
                    <tr key={s.key} className={`align-top ${line}`}>
                      <td className="py-2 pr-3">
                        <span className="font-mono">
                          {s.host} {s.name}
                        </span>
                        <span className={`block ${muted}`}>{s.kind}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <Sparkline
                          points={s.points}
                          value={
                            last ? (
                              <>
                                <span className="font-mono">{n(last.value)} %</span>
                                {first && last.value > first.value && (
                                  <span className={`block ${muted}`}>
                                    {t.since(last.value - first.value)}
                                  </span>
                                )}
                                <Left days={daysUntilWorn(s)} text={t.wornOut} />
                              </>
                            ) : null
                          }
                          label={(p) => t.point(dayText(p.day), `${n(p.value)} %`)}
                          from={0}
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <Sparkline
                          points={s.perDay}
                          value={
                            average === null ? null : (
                              <span className="font-mono">{n(average, average < 10 ? 1 : 0)}</span>
                            )
                          }
                          label={(p) => t.point(dayText(p.day), `${n(p.value, 1)} GB`)}
                          from={0}
                        />
                      </td>
                      <td className="py-2 font-mono tabular-nums">
                        {s.errors === null
                          ? '–'
                          : s.errors.last > s.errors.first
                            ? t.errorsGrew(s.errors.first, s.errors.last)
                            : n(s.errors.last)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SubPanel>

      <SubPanel title={t.storages}>
        {storages.length === 0 ? (
          <p className="px-4 py-3 text-sm">{t.noStorages}</p>
        ) : (
          <div className="overflow-x-auto px-4 py-2">
            <StorageTable trends={storages} n={n} dayText={dayText} />
          </div>
        )}
      </SubPanel>

      {days.length > 1 && <Changes server={server} days={days} dayText={dayText} />}
    </div>
  );
}

/** When something is used up, if it goes on like this; nothing without a clear direction. */
function Left({ days, text }: { days: number | null; text: (when: string) => string }) {
  const locale = useLocale();
  if (days === null) return null;
  return (
    <span
      className={`block text-xs ${days <= WARN_DAYS ? 'font-medium text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}
    >
      {text(inDays(days, locale))}
    </span>
  );
}

function StorageTable({
  trends,
  n,
  dayText,
}: {
  trends: Trend[];
  n: (value: number, digits?: number) => string;
  dayText: (day: string) => string;
}) {
  const t = useT().service.history;
  const roleOf = (s: Trend) => {
    const role = storageRole(s);
    return role && t.roles[role];
  };
  return (
    <table className="w-full min-w-[320px] text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <th scope="col" className={head}>
            {t.storage}
          </th>
          <th scope="col" className="py-1.5 font-medium">
            {t.used}
          </th>
        </tr>
      </thead>
      <tbody>
        {trends.map((s) => (
          <tr key={s.key} className={`align-top ${line}`}>
            <td className="py-2 pr-3">
              <span className="font-mono">{s.host ? `${s.host} ${s.name}` : s.name}</span>
              <span className="block text-sm">{roleOf(s)}</span>
              <span className={`block ${muted}`}>{s.host ? s.kind : `${s.kind}, ${t.shared}`}</span>
            </td>
            <td className="py-2">
              <Sparkline
                points={s.points}
                value={
                  <>
                    <span className="font-mono">{n(s.points.at(-1)!.value)} %</span>
                    <Left days={daysUntilFull(s.points)} text={t.fullIn} />
                  </>
                }
                label={(p) => t.point(dayText(p.day), `${n(p.value, 1)} %`)}
                from={0}
                to={100}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What changed between a chosen day and the newest one. */
function Changes({
  server,
  days,
  dayText,
}: {
  server: string;
  days: DaySummary[];
  dayText: (day: string) => string;
}) {
  const t = useT().service.history;
  const locale = useLocale();
  const [since, setSince] = useState(days[0]!.day);
  const [findings, setFindings] = useState<{
    day: string;
    gone: string[];
    added: string[];
  } | null>(null);
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const then = days.find((d) => d.day === since) ?? days[0]!;
  const now = days.at(-1)!;
  const changes = useMemo(() => changesBetween(then, now), [then, now]);

  // The findings of the plan with the servers as they were then, and as they are now.
  useEffect(() => {
    let gone = false;
    Promise.all([dayRead(server, then.day), dayRead(server, now.day)]).then(
      ([before, after]) => {
        if (gone) return;
        const project = pickProjectData(projectStore.getState());
        const titles = (text: string) => {
          const p = asBuilt(applyRead(project, text) ?? project);
          const e = checkOf(p, locale);
          return new Set(e.findings.filter((f) => f.status === 'open').map((f) => f.title));
        };
        const a = titles(before);
        const b = titles(after);
        setFindings({
          day: then.day,
          added: [...b].filter((x) => !a.has(x)),
          gone: [...a].filter((x) => !b.has(x)),
        });
      },
      () => !gone && setUnreadable(then.day),
    );
    return () => {
      gone = true;
    };
  }, [server, then.day, now.day, locale]);
  const found = findings?.day === then.day ? findings : null;

  const groups: [string, string[]][] = [
    [t.findingsNew, found?.added ?? []],
    [t.findingsGone, found?.gone ?? []],
    [t.guestsAdded, changes.added.map((g) => `${g.id} ${g.name} (${g.node})`)],
    [t.guestsRemoved, changes.removed.map((g) => `${g.id} ${g.name} (${g.node})`)],
    [
      t.guestsMoved,
      changes.moved.map((m) => t.moved(`${m.guest.id} ${m.guest.name}`, m.from, m.guest.node)),
    ],
    [t.versions, changes.versions.map((v) => t.version(v.host, v.what, v.from, v.to))],
    [t.serversGone, changes.serversGone],
    [t.serversNew, changes.serversNew],
  ];
  const shown = groups.filter(([, items]) => items.length > 0);

  return (
    <SubPanel
      title={t.changes}
      meta={
        <select
          aria-label={`${t.changes}: ${t.sinceDay}`}
          className={`${inputClass} w-auto`}
          value={then.day}
          onChange={(e) => setSince(e.target.value)}
        >
          {days.slice(0, -1).map((d) => (
            <option key={d.day} value={d.day}>
              {dayText(d.day)}
            </option>
          ))}
        </select>
      }
    >
      <div className="flex flex-col gap-3 px-4 py-3 text-sm">
        {unreadable === then.day && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            {t.unreadable}
          </p>
        )}
        {shown.length === 0 && found && <p>{t.noChanges}</p>}
        {shown.map(([title, items]) => (
          <div key={title}>
            <h4 className="font-medium">{title}</h4>
            <ul className="mt-1 list-disc pl-5">
              {items.map((item) => (
                <li key={item} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </SubPanel>
  );
}

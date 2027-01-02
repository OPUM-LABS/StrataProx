// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowLeft, ArrowLeftRight, ArrowRight, Equal, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { compareProjects } from '../../engine/compareProjects.ts';
import { compareInWords, guestChanges, type Problem } from '../../engine/compareWords.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import type { CompareRef } from '../../lib/compareRef.ts';
import { homeOf } from '../../store/newProject.ts';
import type { Route } from '../../lib/routes.ts';
import type { ProjectData } from '../../model/schema.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { useSide, useVersions } from './useSide.ts';

const PANEL = 'bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800';

/**
 * Two projects, or two versions of one: first what their differences mean, then the problems
 * only one of them has, then the numbers side by side.
 */
export function CompareView({
  a,
  b,
  onChange,
  onOpened,
  onBack,
}: {
  /** As in the address; missing = the open project and another one. */
  a: CompareRef | null;
  b: CompareRef | null;
  onChange: (a: CompareRef, b: CompareRef) => void;
  onOpened: (result: LibraryResult, home: Route) => void;
  onBack: () => void;
}) {
  const index = useLibraryIndex();
  const known = (r: CompareRef | null) =>
    r && index.projects.some((p) => p.id === r.id) ? r : null;
  const left = known(a) ?? { id: index.activeId };
  const right = known(b) ?? {
    id: index.projects.filter((p) => p.id !== left.id).at(-1)?.id ?? left.id,
  };
  const c = useT().projects.compareView;
  const dataA = useSide(left);
  const dataB = useSide(right);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>
        </div>
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          {c.back}
        </Button>
      </header>

      <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Picker
          letter="A"
          value={left}
          data={dataA}
          onChange={(r) => onChange(r, right)}
          onOpened={onOpened}
        />
        <Button
          variant="ghost"
          className="justify-self-center sm:mt-7"
          icon={<ArrowLeftRight className="h-4 w-4" aria-hidden />}
          aria-label={c.swap}
          title={c.swap}
          onClick={() => onChange(right, left)}
        />
        <Picker
          letter="B"
          value={right}
          data={dataB}
          onChange={(r) => onChange(left, r)}
          onOpened={onOpened}
        />
      </div>

      {dataA && dataB && <Result a={dataA} b={dataB} sameProject={left.id === right.id} />}
    </div>
  );
}

function Picker({
  letter,
  value,
  data,
  onChange,
  onOpened,
}: {
  letter: 'A' | 'B';
  value: CompareRef;
  data: ReturnType<typeof useSide>;
  onChange: (r: CompareRef) => void;
  onOpened: (result: LibraryResult, home: Route) => void;
}) {
  const t = useT().projects;
  const c = t.compareView;
  const index = useLibraryIndex();
  const liveName = useProject((s) => s.config.meta.name);
  const versions = useVersions(value.id);
  const dates = useDateLocale();
  const select = `${inputClass} dark:bg-slate-900!`;
  return (
    <div className={`${PANEL} flex min-w-0 flex-col gap-3 p-4`}>
      <Field label={c.side(letter)}>
        {(id) => (
          <select
            id={id}
            value={value.id}
            onChange={(e) => onChange({ id: e.target.value })}
            className={select}
          >
            {index.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === index.activeId ? liveName : p.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {(versions.length > 0 || value.revision !== undefined) && (
        <Field label={c.version}>
          {(id) => (
            <select
              id={id}
              value={value.revision ?? ''}
              onChange={(e) =>
                onChange({
                  id: value.id,
                  ...(e.target.value ? { revision: Number(e.target.value) } : {}),
                })
              }
              className={select}
            >
              <option value="">{c.now}</option>
              {versions.map((v) => (
                <option key={v.revision} value={v.revision}>
                  {new Date(v.savedAt).toLocaleString(dates, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  {v.byRead ? ` · ${t.versions.byRead}` : ''}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {data === undefined && <p className="text-sm">{t.versions.loading}</p>}
      {data === null && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {c.unreadable}
        </p>
      )}
      {data && value.revision === undefined && value.id !== index.activeId && (
        <div>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => onOpened(projectLibrary().switchTo(value.id), homeOf(data))}
          >
            {c.open(letter)}
          </Button>
        </div>
      )}
    </div>
  );
}

function Result({ a, b, sameProject }: { a: ProjectData; b: ProjectData; sameProject: boolean }) {
  const c = useT().projects.compareView;
  const locale = useLocale();
  const words = useMemo(() => compareInWords(a, b, locale), [a, b, locale]);
  const expert = useExpert();
  const groups = useMemo(
    () =>
      compareProjects(a, b, locale).map((g) =>
        expert ? { ...g, rows: g.rows.filter((r) => r.label !== c.score) } : g,
      ),
    [a, b, locale, expert, c],
  );
  const guests = useMemo(() => (sameProject ? guestChanges(a, b) : null), [a, b, sameProject]);
  const [all, setAll] = useState(false);
  const differing = groups.flatMap((g) => g.rows).filter((r) => r.differs).length;
  const problems = words.problemsA.length + words.problemsB.length > 0;
  const said = words.forA.length + words.forB.length + words.other.length > 0;
  const moved = guests !== null && guests.added.length + guests.removed.length > 0;
  if (differing === 0 && !problems && !moved)
    return (
      <p className={`${PANEL} flex items-center gap-2 p-4 text-sm`}>
        <Equal className="h-4 w-4 shrink-0" aria-hidden />
        {c.same}
      </p>
    );
  return (
    <>
      <section aria-labelledby="compare-words" className="flex flex-col gap-3">
        <h2 id="compare-words" className="text-lg font-semibold">
          {c.meaning}
        </h2>
        {!said && <p className="text-sm">{c.nothingBig}</p>}
        {words.forA.length + words.forB.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            <For title={c.speaksFor('A')} list={words.forA} none={c.noneFor} />
            <For title={c.speaksFor('B')} list={words.forB} none={c.noneFor} />
          </div>
        )}
        {words.other.length > 0 && (
          <div className={`${PANEL} p-4`}>
            <h3 className="text-sm font-semibold">{c.different}</h3>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
              {words.other.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        {moved && (
          <div className={`${PANEL} p-4`}>
            <h3 className="text-sm font-semibold">{c.guests}</h3>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {guests.added.length > 0 && (
                <li className="flex items-start gap-2">
                  <Plus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="min-w-0 wrap-anywhere">{c.added(guests.added.join(', '))}</span>
                </li>
              )}
              {guests.removed.length > 0 && (
                <li className="flex items-start gap-2">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="min-w-0 wrap-anywhere">
                    {c.removed(guests.removed.join(', '))}
                  </span>
                </li>
              )}
            </ul>
          </div>
        )}
      </section>

      {problems && (
        <section aria-labelledby="compare-problems" className="flex flex-col gap-3">
          <h2 id="compare-problems" className="text-lg font-semibold">
            {c.problems}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            <Problems title={c.onlyIn('A')} list={words.problemsA} none={c.noProblems} />
            <Problems title={c.onlyIn('B')} list={words.problemsB} none={c.noProblems} />
          </div>
        </section>
      )}

      <section aria-labelledby="compare-numbers" className="flex flex-col gap-3">
        <h2 id="compare-numbers" className="text-lg font-semibold">
          {c.numbers}
        </h2>
        <Toggle label={c.showAll} checked={all} onChange={setAll} />
        {differing === 0 && !all ? (
          <p className="text-sm">{c.sameNumbers}</p>
        ) : (
          <Numbers groups={groups} all={all} />
        )}
      </section>
    </>
  );
}

function For({ title, list, none }: { title: string; list: string[]; none: string }) {
  return (
    <div className={`${PANEL} p-4`}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{none}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
          {list.map((w) => (
            <li key={w} className="flex items-start gap-2">
              <Plus
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
              <span className="min-w-0">{w}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Problems({ title, list, none }: { title: string; list: Problem[]; none: string }) {
  const severity = useT().common.labels.severity;
  return (
    <div className={`${PANEL} p-4`}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{none}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
          {list.map((p) => {
            const { icon: Icon, text } = SEVERITY_STYLE[p.severity];
            return (
              <li key={p.id} className="flex items-start gap-2">
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${text}`}
                  aria-label={severity[p.severity]}
                />
                <span className="min-w-0 wrap-anywhere">{p.title}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Numbers({ groups, all }: { groups: ReturnType<typeof compareProjects>; all: boolean }) {
  const c = useT().projects.compareView;
  return (
    <div
      className="relative overflow-x-auto bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
      tabIndex={0}
      role="region"
      aria-label={c.numbers}
    >
      <table className="w-full text-left text-sm">
        <thead className="bg-white text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
          <tr>
            {[c.property, 'A', 'B'].map((h) => (
              <th key={h} scope="col" className="px-4 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((g) => {
          const rows = all ? g.rows : g.rows.filter((r) => r.differs);
          if (rows.length === 0) return null;
          return (
            <tbody key={g.title} className="border-t border-slate-200 dark:border-slate-800">
              <tr>
                <th
                  scope="colgroup"
                  colSpan={3}
                  className="bg-white/60 px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:bg-slate-900/40 dark:text-slate-400"
                >
                  {g.title}
                </th>
              </tr>
              {rows.map((r) => {
                // With everything shown, what differs stands out.
                const mark = all && r.differs;
                return (
                  <tr key={r.label} className={mark ? 'bg-accent-500/10' : ''}>
                    <th
                      scope="row"
                      className="px-4 py-1.5 align-top font-normal text-slate-700 dark:text-slate-300"
                    >
                      {r.label}
                      {mark && <span className="sr-only"> ({c.differs})</span>}
                    </th>
                    {[r.a, r.b].map((v, i) => (
                      <td
                        key={i}
                        className={`min-w-40 px-4 py-1.5 align-top ${mark ? 'font-medium' : ''}`}
                      >
                        {v ?? c.none}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

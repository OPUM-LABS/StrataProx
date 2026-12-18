import { ArrowLeft, FolderOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { compareProjects } from '../../engine/compareProjects.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** Two projects' key numbers side by side (PLAN.md v1.5 item 6), opened from the project menu. */
export function CompareView({
  onOpened,
  onBack,
}: {
  onOpened: (result: LibraryResult) => void;
  onBack: () => void;
}) {
  const index = useLibraryIndex();
  const t = useT();
  const c = t.projects.compareView;
  const locale = useLocale();
  // The open project changes live; re-read it when it does.
  const live = useProject((s) => s);
  const liveData = useMemo(() => pickProjectData(live), [live]);
  const others = index.projects.filter((p) => p.id !== index.activeId);
  const [left, setLeft] = useState(index.activeId);
  const [right, setRight] = useState(others.at(-1)?.id ?? index.activeId);
  const [onlyDiff, setOnlyDiff] = useState(false);

  const names = new Map(
    index.projects.map((p) => [p.id, p.id === index.activeId ? liveData.config.meta.name : p.name]),
  );
  const a = useMemo(
    () => (left === index.activeId ? liveData : projectLibrary().read(left)),
    [left, index, liveData],
  );
  const b = useMemo(
    () => (right === index.activeId ? liveData : projectLibrary().read(right)),
    [right, index, liveData],
  );
  const groups = useMemo(() => compareProjects(a, b, locale), [a, b, locale]);

  const picker = (label: string, value: string, set: (id: string) => void, data: unknown) => (
    <div className="flex flex-col gap-2">
      <Field label={label}>
        {(id) => (
          <select
            id={id}
            value={value}
            onChange={(e) => set(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            {index.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {names.get(p.id)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {data === null && <p className="text-xs text-red-700 dark:text-red-400">{c.unreadable}</p>}
      {value !== index.activeId && data !== null && (
        <div>
          <Button
            variant="ghost"
            icon={<FolderOpen className="h-4 w-4" />}
            onClick={() => onOpened(projectLibrary().switchTo(value))}
          >
            {c.openThis(names.get(value) ?? '')}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>
        </div>
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          {c.back}
        </Button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {picker(c.left, left, setLeft, a)}
        {picker(c.right, right, setRight, b)}
      </div>

      <Toggle label={c.onlyDifferences} checked={onlyDiff} onChange={setOnlyDiff} />

      <div
        className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
        tabIndex={0}
        role="region"
        aria-label={c.title}
      >
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                {c.property}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {names.get(left)}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {names.get(right)}
              </th>
            </tr>
          </thead>
          {groups.map((g) => {
            const rows = onlyDiff ? g.rows.filter((r) => r.differs) : g.rows;
            if (rows.length === 0) return null;
            return (
              <tbody key={g.title} className="border-t border-slate-200 dark:border-slate-800">
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={3}
                    className="bg-slate-50/60 px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:bg-slate-900/40 dark:text-slate-400"
                  >
                    {g.title}
                  </th>
                </tr>
                {rows.map((r) => (
                  <tr key={r.label} className={r.differs ? 'bg-accent-500/10' : ''}>
                    <th
                      scope="row"
                      className="px-4 py-1.5 align-top font-normal text-slate-700 dark:text-slate-300"
                    >
                      {r.label}
                      {r.differs && <span className="sr-only"> ({c.differs})</span>}
                    </th>
                    <td className={`px-4 py-1.5 align-top ${r.differs ? 'font-medium' : ''}`}>
                      {r.a ?? c.none}
                    </td>
                    <td className={`px-4 py-1.5 align-top ${r.differs ? 'font-medium' : ''}`}>
                      {r.b ?? c.none}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </div>
  );
}

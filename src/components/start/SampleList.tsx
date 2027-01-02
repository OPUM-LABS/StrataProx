// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { SAMPLES, type Sample } from '../../model/samples.ts';

/** The sample projects to start from. */
export function SampleList({ onPick }: { onPick: (sample: Sample) => void }) {
  const { items, tags } = useT().app.samples;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {SAMPLES.map((s) => {
        const text = items[s.id] ?? s;
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="flex h-full w-full cursor-pointer flex-col gap-1.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 p-4 text-left transition-colors hover:border-accent-500 hover:bg-accent-500/5 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700"
            >
              <span className="text-sm font-semibold">{text.title}</span>
              <span className="text-xs text-slate-600 dark:text-slate-400">{text.description}</span>
              <span className="mt-auto flex flex-wrap gap-1 pt-1">
                {s.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {tags[tag] ?? tag}
                  </span>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

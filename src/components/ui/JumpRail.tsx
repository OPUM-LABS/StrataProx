// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { goesOn } from '../../lib/useScrollCurrentIntoView.ts';
import { useEffect, useId } from 'react';
import { jumpTo, tellJumps } from '../../lib/pageJumps.ts';

/**
 * A left column of jumps to the parts of a page; `id` is a section's or an element's id.
 * With a `heading` it is a group of its own, set in under it, e.g. the parts of a document.
 */
export function JumpRail({
  label,
  heading,
  mark,
  lang,
  items,
  page,
}: {
  label: string;
  heading?: string;
  /** Beside the heading, e.g. the language of the items. */
  mark?: string;
  /** Language of the items, when it can differ from the app's. */
  lang?: string;
  items: { id: string; title: string }[];
  /** The page they are on, when this column stands beside other pages too. */
  page?: string;
}) {
  const key = useId();
  const parts = JSON.stringify(items);
  useEffect(() => {
    // Parts of another page are no jump on this one.
    if (page && window.location.hash !== page) return;
    return tellJumps(key, { heading: heading ?? label, lang, items: JSON.parse(parts) as typeof items }); // prettier-ignore
  }, [key, heading, label, lang, parts, page]);
  return (
    <nav aria-label={label} className="print:hidden">
      {heading && (
        <p className="mb-1 flex items-center gap-2 px-3 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
          {heading}
          {mark && (
            <span className="rounded-sm border border-slate-300 px-1 font-mono text-[11px] dark:border-slate-700">
              {mark}
            </span>
          )}
        </p>
      )}
      <ol
        lang={lang}
        className={`flex gap-1 overflow-x-auto lg:flex-col ${goesOn} ${heading ? 'lg:ml-3 lg:border-l lg:border-slate-300 lg:dark:border-slate-700' : ''}`}
      >
        {items.map((c) => (
          <li key={c.id} className="shrink-0">
            <a
              href={`#${c.id}`}
              onClick={(e) => {
                // The hash is the router's: scroll instead of navigating.
                e.preventDefault();
                jumpTo(c.id, page);
              }}
              className="block rounded-lg px-3 py-1.5 text-sm whitespace-nowrap text-slate-600 lg:whitespace-normal transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-900"
            >
              {c.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

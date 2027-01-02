// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import type { FindingItem } from '../../engine/rulesEngine.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

const SHORT = 5;

/** What a finding is about, one per line; `links` leads to the page of each guest. */
export function FindingItems({ items, links = false }: { items: FindingItem[]; links?: boolean }) {
  const t = useT().health.card;
  const guests = useProject((s) => s.guests);
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  // Hiding a single line would save nothing.
  const long = items.length > SHORT + 1;
  const shown = long && !all ? items.slice(0, SHORT) : items;
  return (
    <div className="mt-2 text-xs">
      <ul className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {shown.map((item, i) => (
          <li key={i} className="py-1.5 leading-snug">
            <p className="font-medium wrap-anywhere text-slate-900 dark:text-slate-100">
              {links && item.guest !== undefined && guests.some((g) => g.id === item.guest) ? (
                <a
                  href={toHash({ view: 'guests', guest: item.guest })}
                  className="underline decoration-slate-400 underline-offset-2 hover:decoration-accent-500"
                >
                  {item.name}
                </a>
              ) : (
                item.name
              )}
              {item.guest !== undefined && (
                <span className="ml-1.5 font-mono font-normal text-slate-600 dark:text-slate-400">
                  {item.guest}
                </span>
              )}
            </p>
            {item.note && (
              <p className="mt-0.5 wrap-anywhere text-slate-600 dark:text-slate-400">{item.note}</p>
            )}
          </li>
        ))}
      </ul>
      {long && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-1 rounded py-0.5 font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          {all ? t.showLess : t.showAll(items.length)}
        </button>
      )}
    </div>
  );
}

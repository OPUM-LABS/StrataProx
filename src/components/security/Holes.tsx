import { useState } from 'react';
import { LIKELY_FROM } from '../../engine/securitySummary.ts';
import { useT } from '../../i18n/index.ts';
import type { Hole } from '../../model/securityFacts.ts';

const SHOWN = 4;

/** Numbers of holes with what is known of each; the most urgent first, the rest on demand. */
export function Holes({ holes }: { holes: readonly Hole[] }) {
  const t = useT().security;
  const [all, setAll] = useState(false);
  const shown = all ? holes : holes.slice(0, SHOWN);
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {shown.map((h) => (
        <li key={h.id} className="break-words">
          <a
            href={h.url}
            target="_blank"
            rel="noreferrer"
            className="font-mono underline decoration-slate-400 underline-offset-2 hover:decoration-accent-500"
          >
            {h.id}
          </a>
          {h.attacked && (
            <span className="ml-1.5 rounded bg-red-500/10 px-1 font-medium text-red-700 dark:text-red-300">
              {t.attackedNow}
            </span>
          )}
          {!h.attacked && (h.likely ?? 0) >= LIKELY_FROM && (
            <span className="ml-1.5 rounded bg-amber-500/10 px-1 font-medium text-amber-800 dark:text-amber-300">
              {t.likely(Math.round(h.likely! * 100))}
            </span>
          )}
          {h.title && (
            <span
              className="ml-1.5 line-clamp-2 inline text-slate-600 dark:text-slate-400"
              title={h.title}
            >
              {h.title.length > 110 ? `${h.title.slice(0, 110)} …` : h.title}
            </span>
          )}
        </li>
      ))}
      {holes.length > SHOWN && (
        <li>
          <button
            type="button"
            onClick={() => setAll(!all)}
            className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {all ? t.fewer : t.more(holes.length - SHOWN)}
          </button>
        </li>
      )}
    </ul>
  );
}

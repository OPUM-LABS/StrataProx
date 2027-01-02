// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { hasUpdate } from '../../engine/securityAccept.ts';
import { LIKELY_FROM } from '../../engine/securitySummary.ts';
import { useT } from '../../i18n/index.ts';
import type { Finding, Hole } from '../../model/securityFacts.ts';
import { AcceptForm } from './AcceptForm.tsx';
import { useAccept } from './acceptContext.ts';

const SHOWN = 4;
const WEEK = 7 * 24 * 3600_000;

/** Numbers of holes with what is known of each; the most urgent first, the rest on demand. */
export function Holes({
  holes,
  of,
}: {
  holes: readonly Hole[];
  /** The package they are in, and whether there is an update. */
  of: Pick<Finding, 'package' | 'state'>;
}) {
  const { accept } = useAccept();
  const [accepting, setAccepting] = useState('');
  const [now] = useState(Date.now);
  const isNew = (h: Hole) => !!h.since && !h.initial && now - Date.parse(h.since) < WEEK;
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
          {isNew(h) && (
            <span className="ml-1.5 rounded bg-blue-500/10 px-1 font-medium text-blue-700 dark:text-blue-300">
              {t.isNew}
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
          {h.cves && (
            <span className="ml-1.5 text-slate-600 dark:text-slate-400" title={h.cves.join(', ')}>
              ({h.cves.slice(0, 2).join(', ')}
              {h.cves.length > 2 && ` +${h.cves.length - 2}`})
            </span>
          )}
          {accept && accepting !== h.id && (
            <button
              type="button"
              aria-label={t.accept.label(h.id)}
              onClick={() => setAccepting(h.id)}
              className="ml-1.5 text-slate-600 underline decoration-dotted underline-offset-2 hover:decoration-solid dark:text-slate-400"
            >
              {t.accept.button}
            </button>
          )}
          {accept && accepting === h.id && (
            <AcceptForm
              about={{ package: of.package, hole: h.id, waiting: !hasUpdate(of.state) }}
              onAccept={accept}
              onClose={() => setAccepting('')}
            />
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

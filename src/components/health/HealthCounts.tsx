// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Evaluation } from '../../engine/rulesEngine.ts';
import { useT } from '../../i18n/index.ts';
import { SEVERITY_STYLE } from './severity.ts';

/** How many of each kind; what is not known is part of it, as the score leaves it out. */
export function HealthCounts({ evaluation }: { evaluation: Evaluation }) {
  const t = useT().health.counts;
  const { counts, unknown } = evaluation;
  const chips = [
    { key: 'critical', tone: 'critical', n: counts.critical, text: t.critical(counts.critical) },
    { key: 'warning', tone: 'warning', n: counts.warning, text: t.warning(counts.warning) },
    { key: 'info', tone: 'info', n: counts.info, text: t.recommendation(counts.info) },
    { key: 'accepted', tone: 'accepted', n: counts.accepted, text: t.accepted(counts.accepted) },
    { key: 'unknown', tone: 'info', n: unknown.length, text: t.unknown(unknown.length) },
  ] as const;
  const shown = chips.filter((c) => c.n > 0);
  return (
    <div className="flex flex-wrap gap-1.5" aria-live="polite">
      {(shown.length > 0 ? shown : chips.slice(0, 1)).map((c) => (
        <span
          key={c.key}
          className={`rounded-sm px-2 py-0.5 text-xs font-medium ${SEVERITY_STYLE[c.tone].chip}`}
        >
          {c.text}
        </span>
      ))}
    </div>
  );
}

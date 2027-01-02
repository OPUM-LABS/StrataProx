// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { Evaluation } from '../../engine/rulesEngine.ts';
import { scoreVerdict, settled } from './severity.ts';

interface ScoreRingProps {
  score: number;
  counts: Evaluation['counts'];
  /** What the open questions cost. */
  asked: number;
}

/** Circular 0–100 health score. */
export function ScoreRing({ score, counts, asked }: ScoreRingProps) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const t = useT();
  const { color, verdict, text } = scoreVerdict(score, counts.critical > 0, settled(counts), asked); // prettier-ignore
  const label = t.health.score.verdict[verdict];
  return (
    <div className="flex items-center gap-3">
      <svg
        viewBox="0 0 64 64"
        className="h-16 w-16 -rotate-90"
        role="img"
        aria-label={t.health.score.ariaLabel(score, label)}
      >
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          stroke={color}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ transition: 'stroke-dashoffset 400ms ease, stroke 400ms ease' }}
        />
        <text
          x="32"
          y="32"
          textAnchor="middle"
          dominantBaseline="central"
          transform="rotate(90 32 32)"
          className="fill-current font-mono text-[15px] font-semibold"
        >
          {score}
        </text>
      </svg>
      <div>
        <p className={`text-sm font-semibold ${text}`}>{label}</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.health.score.caption}</p>
      </div>
    </div>
  );
}

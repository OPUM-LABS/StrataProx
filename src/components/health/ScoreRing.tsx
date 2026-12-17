import { scoreVerdict } from './severity.ts';

interface ScoreRingProps {
  score: number;
  hasCritical: boolean;
}

/** Circular 0–100 health score. */
export function ScoreRing({ score, hasCritical }: ScoreRingProps) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const { color, label } = scoreVerdict(score, hasCritical);
  return (
    <div className="flex items-center gap-3">
      <svg
        viewBox="0 0 64 64"
        className="h-16 w-16 -rotate-90"
        role="img"
        aria-label={`Health score ${score} of 100: ${label}`}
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
        <p className="text-sm font-semibold" style={{ color }}>
          {label}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">Health score / 100</p>
      </div>
    </div>
  );
}

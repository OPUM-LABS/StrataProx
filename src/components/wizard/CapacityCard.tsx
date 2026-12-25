/** One figure of the card: what it is, its value and a short remark. */
export interface CapacityStat {
  label: string;
  value: string;
  sub: string;
}

const TONE = {
  none: '',
  ok: 'text-emerald-700 dark:text-emerald-400',
  over: 'text-amber-700 dark:text-amber-400',
  full: 'text-red-700 dark:text-red-400',
};

/** The space of a storage: its figures, a fill bar from 0 to usable, and what limits it. */
export function CapacityCard({
  stats,
  planned,
  plannedTone,
  plannedFill,
  safe,
  nearfull = 1,
  scale,
  usable,
  children,
}: {
  stats: CapacityStat[];
  planned: CapacityStat;
  plannedTone: keyof typeof TONE;
  /** Shares of the usable space, 0–1. */
  plannedFill: number | null;
  safe: number;
  nearfull?: number;
  /** Under the bar, between 0 and the usable space. */
  scale: string;
  usable: string;
  children: React.ReactNode;
}) {
  const width = (share: number) => `${Math.round(share * 100)}%`;
  return (
    <div className="@container bg-white dark:bg-slate-900 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <dl
        className={`grid grid-cols-2 gap-4 ${stats.length === 2 ? '@md:grid-cols-3' : '@lg:grid-cols-4'}`}
      >
        {[...stats, planned].map((s) => (
          <div key={s.label} className="flex flex-col">
            <dt className="text-xs text-slate-600 dark:text-slate-400">{s.label}</dt>
            <dd
              className={`font-mono text-lg whitespace-nowrap font-semibold tabular-nums ${s === planned ? TONE[plannedTone] : ''}`}
            >
              {s.value}
            </dd>
            <dd className="text-xs text-slate-600 dark:text-slate-400">{s.sub}</dd>
          </div>
        ))}
      </dl>

      {/* The numbers above carry the same information. */}
      <div className="mt-4" aria-hidden>
        <div className="relative h-3 overflow-hidden bg-slate-100 dark:bg-slate-800">
          <div
            className="absolute inset-y-0 left-0 bg-emerald-500/70"
            style={{ width: width(safe) }}
          />
          <div
            className="absolute inset-y-0 bg-amber-400/70"
            style={{ left: width(safe), width: width(nearfull - safe) }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-red-500/70"
            style={{ width: width(1 - nearfull) }}
          />
          {plannedFill !== null && (
            <div
              className="absolute inset-y-0 w-0.5 bg-slate-900 dark:bg-white"
              style={{ left: `calc(${(Math.min(plannedFill, 1) * 100).toFixed(1)}% - 1px)` }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400">
          <span>0</span>
          <span>{scale}</span>
          <span>{usable}</span>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{children}</p>
    </div>
  );
}

import { useT } from '../../i18n/index.ts';

/** How much of the time for something is left, both in milliseconds. */
export function Countdown({ left, total }: { left: number; total: number }) {
  const t = useT().service.deploy.auto;
  const minutes = Math.ceil(left / 60_000);
  const share = Math.max(0, Math.min(1, left / total));
  return (
    <div className="flex max-w-md items-center gap-3">
      <div
        role="progressbar"
        aria-label={t.left(minutes)}
        aria-valuemin={0}
        aria-valuemax={Math.round(total / 60_000)}
        aria-valuenow={minutes}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div
          className={`h-full rounded-full ${share < 0.15 ? 'bg-amber-500' : 'bg-orange-600 dark:bg-orange-500'}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <span className="shrink-0 text-xs text-slate-600 tabular-nums dark:text-slate-400">
        {t.left(minutes)}
      </span>
    </div>
  );
}

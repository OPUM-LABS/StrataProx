import type { ReactNode } from 'react';
import { formatTb } from '../../engine/cephCapacity.ts';
import { POOL_FULL, STORE_FULL, STORE_FULL_NOW } from '../../engine/storageFill.ts';
import type { RealUse } from '../../engine/realStorage.ts';
import { useT } from '../../i18n/index.ts';
import { useDisksText } from './useDisksText.ts';

/** One use of the disks of a server: what it is, its disks, how full it is, and who needs it. */
export function RealRow({
  use,
  name,
  tone,
  children,
}: {
  use: RealUse;
  name: ReactNode;
  /** The colour it has on its card; missing = the card is right here. */
  tone?: string;
  children?: ReactNode;
}) {
  const t = useT();
  const r = t.storage.real;
  const disksText = useDisksText();
  const tb = (bytes: number) => t.common.num(formatTb(bytes / 1e12));
  const { sizeBytes, usedBytes, layout } = use;
  const share = sizeBytes && usedBytes !== undefined ? usedBytes / sizeBytes : null;
  const limit = use.kind === 'zfs' ? POOL_FULL : STORE_FULL;
  const fill =
    share === null || share < limit
      ? 'bg-emerald-600'
      : share < STORE_FULL_NOW
        ? 'bg-amber-500'
        : 'bg-red-600';
  const text = [
    use.set.length > 0 ? disksText(use.set) : r.disksOpen,
    layout && layout !== 'single' && r.layouts[layout],
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="grid grid-cols-1 gap-x-4 gap-y-1 py-2 text-sm @lg:grid-cols-[minmax(8rem,1fr)_minmax(0,1.6fr)_minmax(0,1.4fr)] @lg:items-center">
      <span className="flex min-w-0 items-center gap-2">
        {tone && (
          <span aria-hidden className={`h-3.5 w-3.5 shrink-0 rounded-xs border-2 ${tone}`} />
        )}
        <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
      </span>
      <span className="min-w-0 wrap-anywhere">
        {text}
        {children}
      </span>
      {share === null ? (
        <span className="text-[13px] text-slate-600 dark:text-slate-400">{r.spaceOpen}</span>
      ) : (
        <span className="flex flex-col gap-1">
          {/* The numbers below say the same. */}
          <span
            aria-hidden
            className="block h-2 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700"
          >
            <span
              className={`block h-full ${fill}`}
              style={{ width: `${Math.min(100, share * 100).toFixed(1)}%` }}
            />
          </span>
          <span
            className={`text-[13px] tabular-nums ${share >= limit ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {r.used(tb(usedBytes!), tb(sizeBytes!), Math.round(share * 100))}
          </span>
        </span>
      )}
    </li>
  );
}

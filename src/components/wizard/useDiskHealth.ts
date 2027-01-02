// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { WearState } from '../../engine/measuredWear.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { DiskWear, ServerDisk } from '../../model/serverFacts.ts';

const BAD = 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
const NEUTRAL = 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200';
/** The tag of a verdict. */
export const HEALTH_TAG: Record<WearState, string> = {
  failing: BAD,
  worn: BAD,
  soon: BAD,
  errors: BAD,
  watch: NEUTRAL,
  ok: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  asleep: NEUTRAL,
  unknown: NEUTRAL,
};

/** What a disk reports about itself, in words. */
export function useDiskHealth() {
  const locale = useLocale();
  const t = useT().storage.step.ssdWear;
  const n = (value: number, digits = 0) =>
    value.toLocaleString(locale, { maximumFractionDigits: digits, useGrouping: false });
  /** Bad sectors of a hard disk, those that hurt first; '' = it does not tell. */
  const sectors = (wear: DiskWear | null) => {
    if (!wear || (wear.moved === undefined && wear.pending === undefined)) return '';
    const bad = [
      wear.pending ? t.pending(n(wear.pending)) : '',
      wear.moved ? t.moved(n(wear.moved)) : '',
    ].filter(Boolean);
    return bad.length > 0 ? bad.join(', ') : t.noBad;
  };
  /** The one thing that says most: the life used of an SSD, the sectors of a hard disk. */
  const main = (d: ServerDisk): string => {
    const wear = d.wear ?? null;
    if (d.rotational) return sectors(wear);
    return wear?.used == null ? '' : t.life(n(wear.used));
  };
  const errors = (d: ServerDisk): string => (d.wear?.errors ? t.errors(n(d.wear.errors)) : '');
  const left = (years: number | null): string =>
    years === null ? '' : years > 10 ? t.leftLong : t.left(n(years, 1));
  return { n, main, errors, left, states: t.states };
}

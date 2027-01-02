// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDateLocale } from '../../i18n/index.ts';

/** Times and sizes as the reader writes them. */
export function useShown() {
  const dates = useDateLocale();
  const format = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const day = new Intl.DateTimeFormat(dates, { dateStyle: 'medium' });
  return {
    at: (at: string) => format.format(new Date(at)),
    day: (at: string) => day.format(new Date(at)),
    size: (bytes: number) => {
      const [n, unit] =
        bytes >= 1e9 ? [bytes / 1e9, 'GB'] : bytes >= 1e6 ? [bytes / 1e6, 'MB'] : [bytes / 1e3, 'kB']; // prettier-ignore
      return `${n.toLocaleString(dates, { maximumFractionDigits: n >= 10 ? 0 : 1 })} ${unit}`;
    },
  };
}

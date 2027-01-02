// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDateLocale, useT } from '../../i18n/index.ts';
import { useAwayHost } from '../service/useAway.ts';
import { useReading } from '../service/useReading.ts';
import { Banner } from '../ui/Banner.tsx';

/** After a read that failed: what is shown was so then, and nobody knows how it is now. */
export function DoubtNote({ readAt, failedAt }: { readAt: string; failedAt: string | undefined }) {
  const T = useT();
  const t = T.output.operation.doubt;
  const dates = useDateLocale();
  const { cluster, failed } = useReading('state');
  const away = useAwayHost(cluster, failed);
  if (!failedAt || !readAt) return null;
  const time = (iso: string) =>
    new Date(iso).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    // Somebody has switched it off to work on it: that is no fault, and it goes on by itself.
    <Banner tone={away ? 'info' : 'warning'} title={t.title(time(readAt))}>
      <p>{away ? T.service.reads.away(away) : t.text(time(failedAt))}</p>
    </Banner>
  );
}

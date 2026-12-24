import { useDateLocale, useT } from '../../i18n/index.ts';
import { Banner } from '../ui/Banner.tsx';

/** After a read that failed: what is shown was so then, and nobody knows how it is now. */
export function DoubtNote({ readAt, failedAt }: { readAt: string; failedAt: string | undefined }) {
  const t = useT().output.operation.doubt;
  const dates = useDateLocale();
  if (!failedAt || !readAt) return null;
  const time = (iso: string) =>
    new Date(iso).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Banner tone="warning" title={t.title(time(readAt))}>
      <p>{t.text(time(failedAt))}</p>
    </Banner>
  );
}

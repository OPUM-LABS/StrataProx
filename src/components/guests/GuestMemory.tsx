import { useMemo } from 'react';
import { memoryCause } from '../../engine/memoryCause.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { InlineCode } from '../ui/InlineCode.tsx';

/** Why the memory of a guest ran out, who used most of it, and what helps. */
export function GuestMemory({ live, readAt }: { live: LiveGuest; readAt: string }) {
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const T = useT();
  const t = T.guests.memory;
  const cause = useMemo(
    () => memoryCause(live, servers, readAt, locale),
    [live, servers, readAt, locale],
  );
  if (!cause) return null;
  const { facts, top, tips } = cause;
  return (
    <section
      data-section="guest-memory"
      className="flex flex-col gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
    >
      <h2 className="text-sm font-semibold">{t.title}</h2>
      {facts.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {top.length > 1 && (
        <div>
          <h3 className="text-xs text-slate-600 dark:text-slate-400">{t.top}</h3>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {top.map((p) => (
              <li key={p.name}>
                {p.name}{' '}
                <span className="text-slate-600 tabular-nums dark:text-slate-400">
                  {T.common.num(String(Math.round(p.usedGb * 10) / 10))} GB
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tips.length > 0 && (
        <div>
          <h3 className="text-xs text-slate-600 dark:text-slate-400">{t.help}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {tips.map((tip) => (
              <li key={tip}>
                <InlineCode text={tip} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

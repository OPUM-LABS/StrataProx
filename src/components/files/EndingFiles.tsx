// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CalendarCheck, CalendarClock, Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { showDay } from '../../lib/days.ts';
import { changeFile } from '../../lib/fileApi.ts';
import { endState, endText } from '../../lib/fileEnds.ts';
import { placeOf } from '../../lib/filePlace.ts';
import type { ListedFile } from '../../lib/fileTypes.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { localDay } from '../../lib/routines.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { lookUpEnds } from '../../store/fileEnds.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FileLink } from './FileLink.tsx';
import { usePlaces } from './usePlaces.ts';

/** Contracts and warranties with the day they end; one that is dealt with is no task any more. */
export function EndingFiles({
  files,
  projectOf,
}: {
  files: readonly ListedFile[];
  /** The name of the project, where that is not clear from the page. */
  projectOf?: (id?: string) => string;
}) {
  const T = useT();
  const t = T.files;
  const locale = useLocale();
  const dates = useDateLocale();
  const placesOf = usePlaces();
  const today = localDay();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const settle = async (f: ListedFile) => {
    setBusy(f.id);
    setError(null);
    try {
      await changeFile({ id: f.id, settled: true });
      await lookUpEnds(true);
    } catch (e) {
      setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    }
    setBusy('');
  };
  return (
    <div className="flex flex-col gap-2">
      {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {files.map((f) => {
          const now = endState(f, today) !== 'later';
          const Icon = now ? CalendarClock : CalendarCheck;
          const at = f.of && f.project && placeOf(f.of, placesOf(f.project))?.place.label;
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
              <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                <Icon
                  aria-hidden
                  className={`mt-0.5 h-5 w-5 shrink-0 ${now ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}
                />
                <div className="min-w-0">
                  <FileLink file={f} />
                  <p className="text-[13px] text-slate-600 dark:text-slate-400">
                    <span className={now ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>
                      {endText(f, today, locale, showDay(f.until!, dates))}
                    </span>
                    {[projectOf?.(f.project), at]
                      .filter(Boolean)
                      .map((x) => ` · ${x}`)
                      .join('')}
                  </p>
                  {f.note && (
                    <p className="text-[13px] whitespace-pre-line wrap-anywhere">{f.note}</p>
                  )}
                </div>
              </div>
              {f.right === 'edit' && (
                <div className="flex flex-wrap gap-2">
                  {now && (
                    <Button
                      variant="primary"
                      icon={<Check className="h-4 w-4" aria-hidden />}
                      title={t.ends.settledTitle}
                      busy={busy === f.id}
                      disabled={busy !== ''}
                      onClick={() => void settle(f)}
                    >
                      {t.ends.settled}
                      <span className="sr-only">: {f.name}</span>
                    </Button>
                  )}
                  <Button
                    icon={<Pencil className="h-4 w-4" aria-hidden />}
                    onClick={() =>
                      goToElement(
                        toHash(
                          f.project && !projectOf
                            ? { view: 'files' }
                            : { view: 'customers', customer: f.customer },
                        ),
                        [`[data-file="${f.id}"]`],
                      )
                    }
                  >
                    {t.ends.other}
                    <span className="sr-only">: {f.name}</span>
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

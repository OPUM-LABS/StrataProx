// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDateLocale, useT } from '../../i18n/index.ts';
import type { AcceptedHole, CheckedMachine } from '../../model/securityFacts.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { useAccept } from './acceptContext.ts';

/** What somebody decided to live with, with the reason and until when. */
export function Accepted({
  taken,
}: {
  taken: { accepted: AcceptedHole; machines: CheckedMachine[] }[];
}) {
  const t = useT().security.accept;
  const dates = useDateLocale();
  const { takeBack } = useAccept();
  if (taken.length === 0) return null;
  return (
    <FormSection id="security-accepted" title={t.title} description={t.intro}>
      <ul className="flex flex-col gap-3 text-sm">
        {taken.map(({ accepted: a, machines }) => (
          <li key={a.key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">
                {a.hole} <span className="font-normal">({a.package})</span>
              </p>
              <p className="break-words">{a.reason}</p>
              <p className="text-xs break-words text-slate-600 dark:text-slate-400">
                {[
                  machines.map((m) => m.name).join(', '),
                  t.until(new Date(a.until).toLocaleDateString(dates, { dateStyle: 'medium' })),
                  a.by && t.by(a.by),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {takeBack && <Button onClick={() => void takeBack(a.key)}>{t.back}</Button>}
          </li>
        ))}
      </ul>
    </FormSection>
  );
}

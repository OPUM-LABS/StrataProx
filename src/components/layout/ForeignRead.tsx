// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { answeredForeign, useForeignRead } from '../../store/foreignRead.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/** Asks before the read of another cluster goes into the open project, whichever page is open. */
export function ForeignRead() {
  const t = useT().service.reads.foreign;
  const read = useForeignRead(useLibraryIndex().activeId);
  if (!read) return null;
  const answer = (what: 'take' | 'leave') => {
    answeredForeign(read);
    read[what]();
  };
  const rows = [
    [t.read, read.read],
    [t.own, read.own],
  ] as const;
  return (
    <FormWindow title={t.title} onClose={() => answer('leave')}>
      <div className="flex flex-col gap-4 text-sm">
        <dl className="flex flex-col gap-2">
          {rows.map(([label, { cluster, hosts }]) => (
            <div key={label}>
              <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
              <dd className="font-medium wrap-anywhere">
                {[cluster && t.cluster(cluster), hosts.join(', ')].filter(Boolean).join(': ')}
              </dd>
            </div>
          ))}
        </dl>
        {read.read.hosts.some((h) => read.own.hosts.includes(h)) && <p>{t.cards}</p>}
        <p>{t.text}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => answer('leave')}>
            {t.leave}
          </Button>
          <Button onClick={() => answer('take')}>{t.take}</Button>
        </div>
        <p className="text-slate-600 dark:text-slate-400">{t.stays}</p>
      </div>
    </FormWindow>
  );
}

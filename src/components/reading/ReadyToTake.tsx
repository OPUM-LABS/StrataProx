// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDownToLine } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import type { ReadPlaces } from './useReadPlaces.ts';

/** Above the list of the servers: some of them reported, and one button takes them all over. */
export function ReadyToTake({
  places: { open, wanted },
  planned,
  onTake,
}: {
  places: ReadPlaces;
  planned: number;
  onTake: () => void;
}) {
  const t = useT().bare;
  if (open.length === 0) return null;
  return (
    <div
      data-guide="reported"
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800"
    >
      <p className="min-w-0 flex-1 basis-64 text-sm">
        <span className="font-semibold">{t.reported(open.length)}</span>{' '}
        {t.reportedText(open.length)}
      </p>
      <span className="flex items-center gap-2">
        <Button
          variant="primary"
          icon={<ArrowDownToLine className="h-4 w-4" aria-hidden />}
          onClick={onTake}
        >
          {wanted > planned ? t.takeAdding(open.length, wanted) : t.take(open.length)}
        </Button>
        <Info of={t.take(open.length)}>{t.takeText}</Info>
      </span>
    </div>
  );
}

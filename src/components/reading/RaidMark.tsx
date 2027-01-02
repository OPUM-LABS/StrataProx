// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import type { RaidFacts } from '../../model/serverFacts.ts';
import { Explained } from '../ui/Explained.tsx';

/** A RAID controller that keeps the disks to itself, with what to do about it behind it. */
export function RaidMark({ raid }: { raid: RaidFacts[number] }) {
  const t = useT().bare.raid;
  const bundled = raid.state === 'bundled';
  return (
    <Explained
      text={bundled ? t.bundledText(raid.name, raid.disks.join(', ')) : t.emptyText(raid.name)}
      className="inline-flex cursor-help items-center gap-1 rounded-sm text-[13px] font-medium text-amber-800 underline decoration-dotted underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-amber-300"
    >
      <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {bundled ? t.bundled : t.empty}
    </Explained>
  );
}

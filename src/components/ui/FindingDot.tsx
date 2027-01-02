// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { SectionMark } from '../../lib/sections.ts';

/** A red or yellow dot: the section holds an open critical finding or warning. */
export function FindingDot({ mark }: { mark: SectionMark }) {
  const t = useT();
  return (
    <span
      role="img"
      aria-label={t.common.sections[mark]}
      title={t.common.sections[mark]}
      className={`h-2 w-2 shrink-0 rounded-full ${mark === 'critical' ? 'bg-red-500' : mark === 'warning' ? 'bg-amber-500' : 'border-2 border-accent-600 dark:border-accent-400'}`}
    />
  );
}

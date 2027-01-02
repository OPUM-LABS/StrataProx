// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { NumberKind } from '../../lib/ownNumbers.ts';

/** The number of a customer or a project beside its name; nothing where there is none. */
export function OwnNumber({ kind, number }: { kind: NumberKind; number: string | undefined }) {
  const t = useT().projects.numbers;
  if (!number) return null;
  return (
    <span
      title={t[kind]}
      className="shrink-0 font-mono text-[13px] font-normal text-slate-600 dark:text-slate-400"
    >
      <span className="sr-only">{t[kind]} </span>
      {number}
    </span>
  );
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { isFolded, setFolded, useSections } from '../../lib/sections.ts';
import { Button } from './Button.tsx';

/** Opens all sections of the page, or folds them once all are open; not for a single one. */
export function FoldAll() {
  const t = useT();
  const state = useSections();
  const { sections } = state;
  if (sections.length < 2) return null;
  const anyFolded = sections.some((s) => isFolded(state, s.id, s.startsFolded));
  const Icon = anyFolded ? ChevronsUpDown : ChevronsDownUp;
  return (
    <Button
      className="self-end print:hidden"
      icon={<Icon className="h-4 w-4" aria-hidden />}
      onClick={() =>
        setFolded(
          sections.map((s) => s.id),
          !anyFolded,
        )
      }
    >
      {anyFolded ? t.common.sections.expandAll : t.common.sections.collapseAll}
    </Button>
  );
}

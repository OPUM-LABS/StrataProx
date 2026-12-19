import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { isFolded, setFolded, useSections } from '../../lib/sections.ts';
import { Button } from './Button.tsx';

/** Folds or opens all sections of the page; nothing while there is only one. */
export function FoldAll() {
  const t = useT();
  const state = useSections();
  const { sections } = state;
  if (sections.length < 2) return null;
  const allFolded = sections.every((s) => isFolded(state, s.id, s.startsFolded));
  const Icon = allFolded ? ChevronsUpDown : ChevronsDownUp;
  return (
    <Button
      className="self-end print:hidden"
      icon={<Icon className="h-4 w-4" aria-hidden />}
      onClick={() =>
        setFolded(
          sections.map((s) => s.id),
          !allFolded,
        )
      }
    >
      {allFolded ? t.common.sections.expandAll : t.common.sections.collapseAll}
    </Button>
  );
}

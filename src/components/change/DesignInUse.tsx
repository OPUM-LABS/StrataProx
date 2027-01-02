// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Lock } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { goToSection } from '../../lib/sections.ts';
import { isSettled } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Button } from '../ui/Button.tsx';

/** Above the design of a cluster that is set up: it is no plan any more, and how to change it. */
export function DesignInUse() {
  const t = useT().projects.change;
  const settled = useProject(isSettled);
  const canEdit = useMayEdit();
  if (!settled || !canEdit) return null;
  return (
    <section
      aria-label={t.inUse.title}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border-l-4 border-emerald-600 bg-white px-4 py-3 text-sm dark:border-emerald-500 dark:bg-slate-900"
    >
      <Lock className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-semibold">{t.inUse.title}</p>
        <p className="text-slate-600 dark:text-slate-400">{t.inUse.text}</p>
      </div>
      <Button
        onClick={() => {
          openPage({ view: 'change' });
          goToSection('change-own');
        }}
      >
        {t.inUse.start}
      </Button>
    </section>
  );
}

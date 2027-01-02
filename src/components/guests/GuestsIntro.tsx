// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRightLeft, Plus } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { useGuestActions } from './useGuestActions.ts';
import { useGuestWay } from './useGuestWay.ts';

/** Name of the page, what planning a guest does here, and the way to plan one. */
export function GuestsIntro() {
  const canEdit = useMayEdit();
  const { guests: t, moves } = useT();
  const name = useProject((s) => s.config.meta.name);
  const change = useProject((s) => (s.change?.repair ? undefined : s.change?.name));
  const way = useGuestWay();
  const { create } = useGuestActions();
  return (
    <header className="flex flex-col gap-3">
      <div>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.intro}</p>
        {change && <p className="mt-1 text-sm font-medium">{t.duringChange(change)}</p>}
      </div>
      {canEdit && (
        <div className="flex flex-col gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3">
          <div className="text-sm">
            <p className="font-semibold">{t.way.title}</p>
            <p className="mt-0.5">{t.way[way]}</p>
            {/* Whoever looks after StrataProx can change that. */}
            {way === 'commands' && hasService && isAdmin && <p className="mt-0.5">{t.way.allow}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => create('linux')}>
              {t.list.createVm}
            </Button>
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => create('container')}
            >
              {t.list.createContainer}
            </Button>
            <Button
              variant="ghost"
              icon={<ArrowRightLeft className="h-4 w-4" aria-hidden />}
              onClick={() => openPage({ view: 'moves' })}
            >
              {moves.card.title}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { tellUndone } from '../../lib/undone.ts';
import { History, ListChecks, Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import { APPLE } from '../../lib/platform.ts';
import type { DesignPage } from '../../store/designHistory.ts';
import { hasService } from '../../lib/service.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { ProjectVersionsDialog } from '../projects/ProjectVersionsDialog.tsx';
import { designHistory, useDesignHistory } from '../../store/useDesignHistory.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { EditsWindow } from './EditsWindow.tsx';

const TEXT = 'textarea, select, [contenteditable], input:not([type="radio"], [type="checkbox"])';

/** One step back or forth in the design, or all of them; also by keyboard. */
export function DesignUndo({ current }: { current: DesignPage }) {
  const t = useT();
  const s = t.app.undo;
  const { count, undo, redo } = useDesignHistory();
  const [, navigate] = useRoute();
  const [said, setSaid] = useState('');
  const { activeId } = useLibraryIndex();
  const name = useProject((x) => x.config.meta.name);
  /** Where StrataProx keeps them. */
  const { local, status } = useProjectSync();
  /** Not with StrataProx yet, and nobody may believe it is. */
  const waits = hasService && (status === 'offline' || status === 'signedOut');
  const versions = hasService && !local.includes(activeId);
  const [older, setOlder] = useState(false);
  /** The design before the edits, while the window with them is open. */
  const [before, setBefore] = useState<ProjectConfig | null>(null);
  const title = useCallback(
    (page: DesignPage) => (page === 'health' ? t.health.title : t.common.steps[page].title),
    [t],
  );
  const go = useCallback(
    (back: boolean) => {
      const step = back ? designHistory.undo() : designHistory.redo();
      tellUndone();
      if (!step) return;
      setSaid((back ? s.undone : s.redone)(title(step)));
      // Where it can be seen.
      if (step !== current)
        navigate(step === 'health' ? { view: 'health' } : { view: 'wizard', step });
    },
    [current, navigate, s, title],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(APPLE ? e.metaKey : e.ctrlKey) || e.altKey) return;
      // In a field, the browser takes back what was typed.
      if ((e.target as Element).matches?.(TEXT) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      go(!e.shiftKey);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);
  const key = APPLE ? '⌘Z' : 'Ctrl+Z';
  return (
    // Always two lines, whatever is in them: the list below must not move with every edit.
    <div className="mb-2 flex flex-col items-start gap-1 px-1">
      <div className="flex max-w-full items-center gap-1">
        <Button
          variant="ghost"
          className="min-w-0 px-2! py-1! text-xs!"
          disabled={!undo}
          title={undo ? `${s.undoOf(title(undo))} (${key})` : s.nothing}
          aria-keyshortcuts={APPLE ? 'Meta+Z' : 'Control+Z'}
          icon={<Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          onClick={() => go(true)}
        >
          <span className="truncate">
            {undo && undo !== current ? s.undoIn(title(undo)) : s.undo}
          </span>
        </Button>
        <Button
          variant="ghost"
          className="shrink-0 px-2! py-1! text-xs!"
          disabled={!redo}
          title={redo ? s.redoOf(title(redo)) : undefined}
          aria-label={s.redo}
          icon={<Redo2 className="h-3.5 w-3.5" aria-hidden />}
          onClick={() => go(false)}
        />
      </div>
      {count === 0 && !redo && versions && (
        <Button
          variant="ghost"
          className="max-w-full px-2! py-1! text-xs! whitespace-nowrap"
          icon={<History className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          onClick={() => setOlder(true)}
        >
          {s.versions}
        </Button>
      )}
      {older && <ProjectVersionsDialog id={activeId} name={name} onClose={() => setOlder(false)} />}
      <Button
        variant="ghost"
        className={`max-w-full px-2! py-1! text-xs! whitespace-nowrap ${count === 0 && !redo && versions ? 'hidden!' : ''}`}
        disabled={count === 0}
        title={count > 0 ? s.changesHint : s.nothing}
        icon={<ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        onClick={() => setBefore(designHistory.start())}
      >
        {s.changes(count)}
      </Button>
      {before && (
        <EditsWindow
          before={before}
          guests={designHistory.startGuests()}
          count={count}
          {...(versions && {
            onVersions: () => {
              setBefore(null);
              setOlder(true);
            },
          })}
          onDiscard={() => {
            designHistory.discard();
            setSaid(s.discarded);
          }}
          onClose={() => setBefore(null)}
        />
      )}
      <p className="px-2 text-[13px] text-slate-600 dark:text-slate-400">
        {waits ? s.waits : s.saved}
      </p>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}

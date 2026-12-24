import { Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { useRoute, type WizardStep } from '../../lib/hashNav.ts';
import { APPLE } from '../../lib/platform.ts';
import { designHistory, useDesignHistory } from '../../store/useDesignHistory.ts';
import { Button } from '../ui/Button.tsx';

const TEXT = 'textarea, select, [contenteditable], input:not([type="radio"], [type="checkbox"])';

/** One step back or forth in the design, or all of them; also by keyboard. */
export function DesignUndo({ current }: { current: WizardStep }) {
  const t = useT();
  const s = t.app.undo;
  const { count, undo, redo } = useDesignHistory();
  const [, navigate] = useRoute();
  const [said, setSaid] = useState('');
  const title = (step: WizardStep) => t.common.steps[step].title;
  const go = useCallback(
    (back: boolean) => {
      const step = back ? designHistory.undo() : designHistory.redo();
      if (!step) return;
      setSaid((back ? s.undone : s.redone)(t.common.steps[step].title));
      // Where it can be seen.
      if (step !== current) navigate({ view: 'wizard', step });
    },
    [current, navigate, s, t],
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
    <div className="mb-2 flex flex-wrap items-center gap-1 px-1">
      <Button
        variant="ghost"
        className="px-2! py-1! text-xs!"
        disabled={!undo}
        title={undo ? `${s.undoOf(title(undo))} (${key})` : s.nothing}
        aria-keyshortcuts={APPLE ? 'Meta+Z' : 'Control+Z'}
        icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => go(true)}
      >
        {s.undo}
      </Button>
      <Button
        variant="ghost"
        className="px-2! py-1! text-xs!"
        disabled={!redo}
        title={redo ? s.redoOf(title(redo)) : undefined}
        aria-label={s.redo}
        icon={<Redo2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => go(false)}
      />
      {count > 0 && (
        <Button
          variant="ghost"
          className="px-2! py-1! text-xs!"
          title={`${s.discard(count)}. ${s.discardHint}`}
          aria-label={s.discard(count)}
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
          onClick={() => {
            designHistory.discard();
            setSaid(s.discarded);
          }}
        >
          {s.discardShort(count)}
        </Button>
      )}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}

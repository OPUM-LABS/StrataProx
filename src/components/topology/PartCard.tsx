import { ArrowRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { CARD_WIDTH } from './cardWidth.ts';
import { DeviceNameInput } from '../wizard/DeviceNameInput.tsx';

export interface ChosenPart {
  /** Server or device, as its name is kept. */
  key: string;
  label: string;
  /** Under the part, in pixels of the figure. */
  left: number;
  top: number;
  /** To where all names and their pattern are set. */
  goNames: () => void;
  /** To its setting; missing = it has none. */
  go?: () => void;
}

/** A server or device of the diagram that was clicked: its name, and the way to its setting. */
export function PartCard({ part, onClose }: { part: ChosenPart; onClose: () => void }) {
  const t = useT();
  const s = t.wizard.names;
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    card.current?.querySelector('input')?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('pointerdown', outside);
      // Back to the part, unless something else was chosen meanwhile.
      if (document.activeElement === document.body && before instanceof SVGElement)
        before.focus({ preventScroll: true });
    };
  }, [onClose]);
  return (
    <div
      ref={card}
      role="dialog"
      aria-label={part.label}
      style={{ left: part.left, top: part.top, width: CARD_WIDTH }}
      className="absolute z-20 flex max-w-full flex-col gap-3 rounded-sm border border-slate-300 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.target as HTMLElement).blur();
          if (e.target instanceof HTMLInputElement) onClose();
        }
        if (e.key !== 'Escape') return;
        // Only the card: the dialog around the diagram stays.
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold break-words">{part.label}</h3>
        <Button
          variant="ghost"
          aria-label={s.card.close}
          icon={<X className="h-4 w-4" aria-hidden />}
          onClick={onClose}
        />
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <Field label={s.name} className="w-full">
          {(id) => (
            <DeviceNameInput key={part.key} id={id} deviceKey={part.key} label={part.label} />
          )}
        </Field>
        <button
          type="button"
          onClick={part.goNames}
          className="text-xs font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {s.card.names}
        </button>
      </div>
      {part.go && (
        <Button
          className="w-fit"
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={part.go}
        >
          {s.card.setting}
        </Button>
      )}
    </div>
  );
}

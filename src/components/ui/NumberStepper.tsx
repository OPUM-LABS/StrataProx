// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Minus, Plus } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { afterClick } from '../../lib/afterClick.ts';
import { LateEdits } from '../../lib/lateEdits.ts';
import { onUndone } from '../../lib/undone.ts';
import { useT } from '../../i18n/index.ts';

interface NumberStepperProps {
  id?: string;
  value: number;
  min: number;
  max: number;
  /** What the buttons add or take away. */
  step?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  describedBy?: string;
  /** Typed numbers count when the field is left: half of one would already take something away. */
  late?: boolean;
}

const btn =
  'flex h-8 w-8 max-sm:h-11 max-sm:w-11 items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-300 dark:hover:bg-slate-800';

export function NumberStepper({
  id,
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  describedBy,
  late: always = false,
}: NumberStepperProps) {
  const settled = useContext(LateEdits);
  const late = always || settled;
  // Local draft so the field can be cleared while typing without committing an invalid value.
  const [draft, setDraft] = useState(String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(String(value));
  }

  // An edit that was not made after all.
  useEffect(() => onUndone(() => setDraft(String(value))), [value]);

  const t = useT();
  /** What was typed and cannot be: without a word, the old number would just be back. */
  const [refused, setRefused] = useState('');
  const commit = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const settle = () => {
    const n = Number(draft);
    if (late && draft !== '' && Number.isInteger(n) && n !== value && n >= min && n <= max)
      onChange(n); // prettier-ignore
    else {
      setRefused(draft !== '' && n !== value ? draft : '');
      setDraft(String(value));
    }
  };

  // What was clicked on must still be there when the button is let go: the number counts after it.
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(settle);
  useEffect(() => {
    last.current = settle;
  });

  const field = (
    <div
      ref={box}
      className="inline-flex w-fit items-stretch overflow-hidden rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
    >
      <button
        type="button"
        className={btn}
        onClick={() => commit(value - step)}
        disabled={value <= min}
        aria-label={t.app.ui.decrease}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (!late && e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max)
            onChange(n);
        }}
        onFocus={() => setRefused('')}
        onBlur={() => afterClick(box.current, () => last.current())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') settle();
        }}
        className="h-8 w-12 max-sm:h-11 border-x border-slate-300 bg-transparent text-center font-mono text-sm [appearance:textfield] focus:outline-none dark:border-slate-700 [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        className={btn}
        onClick={() => commit(value + step)}
        disabled={value >= max}
        aria-label={t.app.ui.increase}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
  if (refused === '') return field;
  return (
    <div className="flex w-fit flex-col gap-1">
      {field}
      <p role="status" className="max-w-48 text-xs text-amber-800 dark:text-amber-300">
        {t.common.outOfRange(refused, min, max)}
      </p>
    </div>
  );
}

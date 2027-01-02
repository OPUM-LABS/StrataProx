// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { ADDRESS } from '../../lib/mailAddress.ts';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';

const MAX = 20;

/** Who gets an email: a field for each, so that it is clear there can be several. */
export function Recipients({
  label,
  value,
  onChange,
  none,
}: {
  label: string;
  value: readonly string[];
  onChange: (next: string[]) => void;
  /** Nobody is possible, and said like this. */
  none?: string;
}) {
  const t = useT().service.mail;
  const id = useId();
  const box = useRef<HTMLFieldSetElement>(null);
  const focus = (n: number) =>
    // The field is there only after the next picture.
    requestAnimationFrame(() => box.current?.querySelectorAll('input')[n]?.focus());
  const set = (n: number, typed: string) => {
    // A list somebody pastes becomes a field for each.
    const parts = typed.split(/[,;\s]+/);
    const several = parts.filter(Boolean).length > 1;
    onChange(value.flatMap((v, i) => (i !== n ? [v] : several ? parts.filter(Boolean) : [parts.find(Boolean) ?? '']))); // prettier-ignore
  };
  return (
    <fieldset ref={box} className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
      </legend>
      {value.length === 0 && none && (
        <p className="text-sm text-slate-600 dark:text-slate-400">{none}</p>
      )}
      {value.map((to, n) => {
        const wrong = to !== '' && !ADDRESS.test(to);
        return (
          <div key={n}>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={t.toOf(n + 1)}
                aria-invalid={wrong || undefined}
                aria-describedby={wrong ? `${id}-${n}` : undefined}
                value={to}
                onChange={(e) => set(n, e.target.value)}
                className={inputClass}
              />
              {(value.length > 1 || none) && (
                <Button
                  variant="ghost"
                  className="shrink-0 px-1.5!"
                  icon={<X className="h-4 w-4" aria-hidden />}
                  aria-label={t.removeTo(to)}
                  title={t.removeTo(to)}
                  onClick={() => {
                    onChange(value.filter((_, i) => i !== n));
                    focus(Math.max(0, n - 1));
                  }}
                />
              )}
            </div>
            {wrong && (
              <p id={`${id}-${n}`} className="mt-1 text-xs text-red-700 dark:text-red-400">
                {t.toBad}
              </p>
            )}
          </div>
        );
      })}
      {value.length < MAX && (
        <div>
          <Button
            variant="ghost"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={value.at(-1) === ''}
            onClick={() => {
              onChange([...value, '']);
              focus(value.length);
            }}
          >
            {t.addTo}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

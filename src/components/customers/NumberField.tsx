// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId } from 'react';
import { useT } from '../../i18n/index.ts';
import { isNumber, MAX_NUMBER, type NumberKind } from '../../lib/ownNumbers.ts';
import { inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';

/** To change the number StrataProx gave; `error` is what it said to the one typed. */
export function NumberField({
  kind,
  value,
  error = null,
  onChange,
}: {
  kind: NumberKind;
  value: string;
  error?: string | null;
  onChange: (value: string) => void;
}) {
  const t = useT().projects.numbers;
  const id = useId();
  const typed = value.trim();
  const says = error ?? (typed !== '' && !isNumber(typed) ? t.wrong(MAX_NUMBER) : null);
  return (
    <div className="flex w-44 flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-700 dark:text-slate-200">
          {t[kind]}
        </label>
        <Info of={t[kind]}>{t.hint}</Info>
      </span>
      <input
        id={id}
        aria-describedby={says ? `${id}-says` : undefined}
        aria-invalid={says !== null || undefined}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} font-mono`}
      />
      {says && (
        <p id={`${id}-says`} role="alert" className="text-[13px] text-red-700 dark:text-red-400">
          {says}
        </p>
      )}
    </div>
  );
}

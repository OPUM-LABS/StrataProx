// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

interface EditableNameProps {
  /** As it is shown. */
  name: string;
  /** What is in the field; '' where the name follows a pattern. */
  value: string;
  placeholder?: string;
  parse: (text: string) => ParseResult<string>;
  onCommit: (name: string) => void;
  /** What it is, for the pencil and the field. */
  label: string;
  /** What to know before one changes it, below the field. */
  note?: string;
  className?: string;
  /** In words, not the name of a machine. */
  plain?: boolean;
}

/** A name that can be changed right where it stands. */
export function EditableName({
  name,
  value,
  placeholder,
  parse,
  onCommit,
  label,
  note,
  className = 'text-sm font-semibold',
  plain = false,
}: EditableNameProps) {
  const [open, setOpen] = useState(false);
  const t = useT();
  if (open)
    return (
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <span className="w-40" ref={(el) => el?.querySelector('input')?.focus()}>
          <ValidatedInput
            mono
            value={value}
            ariaLabel={label}
            {...(placeholder ? { placeholder } : {})}
            parse={parse}
            onCommit={onCommit}
          />
        </span>
        <Button type="submit" icon={<Check className="h-4 w-4" aria-hidden />}>
          {t.admin.done}
        </Button>
        {note && (
          <span className="basis-full text-[13px] text-slate-600 dark:text-slate-400">{note}</span>
        )}
      </form>
    );
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      <span translate="no" className={plain ? 'wrap-anywhere' : 'font-mono wrap-anywhere'}>
        {name}
      </span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
      </button>
    </span>
  );
}

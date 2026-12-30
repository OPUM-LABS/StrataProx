import { useContext, useEffect, useRef, useState } from 'react';
import { LateEdits } from '../../lib/lateEdits.ts';
import { onUndone } from '../../lib/undone.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { useT } from '../../i18n/index.ts';
import { inputClass } from './Field.tsx';

interface ValidatedInputProps<T> {
  id?: string;
  value: T;
  parse: (text: string) => ParseResult<T>;
  format?: (value: T) => string;
  onCommit: (value: T) => void;
  placeholder?: string;
  mono?: boolean;
  className?: string;
  ariaLabel?: string;
  describedBy?: string;
}

/**
 * Text input that only commits valid values to the store. Invalid drafts stay local and
 * show an inline error, so persisted state always passes schema validation.
 */
export function ValidatedInput<T>({
  id,
  value,
  parse,
  format = String,
  onCommit,
  placeholder,
  mono,
  className = '',
  ariaLabel,
  describedBy,
}: ValidatedInputProps<T>) {
  const formatted = format(value);
  const [draft, setDraft] = useState(formatted);
  const [prev, setPrev] = useState(formatted);
  if (prev !== formatted) {
    // The stored value changed elsewhere (import, reset): show it.
    setPrev(formatted);
    setDraft(formatted);
  }

  /** What stood there when somebody came: a wrong entry leaves that, not half of what was typed. */
  const before = useRef(value);
  const [undone, setUndone] = useState(0);
  useEffect(() => onUndone(() => setUndone((n) => n + 1)), []);
  const [seen, setSeen] = useState(undone);
  if (seen !== undone) {
    setSeen(undone);
    setDraft(formatted);
  }

  const late = useContext(LateEdits);
  const settle = () => {
    if (late && result.ok && format(result.value) !== formatted) onCommit(result.value);
  };

  const t = useT();
  const result = parse(draft);
  const error = result.ok ? null : result.error;
  const errorId = id ? `${id}-error` : undefined;

  return (
    <div className={className}>
      <input
        id={id}
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [describedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined
        }
        spellCheck={false}
        autoComplete="off"
        onFocus={() => (before.current = value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          if (late) {
            // What it opens takes the focus at once: the same key would press its first button.
            e.preventDefault();
            settle();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        onBlur={() => {
          settle();
          if (!result.ok && format(before.current) !== formatted) onCommit(before.current);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const r = parse(e.target.value);
          if (!late && r.ok && format(r.value) !== formatted) onCommit(r.value);
        }}
        className={`${inputClass} ${mono ? 'font-mono' : ''} ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-red-500 dark:border-red-500' : ''
        }`}
      />
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-700 dark:text-red-400">
          {t.common.validationError(error)}
        </p>
      )}
    </div>
  );
}

import { useState } from 'react';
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
        onChange={(e) => {
          setDraft(e.target.value);
          const r = parse(e.target.value);
          if (r.ok && format(r.value) !== formatted) onCommit(r.value);
        }}
        className={`${inputClass} ${mono ? 'font-mono' : ''} ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-red-500 dark:border-red-500' : ''
        }`}
      />
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-600 dark:text-red-400">
          {t.common.validationError(error)}
        </p>
      )}
    </div>
  );
}

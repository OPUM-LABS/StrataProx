// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { SIGNED_OUT } from '../../lib/service.ts';
import { projectStore } from '../../store/projectStore.ts';
import { useContext, useEffect, useRef, useState } from 'react';
import { LateEdits } from '../../lib/lateEdits.ts';
import { onUndone } from '../../lib/undone.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { useT } from '../../i18n/index.ts';
import { Button } from './Button.tsx';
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
  /** Empty is no mistake as long as nobody has typed anything. */
  quiet?: boolean;
  /**
   * Taken when somebody leaves the field, not letter by letter: an address half typed is already that of
   * another device. What cannot be goes at once, with the reason: the field never shows what is not kept
   * (round 32).
   */
  onLeave?: boolean;
  /** What to do instead of a value that cannot be; it gets the value from before. */
  offer?: (text: string) => { label: string; run: (before: T) => void } | null;
}

/**
 * What was typed and is no value yet, by project, page and field: somebody looks at another project
 * while the telephone rings, and it is still there afterwards (round 29). Until the page is loaded.
 */
const HALF = new Map<string, string>();
if (typeof window !== 'undefined') window.addEventListener(SIGNED_OUT, () => HALF.clear());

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
  offer,
  quiet = false,
  onLeave = false,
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

  const always = useContext(LateEdits);
  const late = always || onLeave;
  const settle = () => {
    if (late && result.ok && format(result.value) !== formatted) onCommit(result.value);
  };

  const t = useT();
  const result = parse(draft);
  const error = result.ok || (quiet && draft === '') ? null : result.error;
  const errorId = id ? `${id}-error` : undefined;
  const instead = error ? offer?.(draft) : null;
  const box = useRef<HTMLDivElement>(null);
  /** What the field is called, as nothing else of it stays the same when the page is drawn anew. */
  const nameOf = () => {
    const input = box.current?.querySelector('input');
    const label = ariaLabel ?? input?.labels?.[0]?.textContent ?? '';
    return label && `${projectStore.place.key} ${window.location.hash} ${label}`;
  };
  useEffect(() => {
    const kept = HALF.get(nameOf());
    if (kept === undefined) return;
    const later = window.setTimeout(() => setDraft(kept));
    return () => window.clearTimeout(later);
    // Only once, when it comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** What was typed and could not be: without a word, the old value would just be back. */
  const [refused, setRefused] = useState<{ text: string; is: string; why?: string } | null>(null);
  /** What stood there before, unless the way out below the field is what comes next. */
  const restore = (to: EventTarget | null) => {
    if (to instanceof Node && box.current?.contains(to)) return;
    if (result.ok) return;
    if (onLeave) {
      setRefused({ text: draft.trim().slice(0, 60), is: formatted, why: t.common.validationError(result.error) }); // prettier-ignore
      setDraft(formatted);
      HALF.delete(nameOf());
      return;
    }
    if (format(before.current) === formatted) return;
    setRefused({ text: draft.trim().slice(0, 60), is: format(before.current) });
    onCommit(before.current);
  };

  // It could not be when somebody left it, and now it can, as something else has changed: shown without a
  // word and not kept, a paper had another address than the page (round 32).
  const could = useRef(result.ok);
  useEffect(() => {
    const now = result.ok && !could.current;
    could.current = result.ok;
    if (now && result.ok && format(result.value) !== formatted && !box.current?.contains(document.activeElement)) onCommit(result.value); // prettier-ignore
  });

  return (
    <div ref={box} className={className}>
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
        onFocus={(e) => {
          // Back from the button below: it is still the same edit.
          if (e.relatedTarget && box.current?.contains(e.relatedTarget)) return;
          before.current = value;
          setRefused(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          if (late) {
            // What it opens takes the focus at once: the same key would press its first button.
            e.preventDefault();
            settle();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        onBlur={(e) => {
          settle();
          restore(e.relatedTarget);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const r = parse(e.target.value);
          if (!r.ok && !onLeave && e.target.value !== '') HALF.set(nameOf(), e.target.value);
          else HALF.delete(nameOf());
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
      {!error && refused && refused.is === formatted && refused.text !== '' && (
        <p role="status" className="mt-1 text-xs text-amber-800 dark:text-amber-300">
          {refused.why
            ? t.common.notTakenAs(refused.text, refused.why, refused.is)
            : t.common.notTaken(refused.text, refused.is)}
        </p>
      )}
      {instead && (
        <Button
          className="mt-1 px-2! py-1! text-xs!"
          // The field keeps the focus, so that nothing is put back before the click arrives.
          onMouseDown={(e) => e.preventDefault()}
          onBlur={(e) => restore(e.relatedTarget)}
          onClick={() => {
            const was = before.current;
            if (format(was) !== formatted) onCommit(was);
            setDraft(format(was));
            instead.run(was);
          }}
        >
          {instead.label}
        </Button>
      )}
    </div>
  );
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { looksSecret, PLACEHOLDERS, type Placeholder } from '../../engine/snippets.ts';
import { useT } from '../../i18n/index.ts';
import {
  SNIPPET_NOTE_MAX,
  SNIPPET_TEXT_MAX,
  SNIPPET_TITLE_MAX,
  tagsFrom,
  type SnippetDraft,
} from '../../lib/snippetTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

/** Writes a snippet, or changes one; what the plan knows is put in with a click. */
export function SnippetForm({
  draft,
  whose,
  values,
  onSave,
  onClose,
}: {
  draft: SnippetDraft;
  /** For whom they may write one. */
  whose: readonly { id: string; name: string }[];
  /** Of the plan as it is now; '' = it has none. */
  values: Record<Placeholder, string>;
  /** What went wrong; null = it is saved. */
  onSave: (draft: SnippetDraft) => Promise<string | null>;
  onClose: () => void;
}) {
  const all = useT().snippets;
  const t = all.form;
  const [given, setGiven] = useState(draft);
  const [tags, setTags] = useState(draft.tags.join(', '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const set = (change: Partial<SnippetDraft>) => setGiven((g) => ({ ...g, ...change }));
  const ready = given.title.trim() !== '' && given.text.trim() !== '';
  const changed = JSON.stringify([given, tags]) !== JSON.stringify([draft, draft.tags.join(', ')]);
  /** Puts it where the cursor is; `mark` = so many characters of it are to be written over. */
  const insert = (spot: string, mark = 0) => {
    const el = area.current;
    if (!el) return;
    const [from, to] = [el.selectionStart, el.selectionEnd];
    const end = from + spot.length - (mark ? 1 : 0);
    // Drawn at once, so that the cursor is set in the new text.
    flushSync(() => set({ text: `${given.text.slice(0, from)}${spot}${given.text.slice(to)}` }));
    el.focus();
    el.setSelectionRange(end - mark, end);
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        void onSave({ ...given, title: given.title.trim(), tags: tagsFrom(tags) })
          .then(setError)
          .finally(() => setBusy(false));
      }}
    >
      {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.title}>
          {(id) => (
            <input
              id={id}
              value={given.title}
              maxLength={SNIPPET_TITLE_MAX}
              onChange={(e) => set({ title: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        {whose.length > 1 && (
          <Field label={t.whose}>
            {(id) => (
              <select
                id={id}
                value={given.customer}
                onChange={(e) => set({ customer: e.target.value })}
                className={inputClass}
              >
                {whose.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>
      <Field label={t.text}>
        {(id) => (
          <textarea
            id={id}
            ref={area}
            rows={Math.min(20, Math.max(5, given.text.split('\n').length + 1))}
            maxLength={SNIPPET_TEXT_MAX}
            spellCheck={false}
            autoCapitalize="off"
            translate="no"
            value={given.text}
            onChange={(e) => set({ text: e.target.value })}
            className={`${inputClass} font-mono text-[13px]`}
          />
        )}
      </Field>
      {looksSecret(given.text) && <Banner tone="warning" title={t.secret} />}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t.insert}</h3>
        <ul className="flex flex-wrap gap-1.5">
          {PLACEHOLDERS.map((p) => (
            <li key={p}>
              <button
                type="button"
                translate="no"
                title={`${all.placeholders[p]}: ${values[p] || t.empty}`}
                aria-label={`{${p}}, ${all.placeholders[p]}`}
                onClick={() => insert(`{${p}}`)}
                className={`cursor-pointer rounded-sm border px-2 py-0.5 font-mono text-[13px] hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800 ${values[p] ? 'border-slate-300 dark:border-slate-600' : 'border-dashed border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-400'}`}
              >
                {`{${p}}`}
              </button>
            </li>
          ))}
          <li>
            <Button
              className="px-2! py-0.5! text-[13px]!"
              onClick={() => insert(`{?${t.askName}}`, t.askName.length)}
            >
              {t.ask}
            </Button>
          </li>
        </ul>
        <p className="max-w-prose text-[13px] text-slate-600 dark:text-slate-400">{t.insertText}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.note} hint={t.noteHint}>
          {(id, hint) => (
            <textarea
              id={id}
              aria-describedby={hint}
              rows={2}
              maxLength={SNIPPET_NOTE_MAX}
              value={given.note}
              onChange={(e) => set({ note: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t.tags} hint={t.tagsHint}>
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy} disabled={!ready || busy}>
          {t.save}
        </Button>
        <Button
          variant="ghost"
          onClick={() => (!changed || window.confirm(t.discard)) && onClose()}
        >
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

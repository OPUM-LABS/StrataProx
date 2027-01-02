// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  filledText,
  fillSnippet,
  needsServer,
  spotOf,
  wantedOf,
  type FilledPart,
  type Placeholder,
} from '../../engine/snippets.ts';
import { useT } from '../../i18n/index.ts';
import { copyText } from '../../lib/clipboard.ts';
import type { ListedSnippet } from '../../lib/snippetTypes.ts';
import { useShown } from '../backup/useShown.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/** One snippet, with everything put in that the plan knows; the rest is asked for right here. */
export function SnippetCard({
  snippet: s,
  servers,
  about,
  onTag,
  onEdit,
  onRemove,
}: {
  snippet: ListedSnippet;
  /** What the plan says for each server it is filled in for: one, or all of them. */
  servers: readonly Record<Placeholder, string>[];
  /** For whom it is, where that is not clear. */
  about: string;
  onTag: (tag: string) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const t = useT().snippets;
  const shown = useShown();
  const [given, setGiven] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const each = needsServer(s.text) ? servers : servers.slice(0, 1);
  const wanted = new Map(
    each.flatMap((v) => wantedOf(s.text, v)).map((w) => [spotOf(w), w] as const),
  );
  const filled = each.flatMap((v, i): FilledPart[] => [
    ...(i > 0 ? [{ text: '\n' }] : []),
    ...fillSnippet(s.text, v, given),
  ]);
  const open = filled.some((p) => p.open);
  const copy = async () => {
    if (!(await copyText(filledText(filled)))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <li
      data-snippet={s.id}
      className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col gap-3 rounded-sm border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold wrap-anywhere">{s.title}</h2>
          <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${muted}`}>
            <span>{[about, t.by(s.by ?? '', shown.day(s.at))].filter(Boolean).join(' · ')}</span>
            {s.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onTag(tag)}
                className="cursor-pointer rounded-sm border border-slate-300 px-1.5 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-600 dark:hover:bg-slate-800"
              >
                {tag}
              </button>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            icon={
              copied ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )
            }
            disabled={open}
            title={open ? t.copyFirst : undefined}
            onClick={() => void copy()}
          >
            {copied ? t.copied : t.copy}
            <span className="sr-only">: {s.title}</span>
          </Button>
          {s.right === 'edit' && (
            <>
              <Button
                className="py-2!"
                icon={<Pencil className="h-4 w-4" aria-hidden />}
                aria-label={`${t.edit}: ${s.title}`}
                title={t.edit}
                onClick={onEdit}
              />
              <Button
                className="border border-slate-300 py-2! dark:border-slate-700"
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                aria-label={`${t.remove}: ${s.title}`}
                title={t.remove}
                onClick={onRemove}
              />
            </>
          )}
        </div>
      </div>
      {s.note && <p className="text-sm whitespace-pre-line wrap-anywhere">{s.note}</p>}
      {wanted.size > 0 && (
        <div className="flex flex-wrap gap-3">
          {[...wanted].map(([spot, w]) => (
            <Field
              key={spot}
              label={w.kind === 'ask' ? w.name : t.notInPlan(t.placeholders[w.name])}
              className="w-64 max-w-full"
            >
              {(id) => (
                <input
                  id={id}
                  value={given[spot] ?? ''}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setGiven({ ...given, [spot]: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              )}
            </Field>
          ))}
        </div>
      )}
      <pre
        translate="no"
        // Long lines scroll sideways, so the keyboard has to reach it.
        tabIndex={0}
        aria-label={s.title}
        className="max-h-80 overflow-auto rounded-sm border border-slate-200 bg-slate-50 p-3 font-mono text-[13px] leading-relaxed focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-800 dark:bg-slate-950"
      >
        <code>
          {filled.map((p, i) =>
            p.filled ? (
              <span key={i} className="font-semibold text-accent-700 dark:text-accent-400">
                {p.text}
              </span>
            ) : p.open ? (
              <mark
                key={i}
                className="rounded-sm bg-amber-200 px-0.5 text-slate-900 dark:bg-amber-500/30 dark:text-amber-100"
              >
                {p.text}
              </mark>
            ) : (
              p.text
            ),
          )}
        </code>
      </pre>
    </li>
  );
}

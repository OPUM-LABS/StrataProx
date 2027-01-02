// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Paperclip, Upload } from 'lucide-react';
import { useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import { placeOf } from '../../lib/filePlace.ts';
import type { FilePlace } from '../../lib/fileTypes.ts';
import { toHash } from '../../lib/hashNav.ts';
import { Button } from '../ui/Button.tsx';
import { FileLink } from './FileLink.tsx';
import type { ProjectFiles } from './useProjectFiles.ts';

/** What is kept for one thing of the project, in few lines: to open them, and to add one. */
export function FilesAt({ place, of }: { place: FilePlace; of: ProjectFiles }) {
  const t = useT().files;
  const input = useRef<HTMLInputElement>(null);
  const { list, places, project, customer, mayAdd, sending, error, send } = of;
  const mine = (list?.files ?? []).flatMap((f) => {
    if (f.project !== project || f.removed || !f.of) return [];
    const at = placeOf(f.of, places);
    return at?.place.key === place.key ? [{ f, was: at.was }] : [];
  });
  if (!list || (mine.length === 0 && !mayAdd)) return null;
  return (
    <div className="flex flex-col gap-2">
      {mine.length > 0 && (
        <ul aria-label={t.title} className="flex flex-col gap-1">
          {mine.map(({ f, was }) => (
            <li key={f.id} className="flex items-start gap-1.5 text-sm">
              <Paperclip
                className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400"
                aria-hidden
              />
              <span className="min-w-0">
                <FileLink file={f} />
                {was && (
                  <span className="block text-[13px] text-slate-600 dark:text-slate-400">
                    {t.was(was)}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {mayAdd && (
          <Button
            className="px-2! py-1!"
            icon={<Upload className="h-4 w-4" aria-hidden />}
            busy={sending !== null}
            disabled={sending !== null}
            onClick={() => input.current?.click()}
          >
            {t.add}
          </Button>
        )}
        {mine.length > 0 && (
          <a
            href={toHash({ view: 'files' })}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.all}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}
      </div>
      <input
        ref={input}
        type="file"
        multiple
        aria-label={t.add}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) void send(files, { customer, project, of: place });
        }}
      />
      {error && (
        <p role="alert" className="text-sm whitespace-pre-line text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

/** The same with a title, where there is something to show or to add. */
export function FilesAtTitled({ place, of }: { place: FilePlace; of: ProjectFiles }) {
  const t = useT().files;
  if (!of.list) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{t.title}</span>
      <FilesAt place={place} of={of} />
    </div>
  );
}

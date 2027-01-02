// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { beginFolder } from '../../lib/fileApi.ts';
import { placeOf } from '../../lib/filePlace.ts';
import { FILE_KINDS, type FileKind, type ListedFile } from '../../lib/fileTypes.ts'; // prettier-ignore
import { isAdmin } from '../../lib/service.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FileRow } from './FileRow.tsx';
import { useFiles } from './useFiles.ts';
import { usePlaces } from './usePlaces.ts';

/** From so many on they can be searched. */
const MANY = 6;

/**
 * What is kept for a customer: all of it, or only what belongs to one project. New ones go to that
 * project, or to the customer.
 */
export function FilesPanel({
  customer,
  customerName,
  project,
  projects,
  mayAdd,
}: {
  customer: string;
  customerName: string;
  project?: string;
  /** Of the customer, as far as they are seen. */
  projects: readonly { id: string; name: string }[];
  mayAdd: boolean;
}) {
  const t = useT().files;
  const { list, error, dismiss, act, sending, send } = useFiles(customer);
  const placesOf = usePlaces();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [added, setAdded] = useState(0);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<FileKind | ''>('');
  const add = (files: readonly File[]) => {
    if (files.length === 0 || sending !== null) return;
    setAdded(0);
    void send(files, { customer, ...(project && { project }) }).then(setAdded);
  };
  const foundAt = (f: ListedFile) =>
    f.of && f.project ? placeOf(f.of, placesOf(f.project)) : undefined;
  const mine = (list?.files ?? []).filter((f) => !project || f.project === project);
  const here = mine.filter((f) => !f.removed);
  const removed = mine.filter((f) => f.removed);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const nameOf = (id?: string) => projects.find((p) => p.id === id)?.name ?? '';
  const shown = here.filter((f) => {
    const text =
      `${f.name} ${f.note ?? ''} ${t.kinds[f.kind]} ${nameOf(f.project)} ${foundAt(f)?.place.label ?? f.of?.name ?? ''}`.toLowerCase();
    return (!kind || f.kind === kind) && words.every((w) => text.includes(w));
  });
  const missing = list?.state === 'missing';
  const row = {
    ...{ act, projects, customerName, placesOf },
    // On the page of the project it goes without saying.
    projectOf: project ? undefined : nameOf,
  };
  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Banner tone="error" title={error.split('\n')[0]!} onDismiss={dismiss}>
          {error
            .split('\n')
            .slice(1)
            .map((l) => (
              <p key={l}>{l}</p>
            ))}
        </Banner>
      )}
      {missing && (
        <Banner tone="warning" title={t.missing.title}>
          <p>{t.missing.text}</p>
          {isAdmin && (
            <Button
              className="mt-2"
              onClick={() => window.confirm(t.missing.beginConfirm) && void act(beginFolder)}
            >
              {t.missing.begin}
            </Button>
          )}
        </Banner>
      )}
      {list?.state === 'denied' && (
        <Banner tone="warning" title={t.denied.title}>
          {t.denied.text}
        </Banner>
      )}
      {mayAdd && list?.state === 'ok' && (
        <div
          // A project file dropped anywhere else is opened; here it is kept like every other file.
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(true);
          }}
          onDragLeave={(e) =>
            !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)
          }
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(false);
            add([...e.dataTransfer.files]);
          }}
          className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-dashed px-4 py-4 ${over ? 'border-accent-500 bg-accent-500/10' : 'border-slate-400 dark:border-slate-600'}`}
        >
          <Button
            variant={here.length === 0 ? 'primary' : 'secondary'}
            icon={<Upload className="h-4 w-4" aria-hidden />}
            busy={sending !== null}
            disabled={sending !== null}
            onClick={() => input.current?.click()}
          >
            {t.add}
          </Button>
          <span className="text-sm">{t.drop}</span>
          <span className="text-[13px] text-slate-600 dark:text-slate-400">{t.limit}</span>
          <input
            ref={input}
            type="file"
            multiple
            aria-label={t.add}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              // The same file once more is a choice, too.
              e.target.value = '';
              add(files);
            }}
          />
        </div>
      )}
      <p role="status" className="text-sm empty:hidden">
        {sending !== null && t.adding(sending)}
      </p>
      {added > 0 && sending === null && (
        <Banner tone="success" title={t.added(added)} onDismiss={() => setAdded(0)}>
          {t.addedText}
        </Banner>
      )}
      {here.length >= MANY && (
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            aria-label={t.find}
            placeholder={t.find}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${inputClass} max-w-72`}
          />
          <select
            aria-label={t.kind}
            value={kind}
            onChange={(e) => setKind(e.target.value as FileKind | '')}
            className={`${inputClass} w-auto!`}
          >
            <option value="">{t.allKinds}</option>
            {FILE_KINDS.filter((k) => here.some((f) => f.kind === k)).map((k) => (
              <option key={k} value={k}>
                {t.kinds[k]}
              </option>
            ))}
          </select>
        </div>
      )}
      {list && !missing && shown.length === 0 && (
        <p className="text-sm">{here.length === 0 ? t.none : t.noneFor}</p>
      )}
      {shown.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {shown.map((f) => (
            <FileRow key={f.id} file={f} {...row} />
          ))}
        </ul>
      )}
      {removed.length > 0 && (
        <Fold title={t.removed(removed.length)} text={t.removedText}>
          <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {removed.map((f) => (
              <FileRow key={f.id} file={f} {...row} />
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}

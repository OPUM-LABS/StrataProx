// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  Archive,
  Download,
  File as FileIcon,
  FileText,
  Image,
  Pencil,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { createElement, useState } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import { bringBackFile, changeFile, fileAddress, purgeFile, removeFile } from '../../lib/fileApi.ts'; // prettier-ignore
import { endState, endText, hasEnd } from '../../lib/fileEnds.ts';
import { PLACE_GROUPS, placeOf, type PlaceChoice } from '../../lib/filePlace.ts';
import { localDay } from '../../lib/routines.ts';
import {
  FILE_KINDS,
  FILE_NAME_MAX,
  FILE_NOTE_MAX,
  FILE_WARN,
  FILE_WARNS,
  type FileChange,
  type FileKind,
  type FileWarn,
  type ListedFile,
} from '../../lib/fileTypes.ts';
import { isAdmin } from '../../lib/service.ts';
import { useShown } from '../backup/useShown.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import type { Files } from './useFiles.ts';
import { Unfold } from '../ui/Unfold.tsx';

/** Larger pictures are not loaded only for their small one. */
const SMALL = 8_000_000;
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

function iconOf(f: ListedFile): LucideIcon {
  if (f.type && f.type !== 'pdf') return Image;
  if (/\.(zip|7z|gz|tar|rar)$/i.test(f.name)) return Archive;
  return f.type === 'pdf' || /\.(docx?|odt|txt|md|xlsx?|ods|csv)$/i.test(f.name)
    ? FileText
    : FileIcon;
}

/** One file: what it is, and what can be done with it. */
export function FileRow({
  file: f,
  act,
  projects,
  projectOf,
  customerName,
  placesOf,
}: {
  file: ListedFile;
  act: Files['act'];
  projects: readonly { id: string; name: string }[];
  /** The project it belongs to, where that is not clear from the page. */
  projectOf?: ((id?: string) => string) | undefined;
  customerName: string;
  /** What a file of a project can belong to. */
  placesOf: (project: string) => PlaceChoice[];
}) {
  const t = useT().files;
  const locale = useLocale();
  const shown = useShown();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const mayEdit = f.right === 'edit';
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    return act(work).finally(() => setBusy(false));
  };
  const at = f.of && f.project ? placeOf(f.of, placesOf(f.project)) : null;
  const today = localDay();
  const urgent = hasEnd(f) && endState(f, today) !== 'later';
  const about = [
    f.record ? t.record : t.kinds[f.kind],
    projectOf?.(f.project),
    f.of && (at ? at.place.label : t.notThere(f.of.name || f.of.key)),
    at?.was && t.was(at.was),
    // A few bytes are something, too.
    shown.size(Math.max(f.size, 100)),
    f.removed
      ? t.removedOn(shown.day(f.removed.at), f.removed.by ?? '')
      : [shown.day(f.at), f.by && t.by(f.by)].filter(Boolean).join(' '),
  ].filter(Boolean);
  return (
    <li data-file={f.id} className="flex flex-col gap-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
          {f.type && f.type !== 'pdf' && f.size < SMALL ? (
            <img
              src={fileAddress(f, true)}
              alt=""
              loading="lazy"
              className="h-10 w-10 shrink-0 rounded-sm border border-slate-300 object-cover dark:border-slate-700"
            />
          ) : (
            createElement(iconOf(f), {
              className: 'mx-2 h-6 w-6 shrink-0 text-slate-600 dark:text-slate-400',
              'aria-hidden': true,
            })
          )}
          <div className="min-w-0">
            {f.type && !f.removed ? (
              <a
                href={fileAddress(f, true)}
                target="_blank"
                rel="noreferrer"
                aria-label={t.open(f.name)}
                className="text-sm font-medium wrap-anywhere text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
              >
                {f.name}
              </a>
            ) : (
              <p className="text-sm font-medium wrap-anywhere">{f.name}</p>
            )}
            <p className={muted}>
              {about.join(' · ')}
              {f.until && (
                <span className={urgent ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>
                  {` · ${endText(f, today, locale, shown.day(`${f.until}T12:00:00`))}`}
                </span>
              )}
            </p>
            {f.note && <p className="text-[13px] whitespace-pre-line wrap-anywhere">{f.note}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {f.removed ? (
            <>
              <Button
                icon={<RotateCcw className="h-4 w-4" aria-hidden />}
                disabled={busy}
                onClick={() => void run(() => bringBackFile(f.id))}
              >
                {t.back}
                <span className="sr-only">: {f.name}</span>
              </Button>
              {isAdmin && (
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() =>
                    window.confirm(t.purgeConfirm(f.name)) && void run(() => purgeFile(f.id))
                  }
                >
                  {t.purge}
                  <span className="sr-only">: {f.name}</span>
                </Button>
              )}
            </>
          ) : (
            <>
              <a
                href={fileAddress(f)}
                download={f.name}
                aria-label={`${t.download}: ${f.name}`}
                title={t.download}
                className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Download className="h-4 w-4" aria-hidden />
              </a>
              {mayEdit && (
                <>
                  <Button
                    className="py-2!"
                    icon={<Pencil className="h-4 w-4" aria-hidden />}
                    aria-label={`${t.edit}: ${f.name}`}
                    aria-expanded={editing}
                    title={t.edit}
                    disabled={busy}
                    onClick={() => setEditing(!editing)}
                  />
                  <Button
                    className="border border-slate-300 py-2! dark:border-slate-700"
                    variant="danger"
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    aria-label={`${t.remove}: ${f.name}`}
                    title={t.remove}
                    disabled={busy}
                    onClick={() => void run(() => removeFile(f.id))}
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>
      <Unfold open={editing}>
        <Edit
          file={f}
          projects={projects}
          customerName={customerName}
          placesOf={placesOf}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(change) =>
            void run(() => changeFile({ id: f.id, ...change })).then(
              (ok) => ok && setEditing(false),
            )
          }
        />
      </Unfold>
    </li>
  );
}

function Edit({
  file: f,
  projects,
  customerName,
  placesOf,
  busy,
  onSave,
  onCancel,
}: {
  file: ListedFile;
  projects: readonly { id: string; name: string }[];
  customerName: string;
  placesOf: (project: string) => PlaceChoice[];
  busy: boolean;
  onSave: (change: Omit<FileChange, 'id'>) => void;
  onCancel: () => void;
}) {
  const t = useT().files;
  const [name, setName] = useState(f.name);
  const [kind, setKind] = useState(f.kind);
  const [note, setNote] = useState(f.note ?? '');
  /** What this form began with; the list may show a newer state by now. */
  const [was] = useState({ name: f.name, note: f.note ?? '' });
  const [project, setProject] = useState(f.project ?? '');
  /** What it belongs to in the project; as it is, also when that is gone. */
  const now = f.of && f.project ? (placeOf(f.of, placesOf(f.project))?.place.key ?? 'gone') : '';
  const [place, setPlace] = useState(now);
  const [until, setUntil] = useState(f.until ?? '');
  const [warn, setWarn] = useState<FileWarn>(f.warn ?? FILE_WARN);
  const places = project ? placesOf(project) : [];
  const save = () => {
    const to = places.find((p) => p.key === place);
    onSave({
      was,
      ...{ name: name.trim(), kind, note, project, until, warn },
      // One that is not touched keeps what it says.
      ...((place !== now || project !== (f.project ?? '')) && {
        of: to ? { key: to.key, name: to.name } : null,
      }),
    });
  };
  return (
    <form
      className="grid gap-3 rounded-sm border border-slate-300 p-4 sm:grid-cols-2 dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save();
      }}
    >
      <Field label={t.name}>
        {(id) => (
          <input
            id={id}
            value={name}
            maxLength={FILE_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Field label={t.kind}>
        {(id) => (
          <select
            id={id}
            value={kind}
            onChange={(e) => setKind(e.target.value as FileKind)}
            className={inputClass}
          >
            {FILE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.kinds[k]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t.note} hint={t.noteHint}>
        {(id, hint) => (
          <textarea
            id={id}
            aria-describedby={hint}
            rows={2}
            maxLength={FILE_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Field label={t.belongs}>
        {(id) => (
          <select
            id={id}
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setPlace(e.target.value === (f.project ?? '') ? now : '');
            }}
            className={inputClass}
          >
            <option value="">{t.customerItself(customerName)}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {places.length > 0 && (
        <Field label={t.belongsIn}>
          {(id) => (
            <select
              id={id}
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              className={inputClass}
            >
              <option value="">{t.noProject}</option>
              {now === 'gone' && project === f.project && (
                <option value="gone">{t.notThere(f.of!.name || f.of!.key)}</option>
              )}
              {PLACE_GROUPS.filter((g) => places.some((p) => p.group === g)).map((g) => (
                <optgroup key={g} label={t.places.groups[g]}>
                  {places
                    .filter((p) => p.group === g)
                    .map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
      )}
      <Field label={t.until} hint={t.untilHint}>
        {(id, hint) => (
          <input
            id={id}
            type="date"
            aria-describedby={hint}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            className={`${inputClass} w-44!`}
          />
        )}
      </Field>
      {until && (
        <Field label={t.warn}>
          {(id) => (
            <select
              id={id}
              value={warn}
              onChange={(e) => setWarn(Number(e.target.value) as FileWarn)}
              className={inputClass}
            >
              {FILE_WARNS.map((w) => (
                <option key={w} value={w}>
                  {t.warns[w]}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" variant="primary" busy={busy} disabled={busy || !name.trim()}>
          {t.save}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

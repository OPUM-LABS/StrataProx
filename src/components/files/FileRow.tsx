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
import { useT } from '../../i18n/index.ts';
import { bringBackFile, changeFile, fileAddress, purgeFile, removeFile } from '../../lib/fileApi.ts'; // prettier-ignore
import {
  FILE_KINDS,
  FILE_NAME_MAX,
  FILE_NOTE_MAX,
  type FileKind,
  type ListedFile,
} from '../../lib/fileTypes.ts';
import { isAdmin } from '../../lib/service.ts';
import { useShown } from '../backup/useShown.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import type { Files } from './useFiles.ts';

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
}: {
  file: ListedFile;
  act: Files['act'];
  projects: readonly { id: string; name: string }[];
  /** The project it belongs to, where that is not clear from the page. */
  projectOf?: ((id?: string) => string) | undefined;
  customerName: string;
}) {
  const t = useT().files;
  const shown = useShown();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const mayEdit = f.right === 'edit';
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    return act(work).finally(() => setBusy(false));
  };
  const about = [
    f.record ? t.record : t.kinds[f.kind],
    projectOf?.(f.project),
    // A few bytes are something, too.
    shown.size(Math.max(f.size, 100)),
    f.removed
      ? t.removedOn(shown.day(f.removed.at), f.removed.by ?? '')
      : [shown.day(f.at), f.by && t.by(f.by)].filter(Boolean).join(' '),
  ].filter(Boolean);
  return (
    <li className="flex flex-col gap-3 py-2.5">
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
            <p className={muted}>{about.join(' · ')}</p>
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
      {editing && (
        <Edit
          file={f}
          projects={projects}
          customerName={customerName}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(change) =>
            void run(() => changeFile({ id: f.id, ...change })).then(
              (ok) => ok && setEditing(false),
            )
          }
        />
      )}
    </li>
  );
}

function Edit({
  file: f,
  projects,
  customerName,
  busy,
  onSave,
  onCancel,
}: {
  file: ListedFile;
  projects: readonly { id: string; name: string }[];
  customerName: string;
  busy: boolean;
  onSave: (change: { name: string; kind: FileKind; note: string; project: string }) => void;
  onCancel: () => void;
}) {
  const t = useT().files;
  const [name, setName] = useState(f.name);
  const [kind, setKind] = useState(f.kind);
  const [note, setNote] = useState(f.note ?? '');
  const [project, setProject] = useState(f.project ?? '');
  return (
    <form
      className="grid gap-3 rounded-sm border border-slate-300 p-4 sm:grid-cols-2 dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), kind, note, project });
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
            onChange={(e) => setProject(e.target.value)}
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

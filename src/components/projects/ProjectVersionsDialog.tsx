// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { whatChanged } from '../../engine/whatChanged.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { ProjectInfo } from '../../lib/serviceTypes.ts';
import { parseProjectFile } from '../../model/projectFile.ts';
import { customerName } from '../../lib/rightsText.ts';
import { mayCopy, rightOf, useAccess } from '../../store/access.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { Refused } from '../../store/projectSync.ts';
import {
  nameVersion,
  projectRevision,
  projectRevisions,
  serviceProjectApi,
  serviceProjects,
} from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

/** Settings named in one line. */
const TOLD = 12;

interface Props {
  /** The project whose versions are shown, and its name. */
  id: string;
  name: string;
  onClose: () => void;
}

/**
 * Older versions of a project, as the self-hosted service keeps them (PLAN.md v2.0, decision
 * (a)). Restoring makes an older version the current one, as a
 * new version, so it can itself be undone; a version can also be opened as a project of its own.
 */
export function ProjectVersionsDialog({ id, name, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const messages = useT();
  const t = messages.projects.versions;
  const w = messages.projects.whatChanged;
  const access = useAccess();
  const edits = rightOf(id, access) === 'edit';
  const copies = mayCopy(id, access);
  const customer = access.customers.find((c) => c.id === access.projects[id]?.customer);
  const [told, setTold] = useState<{ revision: number; text: string } | null>(null);
  // With seconds: versions often come within a minute.
  const date = new Intl.DateTimeFormat(useDateLocale(), {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const [revisions, setRevisions] = useState<ProjectInfo[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        await serviceProjects()?.pass();
        const r = await projectRevisions(id);
        if (!gone) setRevisions(r);
      } catch {
        if (!gone) setMessage({ tone: 'error', text: t.unreachable });
      }
    })();
    return () => {
      gone = true;
    };
  }, [id, loaded, t.unreachable]);

  const run = (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setMessage(null);
    fn()
      .then(
        (text) => {
          setMessage({ tone: 'success', text });
          setLoaded((n) => n + 1);
        },
        (e) =>
          setMessage({ tone: 'error', text: e instanceof Refused ? t.viewOnly : t.unreachable }),
      )
      .finally(() => setBusy(null));
  };

  /** What the next version, or the one of now, made of this one, and who it was. */
  const tell = async (r: ProjectInfo, next: ProjectInfo | undefined) => {
    if (told?.revision === r.revision) return setTold(null);
    setBusy(`w${r.revision}`);
    try {
      const [a, b] = await Promise.all([
        projectRevision(id, r.revision),
        next ? projectRevision(id, next.revision) : serviceProjectApi.get(id),
      ]);
      const [from, to] = [parseProjectFile(a.text), parseProjectFile(b.text)];
      if (!from.ok || !to.ok) throw new Error('unreadable');
      const all = whatChanged(from.project, to.project, messages);
      const what =
        all
          .slice(0, TOLD)
          .map((c) => (c.to ? `${c.label} (${c.to})` : c.label))
          .join(' · ') + (all.length > TOLD ? ` ${w.more(all.length - TOLD)}` : '');
      setTold({ revision: r.revision, text: w.then(b.by ?? '', what || w.nothing) });
    } catch {
      setMessage({ tone: 'error', text: t.unreachable });
    } finally {
      setBusy(null);
    }
  };

  const restore = (r: ProjectInfo) =>
    run(`r${r.revision}`, async () => {
      const done = await serviceProjects()!.restore(id, r.revision);
      return done ? t.restored(date.format(new Date(r.savedAt))) : t.changedMeanwhile;
    });

  const copy = (r: ProjectInfo) =>
    run(`c${r.revision}`, async () => {
      const read = parseProjectFile((await projectRevision(id, r.revision)).text);
      if (!read.ok) throw new Error(read.errors.join('; '));
      const at = date.format(new Date(r.savedAt));
      read.project.config.meta.name = t.copyName(r.name, at);
      const added = projectLibrary().keep(read.project, id);
      if (!added.ok) throw new Error(added.error);
      const whose = access.customers.length > 1 && customer ? customerName(customer, messages) : '';
      return t.copied(t.copyName(r.name, at), whose);
    });

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="versions-title"
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
        <h2 id="versions-title" className="flex-1 text-sm font-semibold">
          {t.title(name)}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="rounded p-1 text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto p-5 text-sm">
        {message && (
          // The button may be far down in the list.
          <div key={message.text} ref={(at) => at?.scrollIntoView({ block: 'end' })}>
            <Banner tone={message.tone} title={message.text} />
          </div>
        )}
        <section className="flex flex-col gap-2">
          <p className="text-slate-600 dark:text-slate-400">{t.intro}</p>
          {edits && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const name = label.trim();
                if (!name) return;
                run('save', async () => {
                  // What was changed a moment ago belongs to it.
                  await serviceProjects()?.pass();
                  await nameVersion(id, name);
                  setLabel('');
                  return t.savedAs(name);
                });
              }}
            >
              <Field label={t.saveName} className="min-w-52 flex-1">
                {(field) => (
                  <input
                    id={field}
                    maxLength={80}
                    placeholder={t.savePlaceholder}
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
              <Button
                type="submit"
                busy={busy === 'save'}
                disabled={busy !== null || label.trim() === ''}
              >
                {t.save}
              </Button>
            </form>
          )}
          {revisions === null ? (
            <p className="text-slate-600 dark:text-slate-400">{t.loading}</p>
          ) : revisions.length === 0 ? (
            <p>{t.none}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
              {revisions.map((r, i) => (
                <li key={r.revision} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 basis-44">
                    {r.label && <span className="block font-semibold">{r.label}</span>}
                    <span className="block">{date.format(new Date(r.savedAt))}</span>
                    {r.name !== name && (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {t.named(r.name)}
                      </span>
                    )}
                    {r.change && (
                      <span className="block text-xs wrap-anywhere">{t.withChange(r.change)}</span>
                    )}
                    {r.marked && (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {t.marked}
                      </span>
                    )}
                    {r.by && <span className="text-xs"> · {t.by(r.by)}</span>}
                    {r.byRead && (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {t.byRead}
                      </span>
                    )}
                  </span>
                  <a
                    href={toHash({ view: 'compare', a: { id, revision: r.revision }, b: { id } })}
                    onClick={onClose}
                    className="px-2 py-1.5 text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
                  >
                    {t.compare}
                  </a>
                  <Button
                    variant="ghost"
                    busy={busy === `w${r.revision}`}
                    aria-expanded={told?.revision === r.revision}
                    onClick={() => void tell(r, revisions[i - 1])}
                  >
                    {told?.revision === r.revision ? w.hide : w.after}
                  </Button>
                  {copies && (
                    <Button
                      busy={busy === `c${r.revision}`}
                      disabled={busy !== null}
                      onClick={() => copy(r)}
                    >
                      {t.openCopy}
                    </Button>
                  )}
                  {edits && (
                    <Button
                      busy={busy === `r${r.revision}`}
                      disabled={busy !== null}
                      onClick={() => {
                        if (
                          window.confirm(
                            t.restoreConfirm(date.format(new Date(r.savedAt)), r.label ?? ''),
                          )
                        )
                          restore(r);
                      }}
                    >
                      {t.restore}
                    </Button>
                  )}
                  {told?.revision === r.revision && (
                    <p className="basis-full rounded-sm bg-slate-500/10 px-3 py-2">{told.text}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  );
}

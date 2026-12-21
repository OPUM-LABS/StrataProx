import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import type { DeletedProject, ProjectInfo } from '../../lib/serviceTypes.ts';
import { parseProjectFile } from '../../model/projectFile.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import {
  deletedProjects,
  projectRevision,
  projectRevisions,
  serviceProjects,
  useProjectSync,
} from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Older versions of the open project and deleted projects, as the self-hosted service keeps
 * them (PLAN.md v2.0, decision (a)). Restoring makes an older version the current one, as a
 * new version, so it can itself be undone; a version can also be opened as a project of its own.
 */
export function ProjectVersionsDialog({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT().projects.versions;
  // With seconds: versions often come within a minute.
  const date = new Intl.DateTimeFormat(useDateLocale(), {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const { activeId } = useLibraryIndex();
  const { local } = useProjectSync();
  const name = useProject((s) => s.config.meta.name);
  const [loadedRevisions, setRevisions] = useState<{ id: string; list: ProjectInfo[] } | null>(
    null,
  );
  const revisions = loadedRevisions?.id === activeId ? loadedRevisions.list : null;
  const [deleted, setDeleted] = useState<DeletedProject[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const onlyHere = local.includes(activeId);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (!open) return;
    let gone = false;
    void (async () => {
      try {
        await serviceProjects()?.pass();
        const [r, d] = await Promise.all([
          onlyHere ? Promise.resolve([]) : projectRevisions(activeId),
          deletedProjects(),
        ]);
        if (gone) return;
        setRevisions({ id: activeId, list: r });
        setDeleted(d);
      } catch {
        if (!gone) setMessage({ tone: 'error', text: t.unreachable });
      }
    })();
    return () => {
      gone = true;
    };
  }, [open, activeId, onlyHere, loaded, t.unreachable]);

  const run = (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setMessage(null);
    fn()
      .then(
        (text) => {
          setMessage({ tone: 'success', text });
          setLoaded((n) => n + 1);
        },
        () => setMessage({ tone: 'error', text: t.unreachable }),
      )
      .finally(() => setBusy(null));
  };

  const restore = (r: ProjectInfo) =>
    run(`r${r.revision}`, async () => {
      const done = await serviceProjects()!.restore(activeId, r.revision);
      return done ? t.restored(date.format(new Date(r.savedAt))) : t.changedMeanwhile;
    });

  const copy = (r: ProjectInfo) =>
    run(`c${r.revision}`, async () => {
      const read = parseProjectFile((await projectRevision(activeId, r.revision)).text);
      if (!read.ok) throw new Error(read.errors.join('; '));
      const at = date.format(new Date(r.savedAt));
      read.project.config.meta.name = t.copyName(r.name, at);
      const added = projectLibrary().add(read.project);
      if (!added.ok) throw new Error(added.error);
      return t.copied(t.copyName(r.name, at));
    });

  const undelete = (d: DeletedProject) =>
    run(d.key, async () => {
      const id = await serviceProjects()!.undelete(d.key);
      projectLibrary().switchTo(id);
      return t.broughtBack(d.name);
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
        {message && <Banner tone={message.tone} title={message.text} />}
        <section className="flex flex-col gap-2">
          <p className="text-slate-600 dark:text-slate-400">{t.intro}</p>
          {onlyHere ? (
            <p>{t.onlyHere}</p>
          ) : revisions === null ? (
            <p className="text-slate-600 dark:text-slate-400">{t.loading}</p>
          ) : revisions.length === 0 ? (
            <p>{t.none}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
              {revisions.map((r) => (
                <li key={r.revision} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block">{date.format(new Date(r.savedAt))}</span>
                    {r.name !== name && (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {t.named(r.name)}
                      </span>
                    )}
                    {r.byRead && (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        {t.byRead}
                      </span>
                    )}
                  </span>
                  <Button
                    busy={busy === `c${r.revision}`}
                    disabled={busy !== null}
                    onClick={() => copy(r)}
                  >
                    {t.openCopy}
                  </Button>
                  <Button
                    busy={busy === `r${r.revision}`}
                    disabled={busy !== null}
                    onClick={() => {
                      if (window.confirm(t.restoreConfirm(date.format(new Date(r.savedAt)))))
                        restore(r);
                    }}
                  >
                    {t.restore}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <h3 className="font-semibold">{t.deletedTitle}</h3>
          {deleted === null ? (
            <p className="text-slate-600 dark:text-slate-400">{t.loading}</p>
          ) : deleted.length === 0 ? (
            <p>{t.noneDeleted}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
              {deleted.map((d) => (
                <li key={d.key} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.name}</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {t.deletedAt(date.format(new Date(d.deletedAt)))}
                    </span>
                  </span>
                  <Button
                    busy={busy === d.key}
                    disabled={busy !== null}
                    onClick={() => undelete(d)}
                  >
                    {t.bringBack}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </dialog>
  );
}

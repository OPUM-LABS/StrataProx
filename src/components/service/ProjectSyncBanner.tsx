// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useRefused } from '../../store/lookOnly.ts';
import { SyncNotices } from './SyncNotices.tsx';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * How keeping the projects with the service goes (PLAN.md v2.0, decision (a)): unreachable,
 * changed in another browser meanwhile, and projects this browser had before it knew the
 * service: a line that leads to the Projects page.
 */
export function ProjectSyncBanner({
  quiet = false,
}: {
  /** The Projects page says itself which projects are only in this browser. */
  quiet?: boolean;
}) {
  const t = useT().projects.sync;
  const look = useT().service.access.users;
  const canEdit = useMayEdit();
  const refusedNow = useRefused();
  const { status, problem, local, notices, unreadable, refused } = useProjectSync();
  const { activeId } = useLibraryIndex();
  const sync = serviceProjects();
  if (!sync) return null;
  const here = local.filter((id) =>
    projectLibrary()
      .getIndex()
      .projects.some((p) => p.id === id),
  );
  return (
    <>
      {!canEdit && !quiet && (
        <p className="rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-2 text-sm print:hidden">
          {look.viewer}
        </p>
      )}
      {refusedNow && (
        <p
          role="alert"
          className="fixed bottom-6 left-1/2 z-40 max-w-[90vw] -translate-x-1/2 rounded-md border border-amber-500 bg-amber-100 px-4 py-2 text-sm font-medium text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        >
          {look.refused}
        </p>
      )}
      {status === 'offline' && <Banner tone="warning" title={t.offline} />}
      {status === 'outdated' && (
        <Banner tone="warning" title={t.outdated}>
          <p>{t.outdatedText}</p>
          <Button className="mt-2" onClick={() => window.location.reload()}>
            {t.reload}
          </Button>
        </Banner>
      )}
      {status === 'failed' && (
        <Banner tone="error" title={t.failed}>
          <p>{t.failedText(problem)}</p>
        </Banner>
      )}
      {refused.length > 0 && (
        <Banner tone="error" title={t.refused(refused.join(', '))}>
          <p>{t.refusedText}</p>
        </Banner>
      )}
      {unreadable.length > 0 && (
        <Banner tone="warning" title={t.unreadable(unreadable.join(', '))}>
          <p>{t.unreadableText}</p>
        </Banner>
      )}
      <SyncNotices
        // What others changed is about the open project; the rest waits until it is opened.
        notices={notices.filter(
          (n) => (n.kind !== 'theirs' && n.kind !== 'merged') || (n.id === activeId && !quiet),
        )}
      />
      {here.length > 0 && !quiet && canEdit && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-slate-600 dark:text-slate-400">
          {t.localTitle(here.length)}
          <a
            href={toHash({ view: 'projects' })}
            className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {t.show}
          </a>
        </p>
      )}
    </>
  );
}

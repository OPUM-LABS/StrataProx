import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { canEdit } from '../../lib/service.ts';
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
  const look = useT().service.access.users.viewer;
  const { status, problem, local, notices, unreadable, refused } = useProjectSync();
  useLibraryIndex();
  const sync = serviceProjects();
  if (!sync) return null;
  const here = local.filter((id) =>
    projectLibrary()
      .getIndex()
      .projects.some((p) => p.id === id),
  );
  return (
    <>
      {!canEdit && (
        <p className="rounded-md border-l-4 border-accent-500 bg-accent-500/10 px-4 py-2 text-sm print:hidden">
          {look}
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
      {notices.length > 0 && (
        <Banner tone="info" title={t.noticeTitle} onDismiss={() => sync.dismissNotices()}>
          {notices.map((n, i) => (
            <p key={i}>{(t[n.kind] as (...a: string[]) => string)(n.name, n.variant)}</p>
          ))}
        </Banner>
      )}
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

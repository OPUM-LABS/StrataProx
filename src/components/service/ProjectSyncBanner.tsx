import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';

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
  const { status, local, notices } = useProjectSync();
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
      {status === 'offline' && <Banner tone="warning" title={t.offline} />}
      {notices.length > 0 && (
        <Banner tone="info" title={t.noticeTitle} onDismiss={() => sync.dismissNotices()}>
          {notices.map((n, i) => (
            <p key={i}>{t[n.kind](n.name, n.variant)}</p>
          ))}
        </Banner>
      )}
      {here.length > 0 && !quiet && (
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

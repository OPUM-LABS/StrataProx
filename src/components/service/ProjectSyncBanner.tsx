import { useT } from '../../i18n/index.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * How keeping the projects with the service goes (PLAN.md v2.0, decision (a)): unreachable,
 * changed in another browser meanwhile, and projects this browser had before it knew the
 * service, to move in or delete.
 */
export function ProjectSyncBanner() {
  const t = useT().projects.sync;
  const { status, local, notices } = useProjectSync();
  useLibraryIndex();
  const sync = serviceProjects();
  if (!sync) return null;
  const names = new Map(
    projectLibrary()
      .list()
      .map((p) => [p.id, p.name]),
  );
  const here = local.filter((id) => names.has(id));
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
      {here.length > 0 && (
        <Banner tone="info" title={t.localTitle(here.length)}>
          <p>{t.localText}</p>
          <ul className="mt-2 flex flex-col gap-1">
            {here.map((id) => (
              <li key={id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 truncate font-medium">{names.get(id)}</span>
                <Button onClick={() => sync.moveIn(id)}>{t.moveIn}</Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    if (window.confirm(t.discardConfirm(names.get(id)!))) sync.discard(id);
                  }}
                >
                  {t.discard}
                </Button>
              </li>
            ))}
          </ul>
        </Banner>
      )}
    </>
  );
}

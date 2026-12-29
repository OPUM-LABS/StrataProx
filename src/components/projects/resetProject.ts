import { currentLocale, MESSAGES } from '../../i18n/index.ts';
import { getAccess, startValuesOf } from '../../store/access.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';

/** Empties the open project after asking. What it was stays as a version where StrataProx keeps them. */
export async function resetOpenProject(): Promise<void> {
  const t = MESSAGES[currentLocale()].app.topBar;
  const sync = serviceProjects();
  // Sent first, so that the last changes are in that version too.
  await sync?.pass();
  const { status, local } = sync?.view() ?? { status: 'offline', local: [] };
  const { activeId } = projectLibrary().getIndex();
  const access = getAccess();
  const kept = status === 'synced' && !local.includes(activeId);
  if (window.confirm(kept ? t.resetConfirmKept : t.resetConfirm))
    projectStore
      .getState()
      .resetProject(startValuesOf(access.projects[activeId]?.customer ?? null));
}

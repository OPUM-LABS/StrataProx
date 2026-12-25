import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { projectStore } from './projectStore.ts';

/**
 * A reload must not turn a page that shows a prepared change into one that edits the project itself.
 * This tab remembers which one it was; other tabs are not concerned.
 */
const KEY = `${STORAGE_PREFIX}:preparing`;

export function keepPreparing(): void {
  const { config, openPrepared } = projectStore.getState();
  try {
    const [made, id] = (sessionStorage.getItem(KEY) ?? '').split('|');
    if (id && made === config.meta.createdAt) openPrepared(id);
  } catch {
    // Without a storage for the tab it begins with the project itself.
  }
  projectStore.subscribe((s) => {
    try {
      if (s.preparing) sessionStorage.setItem(KEY, `${s.config.meta.createdAt}|${s.preparing.id}`);
      else sessionStorage.removeItem(KEY);
    } catch {
      // As above.
    }
  });
}

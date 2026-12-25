import { hasService, isAdmin } from '../lib/service.ts';
import { rightOf, useAccess } from './access.ts';
import { useLibraryIndex } from './projectLibrary.ts';

/** Whether whoever is signed in may change the open project; the service checks it anyway. */
export function useMayEdit(): boolean {
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  return !hasService || isAdmin || rightOf(activeId, access) === 'edit';
}

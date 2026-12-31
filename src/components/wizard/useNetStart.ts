import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * Whether the Networking page starts with what is there and a way to choose: of a cluster that runs
 * all of that is known, and it is changed where it stands.
 */
export const useNetStart = (): boolean => !useProject(isInUse);

import { useShallow } from 'zustand/react/shallow';
import { useProject } from '../../store/projectStore.ts';

/** What of the project decides how its servers are: for `statesOf` and `besideDesign`. */
export const useRunning = () =>
  useProject(
    useShallow(
      ({ config, servers, change, asRuns, history, updateRound, nicRound }) => ({ config, servers, change, asRuns, history, updateRound, nicRound }), // prettier-ignore
    ),
  );

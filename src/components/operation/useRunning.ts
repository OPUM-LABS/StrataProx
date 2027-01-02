// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShallow } from 'zustand/react/shallow';
import { useProject } from '../../store/projectStore.ts';

/** What of the project decides how its servers are: for `statesOf` and `besideDesign`. */
export const useRunning = () =>
  useProject(
    useShallow(
      ({ config, servers, change, asRuns, history, updateRound, nicRound }) => ({ config, servers, change, asRuns, history, updateRound, nicRound }), // prettier-ignore
    ),
  );

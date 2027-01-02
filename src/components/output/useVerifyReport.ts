// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShallow } from 'zustand/react/shallow';
import { useProject } from '../../store/projectStore.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useMemo } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { verifyServers, type VerifyReport } from '../../engine/verifyServers.ts';
import { useLocale } from '../../i18n/index.ts';

/** What the last reads of the servers say about the plan. */
export function useVerifyReport(): VerifyReport {
  const locale = useLocale();
  const { config, servers } = useShown();
  const network = useNetworkPlan();
  const known = useProject(useShallow(({ updateRound, nicRound, history, change }) => ({ updateRound, nicRound, history, change }))); // prettier-ignore
  return useMemo(
    () => verifyServers(config, network, servers, locale, known),
    [config, network, servers, locale, known],
  );
}

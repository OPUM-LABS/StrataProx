// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { railSummaries, stepOutcomes } from './outcomes.ts';

/** Outcome chips and rail lines for the current project and language. */
export function useOutcomes() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT();
  const watched = useProject((s) => { const real = s.guests.filter((g) => !g.draft); return real.length > 0 ? real.filter((g) => g.ha).length : undefined; }); // prettier-ignore
  return useMemo(
    () => ({
      outcomes: stepOutcomes(config, plan, t, watched),
      rail: railSummaries(config, plan, t),
    }),
    [config, plan, t, watched],
  );
}

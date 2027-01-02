// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { guestNetworks } from '../../engine/guestGuide.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useProject } from '../../store/projectStore.ts';

const NONE: ReadonlySet<string> = new Set();

/** Networks of the design that the running servers do not have yet, as a change is still open. */
export function usePlannedNetworks(): ReadonlySet<string> {
  const config = useProject((s) => s.config);
  const now = useProject((s) => s.change?.before ?? s.asRuns);
  return useMemo(() => {
    if (!now) return NONE;
    const there = new Set(guestNetworks(now, planNetwork(now)).map((n) => n.id));
    return new Set(
      guestNetworks(config, planNetwork(config)).flatMap((n) => (there.has(n.id) ? [] : [n.id])),
    );
  }, [config, now]);
}

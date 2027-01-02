// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { seenIn, serviceViews, type Seen, type ServiceView } from '../../engine/services.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';

/** Off or in part, and somebody is likely to miss it. */
export const notWell = ({ state, service }: ServiceView): boolean =>
  !service.mayBeOff && (state === 'off' || state === 'part');

/** What runs in the guests and who uses whom, as last read. */
export function useSeen(): Seen {
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  return seenIn({ servers, guests });
}

/** The services of the project with their guests as last read. */
export function useServices(): ServiceView[] {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const services = useProject((s) => s.services);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const now = useNow();
  return useMemo(() => {
    const runs = runningState({ config, servers, change, asRuns });
    return serviceViews({ config: runs.config, servers: runs.servers, guests, services }, now);
  }, [config, servers, guests, services, change, asRuns, now]);
}

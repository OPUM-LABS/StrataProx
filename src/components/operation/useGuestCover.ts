// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useProject } from '../../store/projectStore.ts';
import { useMemo } from 'react';
import { byNeed, guestCover, type GuestCover } from '../../engine/guestCover.ts';
import { derive } from '../../model/derive.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useNow } from './useOperation.ts';

/**
 * How each VM and container is backed up, whoever would be lost first; null = no read tells, or
 * its jobs are in a product StrataProx cannot see.
 */
export function useGuestCover(): GuestCover[] | null {
  const { config, servers } = useShown(true);
  const change = useProject((s) => s.change);
  const guests = useProject((s) => s.guests);
  const now = useNow();
  return useMemo(() => {
    const all = guestCover(config, servers, now, { change, guests });
    if (!all?.length) return null;
    const d = derive(config);
    const told = all.some((c) => c.worth !== 'unknown');
    if (!told && (!d.hasBackup || (d.ownJobs && !d.usesPbs))) return null;
    return [...all].sort(byNeed);
  }, [config, servers, now, change, guests]);
}

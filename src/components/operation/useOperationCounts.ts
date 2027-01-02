// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { localDay } from '../../lib/routines.ts';
import { useEffect, useMemo, useState } from 'react';
import { handDevices, stateOf } from '../../engine/handDevices.ts';
import { isUpToDate, serverUpdates } from '../../engine/updateRound.ts';
import { runningState } from '../../lib/operation.ts';
import { hasService } from '../../lib/service.ts';
import { type SecurityCount, securityCount } from '../../lib/serviceApi.ts';
import { useProject } from '../../store/projectStore.ts';
import { useAttention, useNow } from './useOperation.ts';

export interface OperationCounts {
  /** What is wrong or due today. */
  today: number;
  /** Servers with something to install or to restart; null = no read tells. */
  updates: number | null;
  servers: number;
  /** Known holes; null = nobody looks for them, or it is not known yet. */
  security: SecurityCount | null;
  /** Devices to look after again. */
  devices: number;
}

/** What waits on each page of Operation. `page`: asked anew when another one is opened. */
export function useOperationCounts(page: string): OperationCounts {
  const attention = useAttention();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const devices = useProject((s) => s.devices);
  const today = localDay(new Date(useNow()));
  const list = useMemo(
    () => serverUpdates(runningState({ config, servers, change, asRuns }).config, servers),
    [config, servers, change, asRuns],
  );
  const told = list.filter((s) => s.updates);
  const key = [follows, backup, ...(devices ?? []).map((d) => d.connection)].filter(Boolean).join(' '); // prettier-ignore
  const [found, setFound] = useState<{ key: string; count: SecurityCount } | null>(null);
  useEffect(() => {
    if (!hasService || !key) return;
    let gone = false;
    securityCount(key.split(' ')).then(
      (count) => !gone && setFound({ key, count }),
      // The page itself says what is wrong.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [key, page]);
  const count = found && found.key === key ? found.count : null;
  return {
    today: attention.due + attention.problems + (count?.on && count.attacked > 0 ? 1 : 0),
    // Of one that is off nobody knows it: then not all are up to date.
    updates: told.length === 0 || (told.length < list.length && told.every(isUpToDate)) ? null : told.filter((s) => !isUpToDate(s)).length, // prettier-ignore
    servers: list.length,
    security: count?.on ? count : null,
    devices: handDevices(devices).filter((d) => stateOf(d, [], today).due).length,
  };
}

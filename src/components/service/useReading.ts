// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useState } from 'react';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { checkPeers } from '../../engine/verifyServers.ts';
import { runningState } from '../../lib/operation.ts';
import { notStarted, startedRead, type Into } from '../../lib/pendingReads.ts';
import { ServiceFailure, startRead } from '../../lib/serviceApi.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { knownActivity } from '../../store/activity.ts';
import { knownConnections, refreshConnections, useConnections } from '../../store/connections.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { forgetOutcome } from '../../store/takeReads.ts';
import { useConnectedServers } from './useConnectedServers.ts';

/** Addresses the servers try to reach during a read, as the cluster runs now. */
function peersNow(): string[] {
  const { config } = runningState(projectStore.getState());
  return checkPeers(config, planNetwork(config));
}

/** Starts a read of connected servers for the open project; it is taken in on any page. */
export async function startReads(servers: readonly string[], into: Into): Promise<void> {
  const project = projectLibrary().getIndex().activeId;
  forgetOutcome();
  // How a design is reached is not there yet.
  const peers = into === 'state' ? peersNow() : [];
  try {
    for (const id of servers) {
      startedRead(id, project, into, knownActivity());
      try {
        await startRead(id, peers);
      } catch (e) {
        // It is being read already, by the page itself: what somebody wanted is under way.
        if (e instanceof ServiceFailure && e.code === 'busy') {
          await refreshConnections();
          if (knownConnections()?.servers.some((s) => s.id === id && s.reading)) continue;
        }
        notStarted(id);
        throw e;
      }
    }
  } finally {
    await refreshConnections();
  }
}

export interface Reading {
  /** What StrataProx knows of its connections; false = not yet. */
  known: boolean;
  /** The connection the servers of the project are read through, and that of its backup server. */
  cluster: ServiceServer | undefined;
  /** Further servers of it that StrataProx is connected to. */
  others: ServiceServer[];
  backup: ServiceServer | undefined;
  busy: boolean;
  /** Its key can start only an old collector: it has to be set up again first. */
  outdated: boolean;
  /** Why the last attempt did not work; undefined once a later one did. */
  failed: ServiceServer | undefined;
  error: ServiceFailure['code'] | null;
  read: () => void;
}

/** The connections of the open project, and reading them again. */
export function useReading(into: Into): Reading {
  const { state, error } = useConnections();
  const follows = useProject((s) => s.follows);
  const followsBackup = useProject((s) => s.followsBackup);
  const { own } = useConnectedServers(state?.servers);
  const [refused, setRefused] = useState<ServiceFailure['code'] | null>(null);
  const ways = own.filter((s) => !s.last?.backup);
  const first = ways.find((s) => s.id === follows) ?? ways[0];
  // The one it goes over can be the server that is down: then over another one (round 30).
  const cluster =
    first?.error?.kind === 'unreachable' ? (ways.find((s) => s.error === null) ?? first) : first;
  const backup = own.find((s) => s.id === followsBackup) ?? own.find((s) => s.last?.backup);
  const both = [cluster, backup].filter((s) => s !== undefined);
  const ids = both.filter((s) => !s.outdated && !s.reading).map((s) => s.id);
  const key = ids.join(' ');
  const read = useCallback(() => {
    setRefused(null);
    startReads(key.split(' ').filter(Boolean), into).catch((e: unknown) =>
      setRefused(e instanceof ServiceFailure ? e.code : 'offline'),
    );
  }, [key, into]);
  return {
    ...{ known: state !== null, cluster, others: ways.filter((s) => s !== cluster), backup, read },
    busy: both.some((s) => s.reading),
    outdated: (cluster ?? backup)?.outdated ?? false,
    failed: both.find((s) => s.error && !s.reading),
    error: refused ?? error,
  };
}

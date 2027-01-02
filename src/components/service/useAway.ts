// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMayEdit } from '../../store/useMayEdit.ts';
import { useEffect, useMemo } from 'react';
import { currentServer } from '../../engine/updateRound.ts';
import { goneSince, powers } from '../../engine/serverState.ts';
import { serverAddress } from '../../engine/roundScript.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import type { Reading } from './useReading.ts';

/** So often StrataProx asks again by itself, for half an hour; then every five minutes. */
const AGAIN_MS = 30_000;
const TIMES = 60;

/**
 * The server StrataProx reads through is the one that is out for maintenance, or restarts for its
 * updates: that it does not answer is no fault. It is asked again until it does. '' = it is not so.
 */
export function useAway({ cluster, failed, busy, read }: Reading): string {
  const canEdit = useMayEdit();
  const setRound = useProject((s) => s.setUpdateRound);
  const host = useAwayHost(cluster, failed);
  const round = useProject((s) => s.updateRound ?? s.nicRound);
  const since = round?.since ?? '';
  const attempt = failed?.error?.at ?? '';
  const work = useProject((s) => s.updateRound);
  const servers = useProject((s) => s.servers);
  /** Read through another one: nothing fails then, and it is asked all the same until it is back. */
  const waits = work?.for === 'maintenance' && work.part === 'update' && work.away !== undefined && !((servers[String(currentServer(work))]?.collectedAt ?? '') > goneSince(work)); // prettier-ignore
  const last = Object.values(servers).map((f) => f.collectedAt).sort().at(-1) ?? ''; // prettier-ignore
  useEffect(() => {
    if ((host === '' && !waits) || busy || !canEdit) return;
    // Work on a server can take the whole afternoon: then it is asked less often, and still asked.
    const long = Date.now() - Date.parse(since) > AGAIN_MS * TIMES;
    const timer = window.setTimeout(read, long ? AGAIN_MS * 10 : AGAIN_MS);
    return () => window.clearTimeout(timer);
  }, [host, waits, last, busy, since, attempt, read, canEdit]);
  const config = useProject((s) => s.config);
  // Where another server is read through, that one says who is missing.
  const seen = useMemo(() => {
    if (work?.for !== 'maintenance' || work.part !== 'update') return '';
    if (host !== '') return attempt;
    const name = allNodes(config).find((n) => n.index === currentServer(work))?.hostname ?? '';
    const now = powers(servers).of(name);
    return now.is === 'off' && now.at > work.since ? now.at : '';
  }, [work, host, attempt, servers, config]);
  useEffect(() => {
    if (!canEdit || !work || seen === '' || seen <= (work.away ?? '') || seen <= work.since) return;
    // The first time says since when it is off.
    if (!work.away) setRound({ ...work, away: new Date(seen).toISOString() });
  }, [canEdit, seen, work, setRound]);
  return host;
}

/** The same, only to be said: nothing is asked again. */
export function useAwayHost(
  cluster: ServiceServer | undefined,
  failed: ServiceServer | undefined,
): string {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const round = useProject((s) => s.updateRound ?? s.nicRound);
  return useMemo(() => {
    const node = round && round.part !== 'empty' ? currentServer(round) : null;
    if (node === null || !cluster || failed?.id !== cluster.id) return '';
    if (failed.error?.kind !== 'unreachable') return '';
    // One from before the server was switched off is a fault of its own.
    // Switched on a moment ago, it needs its time: what failed before that is no fault of now.
    const lag = Date.parse(failed.error.at) - Date.parse(round!.since);
    if (round!.part === 'check' ? lag > AGAIN_MS * TIMES : lag < 0) return '';
    const runs = runningState({ config, servers, change, asRuns }).config;
    const at = cluster.address.replace(/:\d+$/, '');
    return serverAddress(runs, servers, node) === at
      ? (allNodes(runs).find((n) => n.index === node)?.hostname ?? '')
      : '';
  }, [round, cluster, failed, config, servers, change, asRuns]);
}

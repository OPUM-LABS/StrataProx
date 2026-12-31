import { useEffect, useMemo } from 'react';
import { currentServer } from '../../engine/updateRound.ts';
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
  const host = useAwayHost(cluster, failed);
  const round = useProject((s) => s.updateRound ?? s.nicRound);
  const since = round?.since ?? '';
  const attempt = failed?.error?.at ?? '';
  useEffect(() => {
    if (host === '' || busy) return;
    // Work on a server can take the whole afternoon: then it is asked less often, and still asked.
    const long = Date.now() - Date.parse(since) > AGAIN_MS * TIMES;
    const timer = window.setTimeout(read, long ? AGAIN_MS * 10 : AGAIN_MS);
    return () => window.clearTimeout(timer);
  }, [host, busy, since, attempt, read]);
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

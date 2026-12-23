import { useMemo } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { checkCommand, checkPeers } from '../../engine/verifyServers.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { useServerReads } from '../output/useServerReads.ts';
import { ReadPanel } from '../service/ReadPanel.tsx';

/** Every way to read the servers, in the middle of a guide; says only what did not work. */
export function ReadAgain() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const { messages, load } = useServerReads();
  const running = useMemo(
    () => runningState({ config, servers, change, asRuns }).config,
    [config, servers, change, asRuns],
  );
  const network = useMemo(() => planNetwork(running), [running]);
  const failed = messages.filter((m) => m.state === 'fail');
  return (
    <>
      <div aria-live="polite" className="empty:hidden">
        {failed.length > 0 && <CheckLines lines={failed} />}
      </div>
      <ReadPanel
        onLoad={load}
        peers={checkPeers(running, network)}
        command={checkCommand(running, network, COLLECTOR_FILENAME)}
        openByHand
      />
    </>
  );
}

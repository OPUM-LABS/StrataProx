import { useMemo } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { documentConfig } from '../../engine/report/documentProject.ts';
import { checkCommand, checkPeers } from '../../engine/verifyServers.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { hasService } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { useServerReads } from '../output/useServerReads.ts';
import { HistoryPanel } from '../service/HistoryPanel.tsx';
import { ReadPanel } from '../service/ReadPanel.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { AccessPanel } from './AccessPanel.tsx';
import { MemoryTable } from './MemoryTable.tsx';
import { OperationPage } from './OperationPage.tsx';
import { useClusterState } from './useOperation.ts';

/** How the servers are by their last read, how they changed, and who may do what on them. */
export function StatusView() {
  const o = useT().output.operation;
  return (
    <OperationPage title={o.health} intro={o.statusText}>
      <Health />
      {hasService && <HistoryPanel />}
      <AccessPanel />
    </OperationPage>
  );
}

/** Every check of the last read, and the ways to read the servers again. */
function Health() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const dates = useDateLocale();
  const c = useT().projects.change.check;
  const o = useT().output.operation;
  const state = useClusterState();
  const { messages, load } = useServerReads();
  const running = useMemo(
    () => (change ? documentConfig(config, change) : (asRuns ?? config)),
    [asRuns, change, config],
  );
  const network = useMemo(() => planNetwork(running), [running]);
  const failed = messages.filter((m) => m.state === 'fail');
  return (
    <FormSection id="op-health" title={o.lastRead} description={o.healthText}>
      {state.readAt && (
        <p
          className={`text-sm ${state.stale ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
        >
          {c.readAt(new Date(state.readAt).toLocaleString(dates))}
        </p>
      )}
      {[
        { title: c.health, lines: state.health },
        { title: c.backups, lines: state.backups },
      ]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <div key={g.title} className="flex flex-col gap-1">
            <h3 className="text-sm font-semibold">{g.title}</h3>
            <CheckLines lines={g.lines} />
          </div>
        ))}
      <MemoryTable />
      <div aria-live="polite" className="empty:hidden">
        {failed.length > 0 && <CheckLines lines={failed} />}
      </div>
      <ReadPanel
        onLoad={load}
        peers={checkPeers(running, network)}
        command={checkCommand(running, network, COLLECTOR_FILENAME)}
        openByHand={!state.readAt}
      />
    </FormSection>
  );
}

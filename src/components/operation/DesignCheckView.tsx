import { useMemo } from 'react';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { checkCommand, checkPeers, verifyServers } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { usePendingEdits } from '../change/usePendingEdits.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { CheckResult } from '../output/CheckResult.tsx';
import { useServerReads } from '../output/useServerReads.ts';
import { ReadPanel } from '../service/ReadPanel.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/**
 * A running cluster beside its design: what differs, what is not known and what fits. While a
 * change is open, or edits wait for one, the design is ahead of the servers: they are compared
 * with the cluster as it runs then.
 */
export function DesignCheckView() {
  const t = useT();
  const o = t.output.operation;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const pending = usePendingEdits();
  const { messages, load } = useServerReads();
  const state = useMemo(
    () => runningState({ config, servers, change, asRuns }),
    [config, servers, change, asRuns],
  );
  const network = useMemo(() => planNetwork(state.config), [state.config]);
  const report = useMemo(
    () => verifyServers(state.config, network, state.servers, locale),
    [state, network, locale],
  );
  const read = report.oldest !== '';
  const failed = messages.filter((m) => m.state === 'fail');
  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{config.meta.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{o.against}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{o.againstText}</p>
      </header>
      {(change || pending) && (
        <Banner tone="info" title={change ? o.duringChange(change.name) : o.withEdits}>
          <p>{o.asItRuns}</p>
          <Button
            className="mt-2"
            onClick={() => (window.location.hash = toHash({ view: 'change' }))}
          >
            {o.toChange}
          </Button>
        </Banner>
      )}
      <FormSection id="check-result" title={o.result} description={read ? undefined : o.neverRead}>
        <CheckResult report={report} take={!change} />
      </FormSection>
      <FormSection id="check-read" title={o.readServers} description={o.readText}>
        <div aria-live="polite" className="empty:hidden">
          {failed.length > 0 && <CheckLines lines={failed} />}
        </div>
        <ReadPanel
          onLoad={load}
          peers={checkPeers(state.config, network)}
          command={checkCommand(state.config, network, COLLECTOR_FILENAME)}
          openByHand
        />
      </FormSection>
    </div>
  );
}

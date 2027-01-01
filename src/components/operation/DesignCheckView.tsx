import { unreadNodes } from '../../lib/onlineNow.ts';
import { useMemo } from 'react';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { verifyServers } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { outNow, runningState } from '../../lib/operation.ts';
import { lastFinished } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { usePendingEdits } from '../change/usePendingEdits.ts';
import { CheckResult } from '../output/CheckResult.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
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
  const state = useMemo(
    () => runningState({ config, servers, change, asRuns }),
    [config, servers, change, asRuns],
  );
  const network = useMemo(() => planNetwork(state.config), [state.config]);
  const out = useProject((s) => outNow(s.updateRound ?? s.nicRound));
  const replacing = change?.repair?.kind === 'server' ? change.repair.node : 0;
  const history = useProject((s) => s.history);
  const report = useMemo(
    () =>
      verifyServers(state.config, network, state.servers, locale, {
        ...{ out, replacing },
        newer: unreadNodes({ config: state.config, servers: state.servers, history }),
      }),
    [state, network, locale, out, replacing, history],
  );
  const read = report.oldest !== '';
  const last = useProject((s) => lastFinished(s.history));
  const before = read && last && Date.parse(last.finishedAt) > Date.parse(report.oldest);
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
          <Button className="mt-2" onClick={() => openPage({ view: 'change' })}>
            {o.toChange}
          </Button>
        </Banner>
      )}
      <FormSection id="check-result" title={o.result} description={read ? undefined : o.neverRead}>
        {before && (
          <Banner tone="warning" title={o.readBefore(last.name)}>
            <p>{o.readBeforeText}</p>
          </Banner>
        )}
        <ReadLine primary={!read || before} />
        <CheckResult report={report} take={!change} />
        <p className="text-xs text-slate-600 dark:text-slate-400">{o.readText}</p>
      </FormSection>
    </div>
  );
}

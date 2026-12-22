import { useMemo } from 'react';
import { backupLines, FRESH_MS, healthLines, readsSince } from '../../engine/changeChecks.ts';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { checkCommand, checkPeers, verifyServers } from '../../engine/verifyServers.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import type { ChangeStage } from '../../lib/changeNext.ts';
import { hasService } from '../../lib/service.ts';
import type { Change } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadCluster } from '../service/ReadCluster.tsx';
import { ReadServers } from '../service/ReadServers.tsx';
import { Banner } from '../ui/Banner.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';
import { useChangeReads } from './useChangeReads.ts';

/**
 * StrataProx looks for itself: reads the servers, shows whether they are healthy and backed up
 * (before) or as the target says (after), and ticks the steps this proves. It only reads.
 */
export function ServerCheck({ change, at }: { change: Change; at: ChangeStage }) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const dates = useDateLocale();
  const t = useT();
  const c = t.projects.change.check;
  const { load, problems, ticked, now } = useChangeReads(change);
  const { before, repair } = change;
  // The addresses to try are those of the cluster as it is at this point.
  const state = at === 'target' || at === 'before' ? before : config;
  const network = useMemo(() => planNetwork(state), [state]);
  const fresh = useMemo(() => readsSince(servers, now - FRESH_MS), [servers, now]);
  const newest = Object.values(fresh)
    .map((f) => f.collectedAt)
    .sort()
    .at(-1);
  const groups = useMemo(() => {
    if (!newest) return [];
    if (at === 'target' || at === 'before')
      return [
        { title: c.backups, lines: backupLines(before, fresh, now, locale) },
        { title: c.health, lines: healthLines(before, fresh, locale, { failed: repair }) },
      ];
    if (at === 'change')
      return [{ title: c.health, lines: healthLines(config, fresh, locale, { during: change }) }];
    const health = { title: c.health, lines: healthLines(config, fresh, locale) };
    const v = verifyServers(config, planNetwork(config), fresh, locale);
    const wrong = [...v.cluster, ...v.servers.flatMap((s) => s.lines.map((l) => ({ ...l, text: `${s.node.hostname}: ${l.text}` })))].filter((l) => l.state === 'fail'); // prettier-ignore
    return [
      health,
      {
        title: c.target,
        lines: wrong.length > 0 ? wrong : [{ state: 'pass' as const, text: c.asTarget }],
      },
    ];
  }, [at, before, c, change, config, fresh, locale, newest, now, repair]);

  return (
    <FormSection
      id="change-check"
      title={c.title}
      description={c.text[at === 'target' || at === 'finish' ? 'before' : at]}
    >
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {ticked && (
          <Banner
            tone={ticked.length > 0 ? 'success' : 'info'}
            title={ticked.length > 0 ? c.ticked(ticked.length) : c.tickedNone}
          >
            {ticked.length > 0 && <p>{ticked.join(' · ')}</p>}
          </Banner>
        )}
        {problems.length > 0 && <CheckLines lines={problems} />}
      </div>
      {newest && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {c.readAt(new Date(newest).toLocaleString(dates))}
        </p>
      )}
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{g.title}</h3>
          <CheckLines lines={g.lines} />
        </div>
      ))}
      {hasService && (
        <>
          <ReadServers onLoad={load} peers={checkPeers(state, network)} />
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{c.withPassword}</summary>
            <div className="mt-3">
              <ReadCluster onLoad={load} />
            </div>
          </details>
        </>
      )}
      <details open={!hasService && !newest} className="text-sm">
        <summary className="cursor-pointer font-medium">{c.byHand}</summary>
        <div className="mt-3">
          <CollectorSteps
            command={checkCommand(state, network, COLLECTOR_FILENAME)}
            onLoad={load}
            service={false}
          />
        </div>
      </details>
    </FormSection>
  );
}

import { outNow } from '../../lib/operation.ts';
import { useMemo, useState } from 'react';
import {
  backupLines,
  FRESH_MS,
  healthLines,
  notAsPlanned,
  readsSince,
} from '../../engine/changeChecks.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { ChangeStage } from '../../lib/changeNext.ts';
import { openPage } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import type { Change } from '../../model/schema.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useReadOutcome } from '../../store/takeReads.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { ReadAgain } from '../output/ReadAgain.tsx';
import { useDeployReads } from '../service/useDeployReads.ts';
import { useDeployment, type DeploymentLink } from '../service/useDeployment.ts';
import { Banner } from '../ui/Banner.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** Whoever may not see a deployment can still read the servers. */
const NO_DEPLOYMENT: DeploymentLink = {
  ...{ state: null, busy: false, error: null },
  dismiss: () => undefined,
  act: async () => undefined,
};

/**
 * StrataProx looks for itself: reads the servers, shows whether they are healthy and backed up
 * (before) or as the target says (after), and ticks the steps this proves. It only reads.
 */
export function ServerCheck({ change, at }: { change: Change; at: ChangeStage }) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const t = useT();
  const c = t.projects.change.check;
  const { activeId } = useLibraryIndex();
  // A deployment that is still open reaches the servers already.
  const link = useDeployment(canDeploy);
  useDeployReads(link.state ?? null, link.act);
  const outcome = useReadOutcome(activeId);
  const ticked = outcome?.change === change.startedAt ? outcome.ticked : null;
  const [opened] = useState(() => Date.now());
  const now = Math.max(opened, outcome?.at ?? 0);
  const { before, repair } = change;
  const replaced = useProject((s) =>
    Object.entries(s.checklistState).some(([k, v]) => v && /^change\.repair\..+\.leave$/.test(k)),
  );
  const guests = useProject((s) => s.guests);
  const round = useProject((s) => s.updateRound ?? s.nicRound);
  /** Switched off on purpose, for the work on it. */
  const out = outNow(round);
  // A read from before the repair may be from before the failure: it would say that all is well.
  const since = repair?.kind === 'server' ? Date.parse(change.startedAt) || 0 : 0;
  const fresh = useMemo(
    () => readsSince(servers, Math.max(now - FRESH_MS, since)),
    [servers, now, since],
  );
  const newest = Object.values(fresh)
    .map((f) => f.collectedAt)
    .sort()
    .at(-1);
  const groups = useMemo(() => {
    if (!newest) return [];
    if (at === 'target' || at === 'before')
      return [
        { title: c.backups, lines: backupLines(before, fresh, now, locale) },
        {
          title: c.health,
          lines: healthLines(before, fresh, locale, { failed: repair, out, round: !!round }),
        },
      ];
    if (at === 'change')
      return [
        {
          title: c.health,
          lines: healthLines(config, fresh, locale, {
            during: change,
            replaced,
            out,
            round: !!round,
          }),
        },
      ];
    const health = {
      title: c.health,
      lines: healthLines(config, fresh, locale, { out, round: !!round }),
    };
    const { mine: wrong, earlier } = notAsPlanned(change, config, fresh, guests, locale, out);
    return [
      health,
      {
        title: c.target,
        lines: wrong.length > 0 ? wrong : [{ state: 'pass' as const, text: c.asTarget }],
      },
      ...(earlier.length > 0 ? [{ title: c.earlier, lines: earlier }] : []),
    ];
  }, [
    at,
    before,
    c,
    change,
    config,
    fresh,
    guests,
    locale,
    newest,
    now,
    repair,
    replaced,
    out,
    round,
  ]);

  return (
    <FormSection
      id="change-check"
      title={c.title}
      description={c.text[at === 'target' || at === 'finish' ? 'before' : at]}
    >
      <ReadAgain
        link={link.error ? NO_DEPLOYMENT : link}
        primary={!newest}
        onServers={() => openPage({ view: 'output', tab: 'node' })}
      />
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {ticked && (
          <Banner
            tone={ticked.length > 0 ? 'success' : 'info'}
            title={ticked.length > 0 ? c.ticked(ticked.length) : c.tickedNone}
          >
            {ticked.length > 0 && <p>{ticked.join(' · ')}</p>}
          </Banner>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{g.title}</h3>
          <CheckLines lines={g.lines} />
        </div>
      ))}
    </FormSection>
  );
}

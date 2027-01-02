// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, useState } from 'react';
import { allowCommand, forbidCommand } from '../../engine/allowVms.ts';
import { insidesOf } from '../../engine/insides.ts';
import { INSIDE_TAG, WINDOWS_COMMANDS } from '../../engine/insideScript.ts';
import { serverUpdates } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { currentReads, type LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { MayRun, RunStep } from '../guided/RunStep.tsx';
import { RoundJobContext, useRoundJob } from '../guided/roundJob.ts';
import { useLiveGuests } from '../operation/useLiveGuests.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { useReading } from '../service/useReading.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const muted = 'text-slate-600 dark:text-slate-400';

/** Which VMs StrataProx may look into to suggest services: each is allowed on its own. */
export function LookInside() {
  const t = useT().services.look;
  const live = useLiveGuests();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const reading = useReading('state');
  // Allowed: looked into at once, if the servers are connected.
  const jobs = useRoundJob(
    ['services'],
    () => {
      if (reading.cluster && !reading.busy && !reading.outdated) reading.read();
    },
    (job) => job.step === 'look' || job.step === 'look-off',
  );
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const hosts = useMemo(
    () => serverUpdates(runningState({ config, servers, change, asRuns }).config, servers),
    [config, servers, change, asRuns],
  );
  const { insides, systems, read } = useMemo(() => {
    const reads = Object.values(currentReads(servers));
    return {
      insides: insidesOf(servers),
      systems: new Map(reads.flatMap((f) => (f.guestSystems ?? []).map((s) => [s.id, s.name]))),
      read: reads.some((f) => f.insides),
    };
  }, [servers]);
  const vms = live.filter((g) => g.type === 'vm');
  if (vms.length === 0) return null;
  const allowed = vms.filter((g) => g.tags.includes(INSIDE_TAG));
  const others = vms.filter((g) => !g.tags.includes(INSIDE_TAG));
  const noAgent = others.filter((g) => g.check?.agent === false);
  const open = others.filter((g) => g.check?.agent !== false);
  const on = (list: LiveGuest[]) =>
    hosts
      .map((h) => ({ ...h, vms: list.filter((g) => g.node === h.host) }))
      .filter((h) => h.vms.length > 0);
  const pick = (ids: number[], yes: boolean) =>
    setChosen((c) => {
      const next = new Set(c);
      ids.forEach((id) => (yes ? next.add(id) : next.delete(id)));
      return next;
    });
  const stateOf = (g: LiveGuest) => {
    const i = insides.get(g.id);
    return i?.failed ? t.failed[i.failed] : i ? t.seen : g.running ? t.waits : t.off;
  };
  return (
    <FormSection
      id="services-look"
      title={t.title}
      description={t.intro}
      startsFolded={open.length === 0 || allowed.length > 0}
    >
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {t.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <Fold title={t.windows}>
        <p className="text-sm">{t.windowsText}</p>
        <Commands text={WINDOWS_COMMANDS.map((c) => c.join(' ')).join('\n')} />
      </Fold>
      {!read && <p className="text-sm">{t.oldScript}</p>}
      <MayRun />
      <RoundJobContext value={jobs}>
        {on(open).map((h) => {
          const mine = h.vms.filter((g) => chosen.has(g.id)).map((g) => g.id);
          const all = mine.length === h.vms.length;
          return (
            <fieldset key={h.node} className="flex flex-col gap-2 text-sm">
              <legend className="mb-1.5 font-medium">{t.which(h.host)}</legend>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                {h.vms.map((g) => (
                  <label key={g.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-accent-500"
                      checked={chosen.has(g.id)}
                      onChange={(e) => pick([g.id], e.target.checked)}
                    />
                    <span>
                      {g.name || g.id}{' '}
                      <span className={muted}>
                        ({[g.id, systems.get(g.id)].filter(Boolean).join(', ')})
                      </span>
                      {/* prettier-ignore */}
                    </span>
                  </label>
                ))}
                {h.vms.length > 1 && (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      pick(
                        h.vms.map((g) => g.id),
                        !all,
                      )
                    }
                  >
                    {all ? t.none : t.all}
                  </Button>
                )}
              </div>
              {mine.length > 0 && (
                <RunStep kind="services" step="look" node={h.node} host={h.host} guests={mine}>
                  <Commands text={allowCommand(mine, INSIDE_TAG)} />
                </RunStep>
              )}
            </fieldset>
          );
        })}
        {noAgent.length > 0 && (
          <p className={`text-sm ${muted}`}>
            {t.noAgent(noAgent.map((g) => g.name || g.id).join(', '))}
          </p>
        )}
        {allowed.length > 0 && (
          <Fold title={t.allowed(allowed.length)}>
            {on(allowed).map((h) => (
              <div key={h.node} className="flex flex-col gap-2 text-sm">
                <p className="font-medium">{h.host}</p>
                <ul className="list-disc space-y-1 pl-5">
                  {h.vms.map((g) => (
                    <li key={g.id}>
                      {g.name || g.id}: {stateOf(g)}
                    </li>
                  ))}
                </ul>
                <RunStep
                  kind="services"
                  step="look-off"
                  node={h.node}
                  host={h.host}
                  guests={h.vms.map((g) => g.id)}
                >
                  <Commands
                    text={forbidCommand(
                      h.vms.map((g) => g.id),
                      INSIDE_TAG,
                    )}
                  />
                </RunStep>
              </div>
            ))}
            <p className={`text-sm ${muted}`}>{t.oneOnly(INSIDE_TAG)}</p>
          </Fold>
        )}
      </RoundJobContext>
      <ReadLine />
    </FormSection>
  );
}

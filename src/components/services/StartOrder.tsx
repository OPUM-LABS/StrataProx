// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import {
  startOrder,
  startupCommand,
  startupLines,
  type ServiceView,
} from '../../engine/services.ts';
import { serverUpdates } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { MayRun, RunStep } from '../guided/RunStep.tsx';
import { RoundJobContext, useRoundJob } from '../guided/roundJob.ts';
import { Commands } from '../ui/Commands.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const nothing = () => undefined;

/** All services one after the other, and the button that tells it to Proxmox VE. */
export function StartOrder({ views }: { views: readonly ServiceView[] }) {
  const t = useT().services.order;
  const jobs = useRoundJob(['services'], nothing);
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const services = useProject((s) => s.services);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const { hosts, lines } = useMemo(() => {
    const runs = runningState({ config, servers, change, asRuns });
    return {
      hosts: serverUpdates(runs.config, servers),
      lines: startupLines({ config: runs.config, servers, guests, services }),
    };
  }, [config, servers, guests, services, change, asRuns]);
  const of = new Map(views.map((v) => [v.service.id, v]));
  const ha = lines.filter((l) => l.ha);
  const mine = hosts
    .map((h) => ({ ...h, lines: lines.filter((l) => l.node === h.host && !l.ha) }))
    .filter((h) => h.lines.length > 0);
  return (
    <FormSection id="services-order" title={t.title} description={`${t.text} ${t.paper}`}>
      <ol className="flex list-decimal flex-col gap-1 pl-6 text-sm">
        {startOrder(views.map((v) => v.service)).map((s) => (
          <li key={s.id}>
            <span className="font-medium">{s.name}</span>
            {s.guests.length > 0 &&
              `: ${of
                .get(s.id)!
                .parts.map((p) => p.name)
                .join(' → ')}`}
          </li>
        ))}
      </ol>
      <Fold title={t.proxmox}>
        <p className="text-sm">{t.proxmoxText}</p>
        {ha.length > 0 && <p className="text-sm">{t.ha(ha.map((l) => l.name).join(', '))}</p>}
        {lines.length === 0 && <p className="text-sm">{t.none}</p>}
        <MayRun />
        <RoundJobContext value={jobs}>
          {mine.map((h) => (
            <RunStep key={h.node} kind="services" step="order" node={h.node} host={h.host}>
              <p className="text-sm font-medium">{h.host}</p>
              <Commands text={h.lines.map(startupCommand).join('\n')} />
            </RunStep>
          ))}
        </RoundJobContext>
      </Fold>
    </FormSection>
  );
}

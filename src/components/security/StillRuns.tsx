// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { canRestart } from '../../engine/staleFacts.ts';
import { useT } from '../../i18n/index.ts';
import type { CheckedMachine, SecurityReport } from '../../model/securityFacts.ts';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** An update only counts once what it replaced has been started anew. */
export function StillRuns({ reports }: { reports: SecurityReport[] }) {
  const t = useT().security.stale;
  const vms = reports.flatMap((r) => r.oldVms);
  const machines = reports.flatMap((r) => r.machines).filter((m) => (m.stale?.length ?? 0) > 0);
  if (vms.length + machines.length === 0) return null;
  return (
    <FormSection id="security-stale" title={t.title} description={t.intro}>
      {vms.length > 0 && (
        <div className="text-sm">
          <h3 className="font-semibold">{t.vms(vms.length)}</h3>
          <p className="break-words">{vms.map((v) => `${v.name} (${v.id})`).join(', ')}</p>
          <p className="text-slate-600 dark:text-slate-400">{t.vmsText}</p>
        </div>
      )}
      {machines.map((m) => (
        <Machine key={`${m.node} ${m.id ?? ''}`} machine={m} />
      ))}
    </FormSection>
  );
}

function Machine({ machine: m }: { machine: CheckedMachine }) {
  const t = useT().security.stale;
  const units = m.stale!;
  // Alpine has no systemctl.
  const alone = /^Alpine/.test(m.system) ? [] : units.filter(canRestart).map((u) => u.unit);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <h3 className="font-semibold">{m.id === undefined ? m.name : `${m.name} (${m.id})`}</h3>
      <ul className="flex flex-col gap-0.5">
        {units.map((u) => (
          <li key={u.unit} className="break-words">
            <span className="font-mono text-xs">{u.unit}</span>{' '}
            <span className="text-xs text-slate-600 dark:text-slate-400">{u.files.join(', ')}</span>
          </li>
        ))}
      </ul>
      {m.kind === 'server' ? (
        <p className="text-slate-600 dark:text-slate-400">{t.server}</p>
      ) : m.kind === 'device' ? (
        <>
          <p className="text-slate-600 dark:text-slate-400">{t.device}</p>
          {alone.length > 0 && (
            <Commands className="" text={`systemctl restart ${alone.join(' ')}`} />
          )}
        </>
      ) : (
        <>
          <p className="text-slate-600 dark:text-slate-400">
            {alone.length === units.length ? t.container(m.node) : t.whole(m.node)}
          </p>
          <Commands
            className=""
            text={
              alone.length === units.length
                ? `pct exec ${m.id} -- systemctl restart ${alone.join(' ')}`
                : `pct reboot ${m.id}`
            }
          />
        </>
      )}
    </div>
  );
}

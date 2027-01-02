// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { CheckedMachine, SecurityReport } from '../../model/securityFacts.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const hasPoint = ({ cpu }: CheckedMachine) => !!cpu && (cpu.open.length > 0 || cpu.off);

/** Known holes of the processors, by what the kernel of each server says about its own. */
export function Processors({ reports }: { reports: SecurityReport[] }) {
  const t = useT().security.cpu;
  const servers = reports.flatMap((r) => r.machines).filter((m) => m.cpu);
  if (servers.length === 0) return null;
  const open = servers.filter(hasPoint);
  const bare = servers.filter((m) => m.cpu!.noMicrocode);
  return (
    <FormSection id="security-cpu" title={t.title} description={t.intro}>
      {open.length === 0 && <p className="text-sm">{t.good(servers.length)}</p>}
      {open.map((m) => (
        <div key={m.node} className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">{m.name}</h3>
          {m.cpu!.off && <p className="text-amber-800 dark:text-amber-300">{t.off}</p>}
          {m.cpu!.open.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5">
              {m.cpu!.open.map((h) => (
                <li key={h.id} className="break-words">
                  {h.id === 'old_microcode' ? t.old : h.id.replaceAll('_', ' ')}{' '}
                  <span className="text-xs text-slate-600 dark:text-slate-400">{h.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {bare.length > 0 && (
        <div className="text-sm">
          <h3 className="font-semibold">{bare.map((m) => m.name).join(', ')}</h3>
          <p>
            <InlineCode text={t.noMicrocode} />
          </p>
        </div>
      )}
      {open.some((m) => m.cpu!.open.length > 0) && (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.help}</p>
      )}
    </FormSection>
  );
}

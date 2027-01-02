// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { allowCommand } from '../../engine/allowVms.ts';
import { useT } from '../../i18n/index.ts';
import type { SecurityReport } from '../../model/securityFacts.ts';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** VMs StrataProx could look into, with the command that allows it. */
export function AllowVms({ reports }: { reports: SecurityReport[] }) {
  const t = useT().security.allow;
  const vms = reports.flatMap((r) => r.unread).filter((g) => g.why === 'allow');
  const [without, setWithout] = useState<number[]>([]);
  if (vms.length === 0) return null;
  const chosen = vms.filter((v) => !without.includes(v.id));
  const nodes = [...new Set(chosen.map((v) => v.node))].sort();
  return (
    <FormSection id="security-allow" title={t.title(vms.length)} description={t.intro}>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {t.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        <legend className="mb-1.5 font-medium">{t.which}</legend>
        {vms.map((v) => (
          <label key={v.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-accent-500"
              checked={!without.includes(v.id)}
              onChange={(e) =>
                setWithout(
                  e.target.checked ? without.filter((i) => i !== v.id) : [...without, v.id],
                )
              }
            />
            {v.name} ({v.id})
          </label>
        ))}
      </fieldset>
      {nodes.map((node) => (
        <div key={node} className="text-sm">
          <p className="mb-1">{t.run(node)}</p>
          <Commands
            className=""
            text={allowCommand(chosen.filter((v) => v.node === node).map((v) => v.id))}
          />
        </div>
      ))}
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.after}</p>
    </FormSection>
  );
}

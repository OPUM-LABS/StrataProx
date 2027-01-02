// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleCheck } from 'lucide-react';
import { useMemo } from 'react';
import { keepText } from '../../engine/backupJobs.ts';
import { serverSettings } from '../../engine/backupServerView.ts';
import { openQuestions } from '../../engine/confirm.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { BackupServerFacts } from '../../model/backupFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Button } from '../ui/Button.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const head = 'py-1.5 pr-3 font-medium';
const line = 'border-b border-slate-200 last:border-0 dark:border-slate-800';

/** What the server has set, where the design says something else or nobody has said it yet. */
export function ServerDiffers({
  facts,
  quiet = false,
}: {
  facts: BackupServerFacts;
  /** Says nothing where nothing differs. */
  quiet?: boolean;
}) {
  const canEdit = useMayEdit();
  const t = useT();
  const b = t.wizard.backup;
  const s = b.server;
  const locale = useLocale();
  const config = useProject((x) => x.config);
  const take = useProject((x) => x.takeServerSettings);
  const there = useMemo(() => serverSettings(config, facts), [config, facts]);
  const { backup } = config;
  const open = openQuestions(config);
  const tb = (n: number) => `${t.common.num(String(n))} TB`;
  const rows = [
    there.datastore && [s.datastore, backup.datastore ?? 'store1', there.datastore],
    there.sizeTb && [
      s.size,
      backup.pbsDiskTb > 0 ? tb(backup.pbsDiskTb) : s.open,
      tb(there.sizeTb),
    ],
    there.retention && [
      b.retention,
      open.includes('retention') ? s.open : keepText(backup.retention, locale),
      keepText(there.retention, locale),
    ],
    there.offsite && [
      b.offsiteLabel,
      open.includes('offsite') ? s.open : t.engine.report.no,
      s.sends,
    ],
  ].filter((r) => Array.isArray(r));
  if (rows.length === 0)
    return quiet ? null : (
      <p className="flex items-center gap-1.5 text-sm">
        <CircleCheck
          className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
          aria-hidden
        />
        {s.same}
      </p>
    );
  return (
    <SubPanel title={s.differs}>
      <div className="px-4 py-3.5">
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className={muted}>
              <tr className={line}>
                {s.differsHead.map((h) => (
                  <th key={h} scope="col" className={head}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([what, here, now]) => (
                <tr key={what} className={line}>
                  <th scope="row" className={`${head} align-top`}>
                    {what}
                  </th>
                  <td className="py-1.5 pr-3 align-top">{here}</td>
                  <td className="py-1.5 align-top font-medium">{now}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit && (
          <Button variant="primary" className="mt-3" onClick={() => take(there)}>
            {s.take}
          </Button>
        )}
        <p className={`mt-2 ${muted}`}>{s.takeNote}</p>
      </div>
    </SubPanel>
  );
}

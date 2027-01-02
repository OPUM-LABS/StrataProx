// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight, Pencil, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { backupNight, nightProblem } from '../../engine/backupNight.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { withTime } from '../../model/backupEdit.ts';
import { pbsJobs, timesOf, usesPbs } from '../../model/backupTargets.ts';
import { CalendarEventSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { More } from '../ui/Info.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';

const parseSchedule = zodParser(CalendarEventSchema);

/** What the backup server does in a night, in the order it does it. */
export function BackupNight() {
  const config = useProject((s) => s.config);
  const facts = useProject((s) => s.backupServer);
  const change = useProject((s) => s.changeBackup);
  const [open, setOpen] = useState(false);
  const t = useT();
  const n = t.backups.night;
  if (!usesPbs(config) || pbsJobs(config).length === 0) return null;
  const night = backupNight(config, facts);
  const problem = nightProblem(night);
  const r = t.rules.backup['backup.night'];
  const times = timesOf(config);
  // Of a cluster that was read, its own server tells the times; they are not the design's.
  const read = config.meta.running === true && !config.backup.times;
  const shown = (['prune', 'gc', 'sync', 'verify'] as const).filter(
    (k) => k !== 'sync' || config.backup.offsiteCopy,
  );
  return (
    <div
      data-field="backup.times"
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3">
        <h3 className="text-sm font-semibold">{n.title}</h3>
        <More>{n.hint}</More>
        {!read && (
          <Button
            variant="ghost"
            className="ml-auto px-2! py-1!"
            icon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? t.backups.job.done : n.edit}
          </Button>
        )}
      </div>
      {night ? (
        <ol className="flex flex-wrap items-stretch gap-1.5 px-4 pt-2 pb-3.5">
          {night.map((s, i) => (
            <li key={s.what} className="flex min-w-36 flex-1 items-center gap-1.5">
              {i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
              <span className="flex-1 rounded-sm bg-slate-100 px-3 py-2 dark:bg-slate-800">
                <span className="block font-mono text-sm font-medium">{s.at}</span>
                <span className="block text-[13px]">{n.steps[s.what]}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 pt-1 pb-3.5 text-[13px] text-slate-600 dark:text-slate-400">
          {n.unknown}
        </p>
      )}
      {problem && (
        <p className="flex items-start gap-1.5 px-4 pb-3 text-[13px] font-medium text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {r.detail[problem.kind](
            r.steps[problem.first.what],
            problem.first.at,
            r.steps[problem.second.what],
            problem.second.at,
          )}
        </p>
      )}
      {!read && !open && (
        <p className="px-4 pb-3 text-[13px] text-slate-600 dark:text-slate-400">
          {n.verify(times.verify)}
        </p>
      )}
      <Unfold open={!read && open}>
        <div className="border-t border-slate-200 dark:border-slate-800">
          <PanelRow>
            {shown.map((k) => (
              <Field key={k} label={n.labels[k]}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    value={times[k]}
                    parse={parseSchedule}
                    onCommit={(at) => change((c) => withTime(c, k, at))}
                    className="max-w-48"
                    mono
                  />
                )}
              </Field>
            ))}
          </PanelRow>
        </div>
      </Unfold>
    </div>
  );
}

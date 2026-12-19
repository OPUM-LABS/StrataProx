import { Trash2 } from 'lucide-react';
import { jobGuests, jobKeep } from '../../engine/backupJobs.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { CalendarEventSchema, type BackupJob } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseSchedule = zodParser(CalendarEventSchema);

/** The backup jobs of an imported cluster (v1.35), in place of the plan's one schedule. */
export function BackupJobs({ jobs }: { jobs: BackupJob[] }) {
  const guests = useProject((s) => s.guests);
  const update = useProject((s) => s.updateBackup);
  const locale = useLocale();
  const t = useT();
  const b = t.wizard.backup;
  const set = (next: BackupJob[]) => update({ jobs: next.length ? next : undefined });
  return (
    <SubPanel title={b.jobs} field="backup.schedule">
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {jobs.map((j, i) => (
          <li key={i} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
            <div className="w-40 shrink-0">
              <ValidatedInput
                value={j.schedule}
                parse={parseSchedule}
                onCommit={(schedule) => set(jobs.map((x, k) => (k === i ? { ...x, schedule } : x)))}
                ariaLabel={b.jobScheduleAria(i + 1)}
                mono
              />
            </div>
            <div className="min-w-48 flex-1 pt-1.5 text-sm">
              <p>{jobGuests(j, guests, locale)}</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {b.jobDetail(j.storage || t.engine.backupJobs.defaultStorage, jobKeep(j, locale))}
              </p>
            </div>
            <Button
              variant="ghost"
              icon={<Trash2 className="h-4 w-4" />}
              aria-label={b.removeJobAria(i + 1)}
              onClick={() => set(jobs.filter((_, k) => k !== i))}
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <p className="min-w-48 flex-1 text-xs text-slate-600 dark:text-slate-400">{b.jobsNote}</p>
        <Button onClick={() => set([])}>{b.oneJob}</Button>
      </div>
    </SubPanel>
  );
}

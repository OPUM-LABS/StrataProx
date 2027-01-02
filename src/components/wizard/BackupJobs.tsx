// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { jobGuests } from '../../engine/backupJobs.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import { canAddJob, canRemoveJob, withNewJob, withoutJob } from '../../model/backupEdit.ts';
import { plannedJobs, retentionOf, storageOfJob, usesPbs } from '../../model/backupTargets.ts';
import type { BackupJob } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { BackupNight } from './BackupNight.tsx';
import { JobEditor } from './JobEditor.tsx';
import { useBackupNeeds } from './useBackupNeeds.ts';
import { useKeepWords } from './useKeepWords.ts';
import { Unfold } from '../ui/Unfold.tsx';

const parseTb = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const optional = (n: number) => (n === 0 ? '' : String(n));
const parseRate = decimalParser(0.1, 50, { unit: '%' });
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
const cap = 'text-xs text-slate-600 dark:text-slate-400';

/** What Proxmox VE backs up, one row for each job, and the night of the backup server below. */
export function BackupJobs() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const change = useProject((s) => s.changeBackup);
  const [open, setOpen] = useState<number | null>(null);
  const t = useT();
  const b = t.backups;
  const { counted, dataTb } = useBackupNeeds();
  const coming = useProject((s) => (s.moves ?? []).filter((m) => m.state === 'planned' || m.state === 'back').length); // prettier-ignore
  const { backup } = config;
  const jobs = plannedJobs(config);
  return (
    <FormSection id="retention" title={t.wizard.guide.titles.retention} terms={['retention']}>
      <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {jobs.map((job, i) => (
            <li key={i}>
              <JobRow
                job={job}
                at={i}
                open={open === i}
                onOpen={() => setOpen(open === i ? null : i)}
                onRemove={
                  canRemoveJob(config)
                    ? () => {
                        change((c) => withoutJob(c, i));
                        setOpen(null);
                      }
                    : null
                }
              />
              <Unfold open={open === i}>
                <JobEditor job={job} at={i} onDone={() => setOpen(null)} />
              </Unfold>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <Button
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={!canAddJob(config)}
            onClick={() => {
              change(withNewJob);
              setOpen(jobs.length);
            }}
          >
            {b.job.add}
          </Button>
          {counted !== null && counted.left > 0 && jobs.every((j) => !storageOfJob(config, j)) && (
            <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
              {t.wizard.backup.guestsLeft(counted.left)}
              {coming > 0 && ` ${t.wizard.backup.leftComing(coming)}`}
            </p>
          )}
        </div>
      </div>
      <BackupNight />
      <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
        <PanelRow>
          <Field label={b.data} hint={b.dataHint} field="backup.dataTb">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={backup.dataTb}
                parse={parseTb}
                format={optional}
                onCommit={(tb) => update({ dataTb: tb })}
                placeholder={
                  backup.dataTb > 0 || dataTb === null ? '' : t.common.num(String(dataTb))
                }
                className="max-w-40"
                mono
              />
            )}
          </Field>
          {usesPbs(config) && (
            <Field label={b.change} hint={b.changeHint} field="backup.changeRatePct">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={backup.changeRatePct}
                  parse={parseRate}
                  onCommit={(changeRatePct) => update({ changeRatePct })}
                  className="max-w-40"
                  mono
                />
              )}
            </Field>
          )}
        </PanelRow>
      </div>
    </FormSection>
  );
}

interface JobRowProps {
  job: BackupJob;
  at: number;
  open: boolean;
  onOpen: () => void;
  /** null = the only one: it goes with its target. */
  onRemove: (() => void) | null;
}

function JobRow({ job, at, open, onOpen, onRemove }: JobRowProps) {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const locale = useLocale();
  const t = useT();
  const b = t.backups.job;
  const words = useKeepWords();
  const listed = !job.all && !job.pool;
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <dl className="grid flex-1 grid-cols-2 gap-x-5 gap-y-2 text-sm md:grid-cols-[7rem_minmax(0,1.3fr)_6rem_minmax(0,1.4fr)]">
        <div data-field={at === 0 ? 'backup.schedule' : undefined}>
          <dt className={cap}>
            {b.when} {at === 0 && <AssumedMark field="backup.schedule" />}
          </dt>
          <dd className="font-mono">{job.schedule}</dd>
        </div>
        <div className="min-w-0">
          <dt className={cap}>{b.what}</dt>
          <dd className="break-words">{jobGuests(job, guests, locale)}</dd>
          {listed && <dd className={muted}>{b.onlyNote}</dd>}
        </div>
        <div>
          <dt className={cap}>{b.to}</dt>
          <dd>{job.storage || t.engine.backupJobs.defaultStorage}</dd>
        </div>
        <div data-field={at === 0 ? 'backup.retention' : undefined}>
          <dt className={cap}>
            {b.keeps} {at === 0 && <AssumedMark field="backup.retention" />}
          </dt>
          <dd>{words(retentionOf(config, job))}</dd>
        </div>
      </dl>
      <span className="flex shrink-0 items-center justify-end gap-1 sm:min-w-32">
        <Button
          variant="ghost"
          className="px-2! py-1!"
          icon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
          aria-expanded={open}
          aria-label={b.edit(at + 1)}
          onClick={onOpen}
        >
          <span className="max-sm:sr-only">{open ? b.done : b.change}</span>
        </Button>
        {onRemove && (
          <Button
            variant="danger"
            className="px-1.5! py-1.5!"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            aria-label={b.remove(at + 1)}
            title={b.remove(at + 1)}
            onClick={onRemove}
          />
        )}
      </span>
    </div>
  );
}

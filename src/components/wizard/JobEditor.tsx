// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { retentionSpan } from '../../engine/backupSize.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { withJob, withRetention } from '../../model/backupEdit.ts';
import {
  backupStorages,
  pbsStorageId,
  retentionOf,
  STORAGE_RETENTION,
  storageOfJob,
  usesPbs,
} from '../../model/backupTargets.ts';
import { BackupJobSchema, CalendarEventSchema, type BackupJob } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseSchedule = zodParser(CalendarEventSchema);
const parsePool = zodParser(BackupJobSchema.shape.pool);
const LEVELS = ['last', 'daily', 'weekly', 'monthly', 'yearly'] as const;
type Mode = 'all' | 'but' | 'only' | 'pool';
const modeOf = (j: BackupJob): Mode =>
  j.all ? (j.guests.length > 0 ? 'but' : 'all') : j.pool ? 'pool' : 'only';

/** One backup job, opened below its row. */
export function JobEditor({ job, at, onDone }: { job: BackupJob; at: number; onDone: () => void }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeBackup);
  const t = useT();
  const b = t.backups.job;
  const w = t.wizard.backup;
  const set = (patch: Partial<BackupJob>) => change((c) => withJob(c, at, patch));
  const targets = [
    ...new Set([
      ...(job.storage ? [job.storage] : []),
      ...(usesPbs(config) ? [pbsStorageId(config)] : []),
      ...backupStorages(config).map((p) => p.id),
    ]),
  ];
  const own = job.retention !== null || storageOfJob(config, job) !== undefined;
  const keep = retentionOf(config, job) ?? { ...STORAGE_RETENTION, daily: 0, weekly: 0 };
  const span = retentionSpan(keep);
  return (
    <div className="divide-y divide-slate-200 border-t border-slate-200 bg-slate-50 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40">
      <PanelRow>
        <Field label={b.schedule} hint={w.scheduleHint}>
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={job.schedule}
              parse={parseSchedule}
              onCommit={(schedule) => set({ schedule })}
              placeholder="21:00"
              className="max-w-48"
              mono
            />
          )}
        </Field>
        <Field label={b.to}>
          {(id) => (
            <select
              id={id}
              value={job.storage}
              onChange={(e) => set({ storage: e.target.value })}
              className={`${inputClass} w-fit! max-w-full`}
            >
              {job.storage === '' && <option value="">{t.engine.backupJobs.defaultStorage}</option>}
              {targets.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          )}
        </Field>
      </PanelRow>
      <Guests job={job} set={set} />
      <PanelRow cols={1}>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            {b.keep}
          </legend>
          <div className="flex flex-wrap gap-4">
            {LEVELS.map((k) => (
              <Field key={k} label={w.keep[k]}>
                {(id) => (
                  <NumberStepper
                    id={id}
                    value={keep[k]}
                    min={0}
                    max={999}
                    onChange={(n) => change((c) => withRetention(c, at, { ...keep, [k]: n }))}
                  />
                )}
              </Field>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-slate-600 dark:text-slate-400">
            {span.points === 0 ? '' : `${w.span(span.points, span.days, span.most)} `}
            {own ? b.keepOwn : b.keepShared(job.storage)}
          </p>
          {span.points === 0 && (
            <p className="mt-1 text-[13px] font-medium text-amber-800 dark:text-amber-300">
              {t.backups.need.endless}
            </p>
          )}
        </fieldset>
      </PanelRow>
      <div className="px-4 py-3">
        <Button onClick={onDone}>{b.done}</Button>
      </div>
    </div>
  );
}

/** Which guests: a choice only counts once it names at least one, so no job is ever empty. */
function Guests({ job, set }: { job: BackupJob; set: (patch: Partial<BackupJob>) => void }) {
  const guests = useProject((s) => s.guests);
  const b = useT().backups.job;
  const [picked, setPicked] = useState<Mode | null>(null);
  const mode = picked ?? modeOf(job);
  const listed = mode === modeOf(job) && (mode === 'but' || mode === 'only') ? job.guests : [];
  const known = guests.filter((g) => !g.draft);
  const pools = [...new Set(guests.map((g) => g.pool).filter(Boolean))].sort();
  const list = (ids: number[]) => {
    const all = mode === 'but';
    // The last one of “Only these” stays: a job without guests is none.
    if (ids.length === 0 && !all) return;
    if (ids.length === 0) setPicked('but');
    set({ all, guests: [...ids].sort((x, y) => x - y), pool: '' });
  };
  const parseIds = (text: string): ParseResult<number[]> => {
    const parts = text.split(/[,;\s]+/).filter(Boolean);
    const ids = BackupJobSchema.shape.guests.safeParse([...new Set(parts.map(Number))]);
    // Nothing entered yet is no mistake; the job stays as it was.
    return ids.success ? { ok: true, value: ids.data } : { ok: false, error: b.idsError };
  };
  return (
    <PanelRow cols={1}>
      <Segmented<Mode>
        label={b.guests}
        value={mode}
        onChange={(next) => {
          setPicked(next);
          if (next === 'all') set({ all: true, guests: [], pool: '' });
        }}
        options={(['all', 'but', 'only', 'pool'] as const).map((value) => ({
          value,
          label: b.modes[value],
        }))}
      />
      {mode === 'pool' && (
        <Field label={b.pool} hint={b.poolHint}>
          {(id, hint) => (
            <>
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={job.pool}
                parse={parsePool}
                onCommit={(pool) => pool && set({ all: false, guests: [], pool })}
                className="max-w-60"
                mono
              />
              {pools.length > 0 && (
                <span className="flex flex-wrap gap-2">
                  {pools
                    .filter((p) => p !== job.pool)
                    .map((pool) => (
                      <Button
                        key={pool}
                        variant="ghost"
                        className="px-2! py-1!"
                        onClick={() => set({ all: false, guests: [], pool })}
                      >
                        {pool}
                      </Button>
                    ))}
                </span>
              )}
            </>
          )}
        </Field>
      )}
      {(mode === 'but' || mode === 'only') &&
        (known.length > 0 ? (
          <ul className="grid max-h-64 grid-cols-1 gap-x-6 gap-y-1.5 overflow-y-auto sm:grid-cols-2">
            {known.map((g) => {
              const on = listed.includes(g.id);
              return (
                <li key={g.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={mode === 'only' && on && listed.length === 1}
                      onChange={() =>
                        list(on ? listed.filter((x) => x !== g.id) : [...listed, g.id])
                      }
                      className="h-4 w-4 accent-accent-600"
                    />
                    <span>
                      {g.name}{' '}
                      <span className="font-mono text-[13px] text-slate-600 dark:text-slate-400">
                        {g.id}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <Field label={b.ids} hint={b.idsHint}>
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={listed}
                parse={parseIds}
                format={(ids) => ids.join(', ')}
                onCommit={list}
                className="max-w-xs"
                mono
              />
            )}
          </Field>
        ))}
    </PanelRow>
  );
}

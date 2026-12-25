import { useMemo } from 'react';
import { backupGuests, datastoreNow } from '../../engine/backupGuests.ts';
import { backupDataTb, backupSize, retentionSpan } from '../../engine/backupSize.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { decimalParser, zodParser } from '../../lib/parsers.ts';
import { CalendarEventSchema, type Retention } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { BackupJobs } from './BackupJobs.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseSchedule = zodParser(CalendarEventSchema);
const parseTb = decimalParser(0, 100_000, { unit: 'TB', emptyAs: 0 });
const formatTb = (n: number) => (n === 0 ? '' : String(n));
const parseRate = decimalParser(0.1, 50, { unit: '%' });
const LEVELS = [
  'last',
  'daily',
  'weekly',
  'monthly',
  'yearly',
] as const satisfies readonly (keyof Retention)[];

/** When PBS backups run, how long they are kept, and how big the datastore must be (v1.7 item 5). */
export function BackupPlanSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const t = useT();
  const b = t.wizard.backup;
  const g = t.wizard.guide;
  const { backup } = config;
  const span = retentionSpan(backup.retention);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const dates = useDateLocale();
  const counted = useMemo(
    () => backupGuests({ config, guests, servers }),
    [config, guests, servers],
  );
  const backupServer = useProject((s) => s.backupServer);
  const now = useMemo(
    () => datastoreNow({ config, servers }, backupServer),
    [config, servers, backupServer],
  );
  const byGuests = backup.dataTb === 0 && counted !== null && counted.dataTb > 0;
  const size = backupSize(config, counted?.dataTb);
  const data = backupDataTb(config, counted?.dataTb);
  const tb = (n: number) => {
    const digits = n < 1 ? 100 : n < 10 ? 10 : 1;
    return t.common.num(String(Math.round(n * digits) / digits));
  };

  return (
    <>
      <FormSection
        id="retention"
        title={g.titles.retention}
        question={g.questions.retention}
        terms={['retention']}
      >
        {backup.jobs?.length ? (
          <BackupJobs jobs={backup.jobs} />
        ) : (
          <Field label={b.schedule} hint={b.scheduleHint} field="backup.schedule">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={backup.schedule}
                parse={parseSchedule}
                onCommit={(schedule) => update({ schedule })}
                placeholder="21:00"
                className="max-w-48"
                mono
              />
            )}
          </Field>
        )}
        <div data-field="backup.retention" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{b.retention}</h3>
          <div className="flex flex-wrap gap-4">
            {LEVELS.map((k) => (
              <Field key={k} label={b.keep[k]}>
                {(id) => (
                  <NumberStepper
                    id={id}
                    value={backup.retention[k]}
                    min={0}
                    max={999}
                    onChange={(n) => update({ retention: { ...backup.retention, [k]: n } })}
                  />
                )}
              </Field>
            ))}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {span.points === 0 ? b.keepAll : b.span(span.points, span.days, span.most)}
          </p>
        </div>
      </FormSection>

      <FormSection
        id="datastore"
        title={g.titles.datastore}
        question={g.questions.datastore}
        terms={['garbageCollection']}
      >
        <div className="flex flex-wrap gap-4">
          <Field
            label={b.dataTb}
            hint={counted?.dataTb ? b.dataTbGuests : b.dataTbHint}
            field="backup.dataTb"
            className="w-48"
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={backup.dataTb}
                parse={parseTb}
                format={formatTb}
                onCommit={(dataTb) => update({ dataTb })}
                placeholder={backup.dataTb > 0 || data === null ? '' : t.common.num(String(data))}
                mono
              />
            )}
          </Field>
          <Field
            label={b.changeRate}
            hint={b.changeRateHint}
            field="backup.changeRatePct"
            className="w-48"
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={backup.changeRatePct}
                parse={parseRate}
                onCommit={(changeRatePct) => update({ changeRatePct })}
                mono
              />
            )}
          </Field>
          <Field
            label={b.pbsDiskTb}
            hint={b.pbsDiskTbHint}
            field="backup.pbsDiskTb"
            className="w-48"
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={backup.pbsDiskTb}
                parse={parseTb}
                format={formatTb}
                onCommit={(pbsDiskTb) => update({ pbsDiskTb })}
                mono
              />
            )}
          </Field>
        </div>
        <div
          role="status"
          className="rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-800 dark:bg-slate-900"
        >
          {now && (
            <p className="mb-2 font-medium">
              {b.inUse(
                tb(now.usedTb),
                tb(now.totalTb),
                Math.round((now.usedTb / now.totalTb) * 100),
                new Date(now.at).toLocaleDateString(dates),
              )}
            </p>
          )}
          {byGuests && (
            <p className="mb-2 text-slate-600 dark:text-slate-400">
              {b.fromGuests(counted.count, tb(counted.diskTb))}{' '}
              {counted.measured ? b.guestsUsed(tb(counted.dataTb)) : b.guestsFull}{' '}
              {counted.left > 0 && b.guestsLeft(counted.left)}
            </p>
          )}
          {size ? (
            <>
              <p className="font-medium">
                {now
                  ? b.estimateMost(tb(size.diskTb))
                  : b.estimate(tb(size.usualTb), tb(size.diskTb))}
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                {b.estimateDetail(
                  tb(size.storedTb),
                  tb(size.dataTb),
                  t.common.num(String(size.changeRatePct)),
                  span.points,
                )}
              </p>
            </>
          ) : (
            <p className="text-slate-600 dark:text-slate-400">
              {data === null ? b.estimateNoData : b.keepAll}
            </p>
          )}
        </div>
      </FormSection>
    </>
  );
}

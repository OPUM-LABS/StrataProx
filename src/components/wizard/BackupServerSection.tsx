import { CircleCheck, CircleHelp, Plug, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { keepText } from '../../engine/backupJobs.ts';
import {
  alsoDeletes,
  daysToFull,
  dedupOf,
  growthOf,
  ownDatastore,
  serverSettings,
} from '../../engine/backupServerView.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { openQuestions } from '../../engine/confirm.ts';
import { inDays } from '../../engine/forecast.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { goToPart } from '../../lib/places.ts';
import { hasService } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import type { BackupServerFacts } from '../../model/backupFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { useInto } from '../service/useInto.ts';
import { useReading } from '../service/useReading.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const head = 'py-1.5 pr-3 font-medium';
const line = 'border-b border-slate-200 last:border-0 dark:border-slate-800';

/**
 * The backup server of a cluster that runs: whether StrataProx reads it, how full it gets, how its
 * jobs ended, and what it has set otherwise than the design. A planned one has nothing to say yet.
 */
export function BackupServerSection() {
  const canEdit = useMayEdit();
  const t = useT();
  const s = t.wizard.backup.server;
  const facts = useProject((x) => x.backupServer);
  const there = useProject(
    (x) => x.config.meta.running === true || Object.keys(x.servers).length > 0,
  );
  const { known, backup } = useReading(useInto());
  if (!facts && !there) return null;
  return (
    <FormSection
      id="backup-server"
      terms={['pbs', 'retention', 'garbageCollection']}
      title={s.title}
      question={s.question}
    >
      {facts && backup?.outdated && (
        <p className="text-sm text-amber-800 dark:text-amber-300">
          {t.service.reads.outdated}{' '}
          <button
            type="button"
            onClick={() => goToPart('connected-servers')}
            className="cursor-pointer font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            {t.service.reads.toConnection}
          </button>
        </p>
      )}
      {facts ? (
        <Told facts={facts} />
      ) : (
        <>
          <p className="text-sm">{s.why}</p>
          {!hasService ? (
            <p className={muted}>{s.byHand}</p>
          ) : backup ? (
            <ReadLine into="state" primary />
          ) : (
            known &&
            canEdit && (
              <Button
                variant="primary"
                className="w-fit"
                icon={<Plug className="h-4 w-4" aria-hidden />}
                onClick={() => goToPart('connected-servers')}
              >
                {s.connect}
              </Button>
            )
          )}
        </>
      )}
    </FormSection>
  );
}

function Told({ facts: b }: { facts: BackupServerFacts }) {
  const canEdit = useMayEdit();
  const t = useT();
  const s = t.wizard.backup.server;
  const locale = useLocale();
  const dates = useDateLocale();
  const config = useProject((x) => x.config);
  const take = useProject((x) => x.takeServerSettings);
  const own = ownDatastore(config, b);
  const size = (bytes: number) => t.common.num(formatTb(bytes / 1e12));
  const others = b.datastores.filter((d) => d !== own);
  const dedup = own && dedupOf(own);
  const full = own ? daysToFull(own, b.collectedAt) : null;
  const grows = own && growthOf(own, b.collectedAt);
  const stats = own &&
    !own.failed && [
      {
        label: s.used,
        value: `${Math.round((own.usedBytes / Math.max(1, own.totalBytes)) * 100)} %`,
        sub: s.usedOf(size(own.usedBytes), size(own.totalBytes)),
      },
      {
        label: s.dedup,
        value: dedup ? `${t.common.num(dedup.toFixed(1))} ×` : '–',
        sub: dedup ? s.dedupSaves(size(own.indexBytes!), size(own.diskBytes!)) : s.dedupLater,
      },
      {
        label: s.growth,
        value: grows ? size(grows) : full === 'never' ? s.none : '–',
        sub: grows ? s.perDay : full === 'never' ? s.steady : s.later,
      },
      {
        label: s.full,
        value: typeof full === 'number' ? inDays(full, locale) : full === 'never' ? s.never : '–',
        sub: typeof full === 'number' ? s.fullBasis : full === 'never' ? s.steady : s.later,
      },
    ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <p className="text-sm">
          <span className="font-medium">{b.host}</span>
          {b.version && ` · Proxmox Backup Server ${b.version}`}
          <span className={`block ${muted}`}>
            {s.readAt(new Date(b.collectedAt).toLocaleString(dates))}
          </span>
        </p>
      </div>
      {!own && b.datastores.length > 0 && (
        <Field label={s.which} hint={s.whichHint}>
          {(id, hint) => (
            <select
              id={id}
              aria-describedby={hint}
              value=""
              disabled={!canEdit}
              onChange={(e) => take({ datastore: e.target.value })}
              className={`${inputClass} max-w-96`}
            >
              <option value="" disabled>
                {s.choose}
              </option>
              {b.datastores.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name} · {s.usedOf(size(d.usedBytes), size(d.totalBytes))}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {own?.failed && (
        <p className="text-sm text-red-700 dark:text-red-400">{s.storeFailed(own.name)}</p>
      )}
      {stats && (
        <div>
          <p className={muted}>{s.store(own.name)}</p>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
            {stats.map((x) => (
              <div key={x.label}>
                <dt className={muted}>{x.label}</dt>
                <dd className="font-mono text-base font-medium">{x.value}</dd>
                <dd className={muted}>{x.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {own && others.length > 0 && (
        <p className={muted}>
          {s.others}{' '}
          {others
            .map((d) => `${d.name} (${s.usedOf(size(d.usedBytes), size(d.totalBytes))})`)
            .join(', ')}
        </p>
      )}
      {own && !own.failed && <Differences facts={b} />}
      <Jobs facts={b} />
    </>
  );
}

/** What the server has set, where the design says something else or nobody has said it yet. */
function Differences({ facts }: { facts: BackupServerFacts }) {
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
    return (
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
        <div className="overflow-x-auto">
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

function Jobs({ facts: b }: { facts: BackupServerFacts }) {
  const t = useT();
  const s = t.wizard.backup.server;
  const locale = useLocale();
  const dates = useDateLocale();
  const jobs = b.jobs.filter((j) => j.schedule !== '' || j.end !== null || j.kind === 'gc');
  // Proxmox VE deletes too, by its own jobs: then the shorter of both is what counts.
  const own = alsoDeletes(useProject((x) => x.config));
  const prune = jobs.find((j) => j.kind === 'prune' && j.keep)?.keep;
  if (jobs.length === 0) return <p className="text-sm">{s.noJobs}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="mb-1 text-left text-sm font-medium">{s.jobs}</caption>
        <thead className={muted}>
          <tr className={line}>
            {s.jobsHead.map((h) => (
              <th key={h} scope="col" className={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={`${j.kind}/${j.id}`} className={line}>
              <th scope="row" className={`${head} align-top`}>
                {j.kind === 'sync'
                  ? !j.remote
                    ? s.kinds.local
                    : j.push === false
                      ? s.kinds.fetch
                      : s.kinds.send
                  : s.kinds[j.kind]}
                {j.keep && (
                  <span className={`block font-normal ${muted}`}>{keepText(j.keep, locale)}</span>
                )}
              </th>
              <td className="py-1.5 pr-3 align-top">
                {j.store}
                {j.part && <span className={`block ${muted}`}>{s.part}</span>}
              </td>
              <td
                className={`py-1.5 pr-3 align-top ${j.schedule ? 'font-mono text-xs leading-5' : 'text-amber-800 dark:text-amber-300'}`}
              >
                {j.schedule || s.notPlanned}
              </td>
              <td className="py-1.5 align-top">
                <span className="flex items-start gap-1.5">
                  {j.ok === null ? (
                    <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                  ) : j.ok ? (
                    <CircleCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-hidden
                    />
                  ) : (
                    <TriangleAlert
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400"
                      aria-hidden
                    />
                  )}
                  <span>
                    {j.end === null ? s.neverRan : j.ok === false ? s.failed : s.well}
                    {j.end !== null && (
                      <span className={`block ${muted}`}>
                        {new Date(j.end * 1000).toLocaleString(dates)}
                      </span>
                    )}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {own && prune && keepText(own, locale) !== keepText(prune, locale) && (
        <p className="mt-2 max-w-prose border-l-4 border-amber-500 pl-3 text-sm">
          {s.twoRules(keepText(own, locale), keepText(prune, locale))}
        </p>
      )}
    </div>
  );
}

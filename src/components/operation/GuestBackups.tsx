import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { guestBackups } from '../../engine/backupServerView.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { needsBackup, type GuestCover } from '../../engine/guestCover.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useShown } from '../../store/asItRuns.ts';
import { useProject } from '../../store/projectStore.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { Banner } from '../ui/Banner.tsx';
import { lastFinished } from '../../model/schema.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { BackupNow } from './BackupNow.tsx';
import { CoverGuests } from './CoverGuests.tsx';
import { useGuestCover } from './useGuestCover.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const RED = 'font-medium text-red-700 dark:text-red-400';
const YELLOW = 'font-medium text-amber-800 dark:text-amber-300';
const row = 'border-b border-slate-200 last:border-0 dark:border-slate-800';
/** So many of those that are well are shown at first. */
const FIRST = 8;

/** Every VM and container with its backup in one table, whoever would be lost first. */
export function GuestBackups({
  guest,
}: {
  /** The one somebody came for. */ guest?: number | undefined;
}) {
  const t = useT();
  const s = t.wizard.backup.stored;
  const { config, servers } = useShown(true);
  const guests = useProject((x) => x.guests);
  const cover = useGuestCover();
  const stale = useProject((x) => {
    // A disk or a server that was replaced has changed no job.
    const last = lastFinished((x.history ?? []).filter((h) => !h.replaced));
    const at = Math.max(0, ...Object.values(currentReads(x.servers)).map((f) => Date.parse(f.collectedAt) || 0)); // prettier-ignore
    return last && at > 0 && Date.parse(last.finishedAt) > at ? last.name : null;
  });
  const [all, setAll] = useState(false);
  const gone = useMemo(
    () => (guestBackups(config, guests, servers) ?? []).filter((r) => r.gone),
    [config, guests, servers],
  );
  if (!cover && gone.length === 0) return null;
  const list = cover ?? [];
  const bad = list.filter(needsBackup);
  const first = Math.max(FIRST, bad.length);
  const several = new Set(list.flatMap((c) => c.newest?.storage ?? [])).size > 1;
  const pbs = list.some((c) => c.newest?.type === 'pbs');
  const sized = list.some((c) => c.newest?.bytes !== undefined);
  const uncovered = list.filter((c) => c.job === false).map((c) => c.guest);
  const heads = [s.guest, s.job, s.newest, ...(pbs ? [s.checked] : []), ...(several ? [s.storage] : [])]; // prettier-ignore
  const known = list.some((c) => c.worth !== 'unknown');
  return (
    <FormSection id="guest-backups" title={s.title} question={s.question}>
      {list.length > 0 && known && (
        <p className="flex items-center gap-2 text-sm font-medium">
          {bad.length > 0 ? (
            <TriangleAlert
              className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400"
              aria-hidden
            />
          ) : (
            <CircleCheck
              className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
              aria-hidden
            />
          )}
          {s.sum(list.length - bad.length, list.length)}
        </p>
      )}
      {!known && list.length > 0 && <p className="text-sm">{s.notTold}</p>}
      {list.length > 0 && (
        <PhoneTable>
          <table className="w-full text-left text-sm">
            <thead className={muted}>
              <tr className={row}>
                {heads.map((h) => (
                  <Head key={h}>{h}</Head>
                ))}
                <Head right>{s.count}</Head>
                {sized && <Head right>{s.size}</Head>}
              </tr>
            </thead>
            <tbody>
              {(all ? list : list.slice(0, first)).map((c) => (
                <Row key={c.guest.id} c={c} pbs={pbs} several={several} sized={sized} />
              ))}
            </tbody>
          </table>
        </PhoneTable>
      )}
      {list.length > first && (
        <Button className="w-fit" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? s.fewer : s.showAll(list.length)}
        </Button>
      )}
      {sized && pbs && <p className={muted}>{s.dedupNote}</p>}
      {uncovered.length > 0 &&
        (stale ? (
          // The job may have them since: what the servers told is from before the change.
          <Banner tone="warning" title={t.output.operation.readBefore(stale)}>
            <p>{s.cover.readFirst}</p>
            <ReadLine primary />
          </Banner>
        ) : (
          <CoverGuests guests={uncovered} />
        ))}
      <BackupNow cover={list} guest={guest} />
      {gone.length > 0 && (
        <Fold id="gone-backups" title={s.goneTitle(gone.length)} text={s.goneText}>
          <Gone rows={gone} />
        </Fold>
      )}
    </FormSection>
  );
}

function Head({ children, right = false }: { children: ReactNode; right?: boolean }) {
  return (
    <th scope="col" className={`py-1.5 pr-4 font-medium ${right ? 'text-right' : ''}`}>
      {children}
    </th>
  );
}

function Row({
  c,
  pbs,
  several,
  sized,
}: {
  c: GuestCover;
  pbs: boolean;
  several: boolean;
  sized: boolean;
}) {
  const t = useT();
  const s = t.wizard.backup.stored;
  const dates = useDateLocale();
  const { guest: g, newest: b } = c;
  const aged = c.worth === 'old' ? RED : c.worth === 'late' ? YELLOW : null;
  return (
    <tr className={`align-top ${row}`}>
      <th scope="row" className="py-1.5 pr-4 font-medium">
        <a
          href={toHash({ view: 'guests', guest: g.id })}
          className="text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {g.name || g.id}
        </a>{' '}
        <span className={`font-normal ${muted}`}>{g.id}</span>
      </th>
      <td className={`py-1.5 pr-4 ${c.job === false ? RED : ''}`}>
        {c.job === null ? '–' : c.job ? s.yes : s.noJob}
        {c.job && c.without.length > 0 && (
          <span className={`block text-xs ${YELLOW}`}>{s.withoutDisks(c.without.join(', '))}</span>
        )}
      </td>
      <td className="py-1.5 pr-4">
        {b ? (
          <>
            {new Date(b.newest * 1000).toLocaleDateString(dates, { dateStyle: 'medium' })}
            {c.missed && !aged && <span className={`block text-xs ${RED}`}>{s.missed}</span>}
            {aged && <span className={`block text-xs ${aged}`}>{s.daysOld(c.days ?? 0)}</span>}
          </>
        ) : c.worth === 'none' ? (
          <span className={RED}>{s.none}</span>
        ) : (
          '–'
        )}
      </td>
      {pbs && (
        <td className={`py-1.5 pr-4 ${b?.verified === false ? RED : ''}`}>
          {!b || (b.verified === null && b.type !== 'pbs')
            ? '–'
            : b.verified === null
              ? s.notYet
              : b.verified
                ? s.sound
                : s.damaged}
        </td>
      )}
      {several && <td className="py-1.5 pr-4">{b?.storage ?? '–'}</td>}
      <td className="py-1.5 pr-4 text-right font-mono tabular-nums">{b?.count ?? '–'}</td>
      {sized && (
        <td className="py-1.5 pr-4 text-right font-mono whitespace-nowrap tabular-nums">
          {b?.bytes === undefined ? '–' : t.common.num(formatTb(b.bytes / 2 ** 30 / 1000))}
        </td>
      )}
    </tr>
  );
}

/** What still takes space of those that are on no server any more. */
function Gone({ rows }: { rows: NonNullable<ReturnType<typeof guestBackups>> }) {
  const t = useT();
  const s = t.wizard.backup.stored;
  const dates = useDateLocale();
  return (
    <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
      {rows.map((r) => (
        <li key={`${r.storage}/${r.id}`} className="flex flex-wrap justify-between gap-x-4 py-1.5">
          <span>
            {r.name || s.unknown} <span className={muted}>{r.id}</span>
          </span>
          <span className="text-slate-600 tabular-nums dark:text-slate-400">
            {[
              s.copies(r.count),
              r.bytes !== null && t.common.num(formatTb(r.bytes / 2 ** 30 / 1000)),
              new Date(r.newest * 1000).toLocaleDateString(dates, { dateStyle: 'medium' }),
              r.storage,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );
}

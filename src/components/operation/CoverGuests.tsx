import type { Guest } from '../../model/guests.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { coverCommand, coverWay, type Uncovered } from '../../engine/coverGuests.ts';
import { guestDiskGb } from '../../engine/guestList.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { anyServer } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { MayRun, RunStep } from '../guided/RunStep.tsx';
import { RoundJobContext, useRoundJob } from '../guided/roundJob.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Commands } from '../ui/Commands.tsx';

/** Who does not fit beside the others, the largest first; the disks as if they were full. */
function tooLarge(guests: readonly Uncovered[], project: readonly Guest[], free: number | null) {
  const out = new Set<number>();
  if (free === null) return out;
  const bytes = (id: number) => {
    const g = project.find((x) => x.id === id);
    return g ? guestDiskGb(g) * 2 ** 30 : 0;
  };
  let sum = guests.reduce((n, g) => n + bytes(g.id), 0);
  for (const g of guests.toSorted((a, b) => bytes(b.id) - bytes(a.id))) {
    if (sum <= free) break;
    out.add(g.id);
    sum -= bytes(g.id);
  }
  return out;
}

/** Guests no backup job includes: which of them get into one, and the button or command for it. */
export function CoverGuests({ guests }: { guests: readonly Uncovered[] }) {
  const all = useT();
  const t = all.wizard.backup.stored.cover;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const covered = useProject((s) => s.coverGuests);
  const project = useProject((s) => s.guests);
  const runs = useMemo(
    () => runningState({ config, servers, change, asRuns }).config,
    [config, servers, change, asRuns],
  );
  const way = useMemo(() => coverWay({ config: runs, servers }), [runs, servers]);
  // Kept while the page is open, also when something did not go through.
  const [own, setLeft] = useState<ReadonlySet<number> | null>(null);
  /** Those the step was begun with. */
  const [sent, setSent] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const jobs = useRoundJob(
    ['backups'],
    () => {
      if (way && sent.length > 0) covered(way, sent);
      setDone(true);
    },
    (job) => job.step === 'cover',
  );
  /** Bytes free where the job keeps its backups, as read; null = no read tells. */
  const free = useMemo(() => {
    const s = Object.values(currentReads(servers)).flatMap((f) => f.live.storageStatus ?? []).find((x) => x.id === way?.job.storage && x.totalBytes); // prettier-ignore
    return s ? s.totalBytes! - (s.usedBytes ?? 0) : null;
  }, [servers, way]);
  // The largest stay out until the others fit: a full store would end the backups of everybody.
  const large = tooLarge(guests, project, free);
  const left = own ?? large;
  const chosen = guests.filter((g) => !left.has(g.id)).map((g) => g.id);
  const host = anyServer(runs, servers);
  /** Of the disks of those chosen; Proxmox VE counts a GB as 2^30 bytes, a storage as 10^9. */
  const gb = project
    .filter((g) => chosen.includes(g.id))
    .reduce((sum, g) => sum + guestDiskGb(g), 0);
  return (
    <section className="flex flex-col gap-2 rounded-sm border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-start gap-2 text-sm font-semibold">
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400"
          aria-hidden
        />
        {t.title(guests.length)}
      </h3>
      {/* Once a read knows them in the job, those that are left stand here again. */}
      {done && guests.some((g) => sent.includes(g.id)) ? (
        <>
          <p className="text-sm">{t.done}</p>
          <ReadLine primary />
        </>
      ) : !way || !host ? (
        <p className="text-sm">{t.none}</p>
      ) : (
        <>
          <fieldset className="text-sm" disabled={jobs.job?.result === null}>
            <legend className="mb-1">{t.which}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {guests.map((g) => (
                <label key={g.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-accent-500"
                    checked={!left.has(g.id)}
                    onChange={(e) => {
                      const next = new Set(left);
                      if (e.target.checked) next.delete(g.id);
                      else next.add(g.id);
                      setLeft(next);
                    }}
                  />
                  {g.name ? `${g.name} (${g.id})` : g.id}
                  {large.has(g.id) && left.has(g.id) && free !== null && (
                    <span className="text-slate-600 dark:text-slate-400">
                      {t.tooLarge(all.common.num(formatTb(free / 1e12)))}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {way.way === 'add'
              ? t.add(way.job.id!, way.job.schedule, way.job.storage, way.job.guests.length)
              : t.make(way.job.schedule, way.job.storage)}
          </p>
          {gb > 0 && (
            <p className="text-sm font-medium">
              {t.room(
                `${all.common.num(formatTb((gb * 2 ** 30) / 1e12))} (${all.common.num(String(gb))} GB, ${t.asCounted})`,
                way.job.storage,
              )}{' '}
              {free === null
                ? t.look
                : (gb * 2 ** 30 > free ? t.tooSmall : t.fits)(
                    all.common.num(formatTb(free / 1e12)),
                  )}
            </p>
          )}
          {chosen.length > 0 && (
            <RoundJobContext value={jobs}>
              <MayRun />
              <RunStep
                kind="backups"
                step="cover"
                node={host.node}
                host={host.host}
                guests={chosen}
                byHand={t.byHand}
                onStart={() => setSent(chosen)}
              >
                <Commands text={coverCommand(way, chosen)} />
              </RunStep>
            </RoundJobContext>
          )}
        </>
      )}
    </section>
  );
}

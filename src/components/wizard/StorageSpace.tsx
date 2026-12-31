import { useMemo } from 'react';
import {
  CEPH_FULL,
  CEPH_NEARFULL,
  cephCapacity,
  formatTb,
  formatTib,
  limitExplanation,
  pct,
} from '../../engine/cephCapacity.ts';
import { spaceOf, TARGET_FILL } from '../../engine/storageCapacity.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import {
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../../model/extraStorage.ts';
import { poolRead } from '../../engine/storageFill.ts';
import { useProject } from '../../store/projectStore.ts';
import { More } from '../ui/Info.tsx';

/** What a storage offers and what is planned on it, for the bar and what stands behind it. */
function useSpace(p: PlanStorage) {
  const config = useProject((s) => s.config);
  const locale = useLocale();
  const t = useT();
  const reads = useProject((s) => s.servers);
  const running = useProject((s) => s.config.meta.running === true);
  const before = useProject((s) => s.change?.before);
  return useMemo(() => {
    const c = t.storage.capacity;
    const ceph = t.storage.ceph;
    const tb = (n: number) => t.common.num(formatTb(n));
    if (p.kind === 'ceph') {
      const cap = cephCapacity(config);
      return {
        usableTb: cap.usableTb,
        safeTb: cap.recommendedTb,
        plannedTb: cap.plannedTb,
        full: cap.usableTb * CEPH_NEARFULL,
        details: [
          `${ceph.raw}: ${tb(cap.rawTb)} (${cap.uniform ? ceph.rawUniform(cap.osdCount, tb(cap.osdSizeTb)) : ceph.rawMixed(cap.osdCount, cap.nodes)})`,
          `${ceph.usable}: ${tb(cap.usableTb)} (${ceph.usableSub(cap.size, t.common.num(formatTib(cap.usableTb)))})`,
          `${ceph.planAtMost}: ${tb(cap.recommendedTb)} (${pct(cap.safeRatio)})`,
          ceph.barScale(pct(cap.safeRatio), pct(CEPH_NEARFULL), pct(CEPH_FULL)),
        ],
        text: [
          limitExplanation(cap, locale),
          !cap.selfHealing && cap.nodes >= cap.size && ceph.noSelfHealing(cap.nodes, cap.size),
          cap.strandedTb > 0.01 && ceph.stranded(tb(cap.strandedTb)),
        ],
      };
    }
    const cap = spaceOf(config, p);
    if (!cap) return null;
    // Of one that is there, the server says how large it is and what is on it.
    // With other disks planned for it, what is there says nothing about how it will be.
    const had = before && spaceOf(before, planStorages(before).find((x) => x.id === p.id) ?? p);
    const same = !before || had?.usableTb === cap.usableTb;
    const read = running && same ? poolRead(reads, p.id) : null;
    if (read)
      return {
        ...{ usableTb: read.sizeTb, safeTb: read.sizeTb * TARGET_FILL, plannedTb: read.usedTb },
        ...{ full: read.sizeTb, details: [c.asRead], text: [cap.kind === 'zfs' && c.noteZfsFull] },
      };
    const { layout, place } = storageDetails(config, p);
    const servers = storageNodes(config, p).length;
    const zfs = cap.kind === 'zfs';
    return {
      usableTb: cap.usableTb,
      safeTb: cap.recommendedTb,
      plannedTb: cap.plannedTb,
      full: cap.usableTb,
      details: [
        ...(cap.rawTb !== null && cap.poolTb !== null
          ? [
              `${ceph.raw}: ${tb(cap.rawTb)} (${cap.mixed ? c.rawMixed(servers) : c.rawSub(servers, tb(cap.poolTb))})`,
            ]
          : []),
        `${ceph.usable}: ${tb(cap.usableTb)} (${cap.twoRooms ? c.usableTwoRooms : cap.replicated ? c.usableReplicated : c.usableAlone})`,
        `${ceph.planAtMost}: ${tb(cap.recommendedTb)} (${pct(TARGET_FILL)})`,
      ],
      text: [
        cap.twoRooms && c.noteTwoRooms,
        cap.replicated && c.noteReplica,
        zfs && place === 'own' && layout !== 'mirror' && c.noteRaidz,
        zfs && place === 'system' && c.noteSystem,
        c.noteReserve,
        zfs && c.noteZfsFull,
      ],
    };
  }, [config, p, locale, t, running, reads, before]);
}

/** The space of a storage as one bar: planned data in it, and where its reserve begins. */
export function StorageSpace({ p }: { p: PlanStorage }) {
  const space = useSpace(p);
  const t = useT();
  const l = t.storage.list;
  const tb = (n: number) => t.common.num(formatTb(n));
  if (!space || space.usableTb <= 0)
    return <p className="text-sm text-slate-600 dark:text-slate-400">{l.sizeOpen}</p>;
  const { usableTb, safeTb, plannedTb, full } = space;
  const state =
    plannedTb === null || plannedTb <= safeTb ? 'ok' : plannedTb > full ? 'full' : 'over';
  const width = (n: number) => `${Math.min(100, (n / usableTb) * 100).toFixed(1)}%`;
  const FILL = { ok: 'bg-emerald-600', over: 'bg-amber-500', full: 'bg-red-600' };
  return (
    <div className="flex flex-col gap-1.5">
      {/* The numbers below say the same. */}
      <div
        aria-hidden
        className="relative h-3 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700"
      >
        {plannedTb !== null && (
          <div
            className={`absolute inset-y-0 left-0 ${FILL[state]}`}
            style={{ width: width(plannedTb) }}
          />
        )}
        <div
          className="absolute inset-y-0 right-0 border-l border-slate-600 bg-slate-500/25 dark:border-slate-300"
          style={{ left: width(safeTb) }}
        />
      </div>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
        <span
          className={
            state === 'ok'
              ? ''
              : `font-medium ${state === 'full' ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}`
          }
        >
          {plannedTb === null
            ? l.usable(tb(usableTb))
            : l.planned(tb(plannedTb), tb(usableTb), state)}
        </span>
        <span className="text-slate-600 dark:text-slate-400">{l.atMost(tb(safeTb))}</span>
        <More>
          {space.details.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
          <span className="mt-1.5 block">{space.text.filter(Boolean).join(' ')}</span>
        </More>
      </p>
    </div>
  );
}

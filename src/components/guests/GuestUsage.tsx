// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { guestSpace } from '../../engine/guestSpace.ts';
import { offNow } from '../../engine/serverState.ts';
import {
  computeSizing,
  formatGb,
  RAM_TIGHT,
  VCPU_HIGH,
  VCPU_NOTE,
} from '../../engine/computeSizing.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { liveCluster } from '../../engine/liveCluster.ts';
import { guestsWithoutRoom } from '../../engine/guestRoom.ts';
import { goToField } from '../../lib/focusField.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { GuestSizes } from './GuestSizes.tsx';
import { useGuestLoad } from './useGuestLoad.ts';

type Tone = 'good' | 'tight' | 'full';
const FILL: Record<Tone, string> = {
  good: 'bg-emerald-600 dark:bg-emerald-500',
  tight: 'bg-amber-500',
  full: 'bg-red-600 dark:bg-red-500',
};
const TEXT: Record<Tone, string> = {
  good: 'text-emerald-800 dark:text-emerald-300',
  tight: 'text-amber-800 dark:text-amber-300',
  full: 'text-red-700 dark:text-red-400',
};
const toneOf = (share: number, tight: number, full = 1): Tone =>
  share > full ? 'full' : share > tight ? 'tight' : 'good';

/** How much of the servers the guests take, also with one server down. */
export function GuestUsage() {
  const t = useT();
  const u = t.guests.usage;
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  /** How full it may get, by the cluster as it is: disks of an open change are not in yet. */
  const runs = useProject((s) => s.change?.before ?? s.config);
  const updateCompute = useProject((s) => s.updateCompute);
  const { load, run, readAt } = useGuestLoad();
  const num = t.common.num;
  const { compute } = config.cluster;
  // The guests themselves, whatever number the design counts with.
  const s = computeSizing({
    ...config,
    cluster: {
      ...config.cluster,
      compute: { ...compute, plannedVcpu: load.cores, plannedRamGb: load.memoryGb },
    },
  });
  const { vcpus } = s.guestRoom;
  const space = useMemo(() => guestSpace(runs, guests, servers, moves), [runs, guests, servers, moves]); // prettier-ignore
  const real = space?.from === 'servers' ? space : null;
  const noRoom = guestsWithoutRoom(guests, config, liveCluster(servers, config.cluster.nodeCount));
  const follows = compute.loadFrom === 'guests';
  const own = compute.plannedRamGb > 0 || compute.plannedVcpu > 0;
  const differs =
    compute.plannedVcpu !== load.cores || compute.plannedRamGb !== Math.round(load.memoryGb);
  const off = [...offNow(servers)];
  const down = off.length > 0 ? u.downNow(off.join(', ')) : u.oneDown;
  const bars = [
    s.guestRoom.ramGb !== null && {
      name: u.ram,
      used: num(formatGb(load.memoryGb)),
      of: num(formatGb(s.guestRoom.ramGb)),
      share: s.guestRoom.ramGb > 0 ? load.memoryGb / s.guestRoom.ramGb : Infinity,
      tight: RAM_TIGHT,
      note: s.ha ? down : '',
    },
    // Cores can be shared: more than the usual share gets slow, but still runs.
    vcpus !== null && {
      name: u.cpu,
      used: u.vcpus(load.cores),
      of: u.vcpus(vcpus),
      share: load.cores / vcpus,
      tight: 1,
      full: VCPU_HIGH / VCPU_NOTE,
      note: [u.perCore(VCPU_NOTE), s.ha && down].filter(Boolean).join(' · '),
    },
    // What is on the storage tells more than the disks of the guests, which are never quite known.
    real && {
      name: u.disk,
      used: u.realFull(real.id, Math.round((real.usedTb / real.totalTb) * 100)),
      of: '',
      more: real.comesTb > 0 ? u.realComes(num(formatTb(real.comesTb)), num(formatTb(real.promisedTb))) : '', // prettier-ignore
      // With what is planned to come: it has to fit as well.
      share: (real.usedTb + real.comesTb) / real.limitTb,
      tight: 0.9,
      note: u.realLimit(Math.round((real.limitTb / real.totalTb) * 100)),
      // The number the servers show as well, not its share of the limit; with what comes, that too.
      shown: Math.round(((real.usedTb + real.comesTb) / real.totalTb) * 100),
    },
    !real &&
      space && {
        name: u.disk,
        used: num(formatTb(space.usedTb + space.comesTb)),
        // One number to go by: what it should be filled to, not all there is.
        of: num(formatTb(space.limitTb)),
        share: (space.usedTb + space.comesTb) / space.limitTb,
        tight: 0.9,
        note: [
          space.fits === 'well' &&
            u.diskFree(num(formatTb(space.limitTb - space.usedTb - space.comesTb))),
          u.diskOf(num(formatTb(space.totalTb))),
        ]
          .filter(Boolean)
          .join(' · '),
      },
  ].filter((b) => b !== null && b !== false);
  return (
    <FormSection
      id="guests-usage"
      title={u.title}
      description={
        run
          ? readAt
            ? u.running(
                new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
              )
            : u.unread
          : u.planning
      }
    >
      {noRoom.length > 0 && (
        <p className="text-sm font-medium text-red-700 dark:text-red-400">
          {u.noRoom(noRoom.map((x) => x.guest.name).join(', '))}
        </p>
      )}
      {bars.length > 0 && (
        <ul className="flex flex-col gap-3.5">
          {bars.map((b) => {
            const tone = toneOf(b.share, b.tight, b.full);
            const percent = Number.isFinite(b.share) ? Math.round(b.share * 100) : 999;
            return (
              <li key={b.name}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                  <span className="font-medium">{b.name}</span>
                  <span className={`font-medium ${TEXT[tone]}`}>
                    {tone === 'full' && 'shown' in b
                      ? u.tooFull
                      : tone === 'full'
                        ? b.full
                          ? u.overloaded
                          : u.full
                        : tone === 'tight'
                          ? u.tight
                          : u.good}{' '}
                    · {'shown' in b ? b.shown : percent > 999 ? '> 999' : percent} %
                  </span>
                </div>
                <div
                  className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                  aria-hidden
                >
                  <div
                    className={`h-full rounded-full ${FILL[tone]}`}
                    style={{ width: `${Math.min(100, percent)}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {[b.of ? u.of(b.used, b.of) : b.used, 'more' in b && b.more, b.note].filter(Boolean).join(' · ')}{/* prettier-ignore */}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {(s.guestRoom.ramGb === null || vcpus === null) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">{u.noHardware}</p>
          <Button onClick={() => goToField('cluster', 'cluster.compute.ramPerNodeGb')}>
            {u.toHardware}
          </Button>
        </div>
      )}
      {load.off.count > 0 && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {u.off(load.off.count, load.off.cores, num(formatGb(load.off.memoryGb)))}
        </p>
      )}
      {!follows && differs && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {own ? u.own(compute.plannedVcpu, num(formatGb(compute.plannedRamGb))) : u.notCounted}
          </p>
          <Button onClick={() => updateCompute({ loadFrom: 'guests' })}>{u.useGuests}</Button>
        </div>
      )}
      <GuestSizes />
    </FormSection>
  );
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { X } from 'lucide-react';
import { bootDisksOf } from '../../engine/bareDisks.ts';
import { installedRamGb } from '../../engine/collector.ts';
import { inventoryNicGroups, nicSummary } from '../../engine/inventory.ts';
import { diskOf } from '../../engine/realStorage.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { ServerDisk } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { Info } from '../ui/Info.tsx';
import { useDisksText } from '../wizard/useDisksText.ts';
import { RaidMark } from './RaidMark.tsx';
import { OUT, type PlacedMachine } from './useReadPlaces.ts';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/** A machine that reported, in the row of the server it becomes: what is in it, and which one it is. */
export function ReadMachine({
  placed: {
    machine: { facts, from },
    node,
    state,
  },
  names,
  onPlace,
  onForget,
}: {
  placed: PlacedMachine;
  names: readonly string[];
  onPlace: (node: number) => void;
  onForget: () => void;
}) {
  const T = useT();
  const m = T.bare.machines;
  const locale = useLocale();
  const disksText = useDisksText();
  const planned = useProject((s) => s.config.storage.bootDisk);
  const { hardware: h, cpu, memGib, disks } = facts;
  const name = [h.vendor, h.product].filter(Boolean).join(' ') || '–';
  const aria = [name, h.serial].filter(Boolean).join(' ');
  const boot = bootDisksOf(disks, planned);
  const data = disks.filter((d) => !boot.includes(d) && d.transport !== 'usb');
  const text = (list: ServerDisk[]) => disksText(list.map(diskOf));
  return (
    <div
      className={`rounded-sm border-l-4 px-3 py-2 text-sm ${
        state !== 'taken' && state !== 'out'
          ? 'border-accent-500 bg-orange-50 dark:bg-accent-500/10'
          : 'border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-950/40'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-semibold">{m.states[state]}</span>
        <label className="ml-auto inline-flex items-center gap-2 text-[13px]">
          {m.isServer}
          <select
            aria-label={m.becomes(aria)}
            value={node}
            onChange={(e) => onPlace(Number(e.target.value))}
            className="h-7 max-w-52 rounded-sm border border-slate-300 bg-white px-1.5 font-mono text-[13px] dark:border-slate-700 dark:bg-slate-950"
          >
            {names.map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
            <option value={OUT}>{m.leaveOut}</option>
          </select>
        </label>
        <button
          type="button"
          onClick={onForget}
          aria-label={m.forget(aria)}
          title={m.forget(aria)}
          className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {/* On a phone, which somebody holds in front of the server, one below the other. */}
      <div className="mt-1 grid gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="min-w-0">
          <p className="font-medium wrap-anywhere">{name}</p>
          <p className={`${muted} wrap-anywhere`}>
            <span className="font-mono">{h.serial || m.noSerial}</span>{' '}
            {h.serial && <Info of={aria}>{m.serialWhere}</Info>}
            {from && <span className="block">{m.from(from.cidr.split('/')[0]!)}</span>}
          </p>
        </div>
        <div className="min-w-0">
          <p>
            {cpu &&
              memGib !== null &&
              m.inside(cpu.sockets, cpu.coresPerSocket, installedRamGb(memGib))}{' '}
            {/* prettier-ignore */}
            {' · '}
            {nicSummary(inventoryNicGroups({ ...facts, disks: [] }), locale)}
          </p>
          <p className={muted}>
            {disks.length === 0
              ? m.noDisks
              : [m.boot(text(boot)), data.length > 0 && m.data(text(data))]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          {data.some((d) => d.used) && (
            <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
              {m.oldData(
                data
                  .filter((d) => d.used)
                  .map((d) => d.name)
                  .join(', '),
              )}
            </p>
          )}
          {facts.raid?.map((r) => (
            <span key={r.state} className="mt-1 block">
              <RaidMark raid={r} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

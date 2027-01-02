// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { PointerEvent as Press } from 'react';
import type { RackDevice } from '../../engine/rackPlan.ts';
import { deviceField } from './deviceField.ts';
import { DEVICE_ICON } from './deviceIcon.ts';

/** A device that stands in a room without a rack. */
export function DeviceChip({
  device: d,
  chosen,
  faded = false,
  onGrab,
  onChoose,
}: {
  device: Pick<RackDevice, 'key' | 'name' | 'kind'>;
  chosen: boolean;
  /** It is being dragged. */
  faded?: boolean;
  onGrab?: (e: Press<HTMLElement>) => void;
  onChoose: (detail: number) => void;
}) {
  const Icon = DEVICE_ICON[d.kind];
  return (
    <button
      type="button"
      data-device={d.key}
      data-field={deviceField(d.key)}
      aria-haspopup="dialog"
      aria-pressed={chosen}
      onPointerDown={onGrab}
      onClick={(e) => onChoose(e.detail)}
      className={`inline-flex w-fit max-w-full items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${onGrab ? 'cursor-grab' : 'cursor-pointer'} ${
        chosen
          ? 'border-accent-500 bg-accent-500/20'
          : 'border-slate-400 bg-slate-200 hover:border-accent-500 dark:border-slate-600 dark:bg-slate-800'
      } ${faded ? 'opacity-40' : ''}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">{d.name}</span>
    </button>
  );
}

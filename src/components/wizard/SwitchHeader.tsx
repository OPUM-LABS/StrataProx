// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, ArrowUp, Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import type { SwitchPlace } from '../../engine/rackPlan.ts';
import { deviceLabel } from '../../engine/deviceList.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { deviceName } from '../../model/naming.ts';
import { switchId, switchKey } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { DeviceNameInput } from './DeviceNameInput.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What a switch is called, to be changed right there, and where it stands. */
export function SwitchHeader({
  index,
  place,
  order,
}: {
  index: number;
  /** In a rack; null = in none. */
  place: SwitchPlace | null;
  /** All switches as they stand, by number. */
  order: readonly number[];
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const locale = useLocale();
  const s = useT().wizard.faces;
  const [open, setOpen] = useState(false);
  const key = switchKey(index);
  const label = deviceLabel(config, key, locale);
  const name = deviceName(config, key);
  const racked = config.racks !== undefined && config.racks.use !== 'none';
  const at = order.indexOf(index);
  const move = (by: number) => {
    const next = [...order];
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    change(
      (c) => ({
        ...c,
        network: { ...c.network, switch: { ...c.network.switch, order: next.map(switchId) } },
      }),
      true,
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {open ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        >
          <span className="text-sm font-semibold">{label}</span>
          <span className="w-52" ref={(el) => el?.querySelector('input')?.focus()}>
            <DeviceNameInput deviceKey={key} label={label} />
          </span>
          <Button type="submit" icon={<Check className="h-4 w-4" aria-hidden />}>
            {s.nameDone}
          </Button>
        </form>
      ) : (
        <h3 className="flex items-center gap-1.5 text-base font-semibold">
          <span className="wrap-anywhere">{name ?? label}</span>
          {name && <span className={`font-normal ${muted}`}>{label}</span>}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={s.rename(label)}
            title={s.rename(label)}
            className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
          </button>
        </h3>
      )}
      {racked ? (
        <span className={muted}>
          {place ? s.inRack(place.rack, place.unit) : s.notInRack}{' '}
          <button
            type="button"
            className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            onClick={() =>
              goToElement(toHash({ view: 'wizard', step: 'rooms' }), [
                `[data-device="${key}"]`,
                '[data-field="racks.use"]',
              ])
            }
          >
            {s.toRack}
          </button>
        </span>
      ) : (
        order.length > 1 && (
          <span className="flex">
            {([-1, 1] as const).map((by) => (
              <Button
                key={by}
                variant="ghost"
                className="px-1.5! py-1!"
                disabled={order[at + by] === undefined}
                aria-label={by < 0 ? s.higher(name ?? label) : s.lower(name ?? label)}
                title={by < 0 ? s.higher(name ?? label) : s.lower(name ?? label)}
                icon={
                  by < 0 ? (
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                  )
                }
                onClick={() => move(by)}
              />
            ))}
          </span>
        )
      )}
    </div>
  );
}

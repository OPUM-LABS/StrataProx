// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { NIC_SPEEDS, type NicSpeed, type SwitchPlug } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';

export interface PortKind {
  speed: NicSpeed;
  count: number;
}

/** How many ports of each speed there are, the slowest first: as a data sheet says it. */
export function PortKinds({
  of,
  kinds,
  max,
  each = max,
  onCount,
  onSpeed,
  onAdd,
  jack,
}: {
  /** What has them, for who only hears the page. */
  of: string;
  kinds: readonly PortKind[];
  /** Of all speeds together. */
  max: number;
  /** Of one speed. */
  each?: number;
  /** 0 = these ports go. */
  onCount: (speed: NicSpeed, count: number) => void;
  onSpeed: (from: NicSpeed, to: NicSpeed) => void;
  onAdd: (speed: NicSpeed) => void;
  /** Which sockets those with 10 GbE have: at that speed there are both. */
  jack?: {
    said: SwitchPlug | null;
    planned: SwitchPlug;
    onChange: (to: SwitchPlug | null) => void;
    /** Some have slots and some jacks: how many slots; 0 = all are alike. Missing = it cannot be said here. */
    slots?: number;
    onSlots?: (slots: number) => void;
  };
}) {
  const T = useT();
  const t = T.netStart.have;
  const label = (s: NicSpeed) => T.common.num(NIC_SPEED_LABEL[s]);
  const all = kinds.reduce((n, k) => n + k.count, 0);
  const free = NIC_SPEEDS.filter((s) => !kinds.some((k) => k.speed === s));
  // The usual one that is missing: 10 GbE beside 1 GbE, and the other way round.
  const next = (['10G', '1G', '25G'] as const).find((s) => free.includes(s)) ?? free[0];
  return (
    <div role="group" aria-label={t.portsOf(of)} className="flex flex-col gap-2">
      {kinds.map((k) => (
        <div key={k.speed} className="flex flex-wrap items-center gap-2">
          <NumberStepper
            late
            value={k.count}
            min={1}
            max={Math.min(each, max - all + k.count)}
            ariaLabel={t.portsAt(of, label(k.speed))}
            onChange={(n) => onCount(k.speed, n)}
          />
          <span aria-hidden>×</span>
          <span className="w-32 min-w-0">
            <select
              aria-label={t.speedOf(of, label(k.speed))}
              className={inputClass}
              value={k.speed}
              onChange={(e) => onSpeed(k.speed, e.target.value as NicSpeed)}
            >
              {NIC_SPEEDS.filter((s) => s === k.speed || free.includes(s)).map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </span>
          {kinds.length > 1 && (
            <Button
              variant="ghost"
              className="px-1.5! py-1.5!"
              aria-label={t.remove(of, label(k.speed))}
              title={t.remove(of, label(k.speed))}
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => onCount(k.speed, 0)}
            />
          )}
          {jack && k.speed === '10G' && (
            <span className="w-60 min-w-0">
              <select
                aria-label={t.jackOf(of)}
                className={inputClass}
                value={jack.slots ? 'both' : (jack.said ?? '')}
                onChange={(e) =>
                  e.target.value === 'both'
                    ? jack.onSlots!(Math.min(4, Math.floor(k.count / 2)))
                    : jack.onChange((e.target.value || null) as SwitchPlug | null)
                }
              >
                <option value="">{t.jackOpen(jack.planned === 'sfp' ? 'SFP+' : 'RJ45')}</option>
                <option value="rj45">{t.jacks.rj45}</option>
                <option value="sfp">{t.jacks.sfp}</option>
                {jack.onSlots && k.count > 1 && <option value="both">{t.jacks.both}</option>}
              </select>
            </span>
          )}
          {jack?.onSlots && k.speed === '10G' && !!jack.slots && (
            <span className="flex w-full items-center gap-2 text-sm">
              <NumberStepper
                late
                value={jack.slots}
                min={1}
                max={k.count - 1}
                ariaLabel={t.slotsOf(of)}
                onChange={jack.onSlots}
              />
              {t.ofThemSlots}
            </span>
          )}
        </div>
      ))}
      {next && kinds.length < 4 && all + 2 <= max && (
        <Button
          className="w-fit px-2! py-1! text-xs!"
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          onClick={() => onAdd(next)}
        >
          {t.more}
        </Button>
      )}
    </div>
  );
}

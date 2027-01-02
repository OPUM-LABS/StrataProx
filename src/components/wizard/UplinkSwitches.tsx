// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { switchWord } from '../../engine/switchNames.ts';
import { useId, type ReactNode } from 'react';
import { roomName, switchRoom } from '../../model/derive.ts';
import type { UplinkSwitch } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useT } from '../../i18n/index.ts';
import { networkSwitches, pairFrom, uplinkOf } from '../../model/switches.ts';
import { Field, inputClass } from '../ui/Field.tsx';

interface UplinkSwitchesProps {
  label: string;
  hint?: ReactNode;
  /** The field findings point at (the "both switches" setting). */
  field?: string;
  /** Cabled to both switches. */
  dual: boolean;
  /** The switch it hangs on now (0 = A), as the engine draws it. */
  current: number;
  /** Cabled to two: the one somebody picked them by; null = the first two. */
  pairStart: number | null;
  onChange: (next: { dual: boolean; pick: UplinkSwitch }) => void;
}

const LETTERS: UplinkSwitch[] = ['a', 'b'];

/**
 * Which switches a host or storage is cabled to: Switch A, Switch B or both, each with the
 * room it stands in. One always stays picked.
 */
export function UplinkSwitches({
  label,
  hint,
  field,
  dual,
  current,
  pairStart,
  onChange,
}: UplinkSwitchesProps) {
  const config = useProject((s) => s.config);
  const t = useT();
  const hintId = useId();
  const on = (i: number) => dual || current === i;
  const there = networkSwitches(config);
  if (there.length > 2) {
    // With more than two, a list says it better than one box for each.
    const letters = (way: readonly number[]) => way.map((i) => switchWord(config, i)).join(' + ');
    const pairs = there
      .map((i) => pairFrom(config, i))
      .filter((w, i, all) => all.findIndex((x) => x.toSorted().join() === w.toSorted().join()) === i); // prettier-ignore
    const ways = [...pairs, ...there.map((i) => [i])];
    const mine = dual ? pairFrom(config, pairStart ?? 0) : [current];
    const key = (way: readonly number[]) => way.toSorted().join();
    return (
      <Field label={label} hint={hint} {...(field && { field })}>
        {(id, describedBy) => (
          <select
            id={id}
            aria-describedby={describedBy}
            value={key(mine)}
            onChange={(e) => {
              const way = ways.find((w) => key(w) === e.target.value)!;
              onChange({ dual: way.length > 1, pick: uplinkOf(way[0]!) });
            }}
            className={`${inputClass} w-fit! max-w-full`}
          >
            {ways.map((way) => (
              <option key={key(way)} value={key(way)}>
                {t.wizard.uplinks.ways(letters(way), way.length)}
              </option>
            ))}
          </select>
        )}
      </Field>
    );
  }
  const toggle = (i: number) => {
    if (!on(i)) onChange({ dual: true, pick: LETTERS[current] ?? 'a' });
    else if (dual) onChange({ dual: false, pick: LETTERS[i === 0 ? 1 : 0]! });
  };
  return (
    <fieldset data-field={field} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
      </legend>
      <div
        role="group"
        aria-describedby={hint ? hintId : undefined}
        className="inline-flex w-fit flex-wrap divide-x divide-slate-300 overflow-hidden rounded-sm border border-slate-300 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-950"
      >
        {[0, 1].map((i) => {
          const checked = on(i);
          const text = t.wizard.uplinks.option(
            switchWord(config, i),
            t.wizard.cluster.sites.roomOption(roomName(config, switchRoom(config, i))),
          );
          return (
            <label key={i} className="relative cursor-pointer">
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(i)}
                className="peer sr-only"
              />
              <span
                className={`flex h-8 items-center px-3 text-sm whitespace-nowrap transition-colors peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-accent-500 ${
                  checked
                    ? 'bg-accent-500/14 font-medium text-slate-900 inset-ring inset-ring-accent-500 dark:text-slate-100'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                {text}
              </span>
            </label>
          );
        })}
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-slate-600 dark:text-slate-400">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

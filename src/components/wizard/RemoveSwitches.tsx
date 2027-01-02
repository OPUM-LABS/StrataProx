// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withWaysKept } from '../../engine/plugIn.ts';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deviceLabel } from '../../engine/deviceList.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { withName } from '../../model/naming.ts';
import { canGo, switchParts, withoutSwitches, type SwitchPart } from '../../model/switchEdit.ts';
import { allSwitches, switchKey } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';

/**
 * Before switches go that somebody has set up: which ones, and what is lost with each. `only` =
 * this one was meant; otherwise one can choose, as it need not be the last.
 */
export function RemoveSwitches({
  count,
  only,
  inUse,
  onClose,
}: {
  /** How many go. */
  count: number;
  only?: number;
  /** Ports with a cable, by switch. */
  inUse: ReadonlyMap<number, number>;
  onClose: () => void;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const locale = useLocale();
  const t = useT();
  const s = t.wizard.faces.going;
  const all = allSwitches(config);
  const list = only === undefined ? all : [only];
  const [chosen, setChosen] = useState<number[]>(only === undefined ? all.slice(-count) : [only]);
  const nameOf = (i: number) =>
    withName(config, deviceLabel(config, switchKey(i), locale), switchKey(i));
  const pick = (i: number) =>
    setChosen((now) =>
      count === 1 ? [i] : now.includes(i) ? now.filter((x) => x !== i) : [...now, i],
    );
  return (
    <FormWindow title={only === undefined ? s.which(count) : s.one(nameOf(only))} onClose={onClose}>
      <ul className="flex flex-col divide-y divide-slate-200 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
        {list.map((i) => {
          const parts = switchParts(config, i);
          // That one nobody has to have set: every design starts with it somewhere.
          const own = parts.filter((p) => p !== 'maintenance') as Exclude<
            SwitchPart,
            'maintenance'
          >[];
          const free = !canGo(config, i);
          const text = (
            <span className="min-w-0 text-sm">
              <span className="font-medium">{nameOf(i)}</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-400">
                {free
                  ? s.needed
                  : [
                      s.inUse(inUse.get(i) ?? 0),
                      parts.includes('maintenance') && s.maintenance,
                      own.length > 0 ? s.lost(own.map((p) => s.parts[p]).join(', ')) : s.nothing,
                    ]
                      .filter(Boolean)
                      .join(' ')}
              </span>
            </span>
          );
          return (
            <li key={i}>
              {only === undefined ? (
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
                  <input
                    type={count === 1 ? 'radio' : 'checkbox'}
                    name="switch-that-goes"
                    className="mt-0.5 h-4 w-4 accent-accent-600"
                    checked={chosen.includes(i)}
                    disabled={free}
                    onChange={() => pick(i)}
                  />
                  {text}
                </label>
              ) : (
                <div className="px-3 py-2.5">{text}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm">{s.after}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          disabled={chosen.length !== count}
          onClick={() => {
            change((c) => withWaysKept(c, withoutSwitches(c, chosen)));
            onClose();
          }}
        >
          {s.remove(
            [...chosen]
              .sort((a, b) => a - b)
              .map(nameOf)
              .join(', '),
          )}
        </Button>
        <Button onClick={onClose}>{s.keep}</Button>
      </div>
    </FormWindow>
  );
}

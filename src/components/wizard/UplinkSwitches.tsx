import { useId, type ReactNode } from 'react';
import { roomName, switchRoom } from '../../model/derive.ts';
import type { UplinkSwitch } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useT } from '../../i18n/index.ts';

interface UplinkSwitchesProps {
  label: string;
  hint?: ReactNode;
  /** The field findings point at (the "both switches" setting). */
  field: string;
  /** Cabled to both switches. */
  dual: boolean;
  /** The switch it hangs on now (0 = A), as the engine draws it. */
  current: number;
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
  onChange,
}: UplinkSwitchesProps) {
  const config = useProject((s) => s.config);
  const t = useT();
  const hintId = useId();
  const on = (i: number) => dual || current === i;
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
          const text = t.wizard.uplinks.option('AB'[i]!, roomName(config, switchRoom(config, i)));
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

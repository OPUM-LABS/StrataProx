// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { planVlans } from '../../engine/portVlans.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { withVlanNamed } from '../../model/vlanColors.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

type Vlan = number | 'native';
type As = 'untagged' | 'tagged' | null;
export type Refused =
  'network' | 'vms' | 'vmsTagged' | 'netTagged' | 'noNumber' | 'switch' | 'needed';

export interface PickedVlan {
  vlan: Vlan;
  as: As;
  /** The port or bond where a network of the servers runs now, when that is another one. */
  at?: string | null;
}

/**
 * The VLANs of a port: one that goes untagged, or none, and those with a tag. What cannot be is
 * said when somebody tries it, with what to do instead.
 */
export function VlanPick({
  vlans,
  here,
  plainNames,
  onSet,
}: {
  vlans: readonly PickedVlan[];
  /** What the port is called, for what moved to it. */
  here: string;
  /** What is without a number there; missing = everything of the design that is. */
  plainNames?: string;
  /** null as the VLAN = none goes untagged. Tells why it cannot be. */
  onSet: (vlan: Vlan | null, as: As) => Refused | null;
}) {
  const T = useT();
  const t = T.wizard.portVlans;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const plan = useNetworkPlan();
  const known = useMemo(() => new Map(planVlans(config, plan, locale).map((v) => [v.key, v])), [config, plan, locale]); // prettier-ignore
  const [said, setSaid] = useState('');
  const [adding, setAdding] = useState(false);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState(false);
  const errorId = useId();
  const on = config.network.switch.vlan8021q;
  const names = (v: Vlan) =>
    (v === 'native' ? plainNames : undefined) ?? known.get(String(v))?.names.join(', ') ?? '';
  const nameOf = (v: Vlan) => names(v) || `VLAN ${v}`;
  const label = (v: Vlan) =>
    v === 'native'
      ? `${names(v) || '–'} (${t.noNumber})`
      : [v, names(v)].filter(Boolean).join(' · ');
  const plain = vlans.find((v) => v.as === 'untagged');
  const set = (vlan: Vlan | null, as: As) => {
    const why = onSet(vlan, as);
    // Without a number is what is untagged now, whatever was to take its place.
    const about = why === 'noNumber' ? 'native' : (vlan ?? plain?.vlan ?? 'native');
    const from = vlans.find((v) => v.vlan === vlan)?.at;
    if (why) setSaid(t.no[why](nameOf(about)));
    else setSaid(vlan !== null && as !== null && from ? t.movedTo(nameOf(vlan), here, from) : '');
    return why === null;
  };
  const add = () => {
    const vlan = Number(number);
    const right = /^\d{1,4}$/.test(number.trim()) && vlan >= 1 && vlan <= 4094;
    setWrong(!right);
    if (!right) return;
    const text = name.trim().slice(0, 64);
    // One of the plan has its name already.
    if (text && (!known.has(String(vlan)) || known.get(String(vlan))!.further))
      change((c) => withVlanNamed(c, vlan, text), true);
    if (!set(vlan, 'tagged')) return;
    setAdding(false);
    setNumber('');
    setName('');
  };
  if (!on) return <p className="text-xs text-slate-600 dark:text-slate-400">{t.noVlans}</p>;
  return (
    <div className="flex flex-col gap-3">
      <Field label={t.default}>
        {(id) => (
          <select
            id={id}
            value={plain ? String(plain.vlan) : ''}
            className={inputClass}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '') set(null, null);
              else set(v === 'native' ? v : Number(v), 'untagged');
            }}
          >
            <option value="">{t.none}</option>
            {vlans.map((v) => (
              <option key={v.vlan} value={String(v.vlan)}>
                {label(v.vlan)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700 dark:text-slate-200">
          {t.tagged}
        </legend>
        <ul className="max-h-64 overflow-y-auto">
          {vlans
            .filter((v) => v.vlan !== 'native')
            .map((v) => {
              const own = known.get(String(v.vlan));
              const free = own?.further && v.as === null;
              return (
                <li key={v.vlan} className="flex min-w-0 items-center gap-1">
                  <label
                    className={`flex min-w-0 flex-1 items-center gap-2 py-1 text-[13px] ${v.as === 'untagged' ? 'opacity-60' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={v.as === 'tagged'}
                      disabled={v.as === 'untagged'}
                      onChange={(e) => set(v.vlan, e.target.checked ? 'tagged' : null)}
                      className="h-4 w-4 shrink-0 accent-accent-500"
                    />
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                      style={{ background: own?.color }}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="font-mono">{v.vlan}</span> {names(v.vlan)}
                    </span>
                    {v.at && (
                      <span className="shrink-0 text-xs text-slate-600 dark:text-slate-400">
                        {t.at(v.at)}
                      </span>
                    )}
                  </label>
                  {free && (
                    <Button
                      variant="ghost"
                      className="px-1! py-0.5!"
                      aria-label={t.remove(String(v.vlan))}
                      title={t.remove(String(v.vlan))}
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
                      onClick={() => change((c) => withVlanNamed(c, v.vlan as number, null))}
                    />
                  )}
                </li>
              );
            })}
        </ul>
      </fieldset>
      {adding ? (
        <div
          className="flex flex-col gap-2"
          onKeyDown={(e) => {
            // It adds the VLAN; the card stays.
            if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
            e.preventDefault();
            e.stopPropagation();
            add();
          }}
        >
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <Field label={t.number}>
              {(id) => (
                <input
                  id={id}
                  inputMode="numeric"
                  value={number}
                  aria-invalid={wrong}
                  aria-describedby={errorId}
                  onChange={(e) => {
                    setNumber(e.target.value);
                    setWrong(false);
                  }}
                  className={`${inputClass} px-2! font-mono`}
                />
              )}
            </Field>
            <Field label={t.name}>
              {(id) => (
                <input
                  id={id}
                  value={name}
                  placeholder={t.namePlaceholder}
                  onChange={(e) => setName(e.target.value)}
                  className={`${inputClass} px-2!`}
                />
              )}
            </Field>
          </div>
          <p
            id={errorId}
            aria-live="polite"
            className="text-xs text-red-700 empty:hidden dark:text-red-400"
          >
            {wrong ? t.numberWrong : ''}
          </p>
          <Button className="w-fit px-2! py-1! text-xs!" onClick={add}>
            {t.save}
          </Button>
        </div>
      ) : (
        <Button
          className="w-fit px-2! py-1! text-xs!"
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          onClick={() => setAdding(true)}
        >
          {t.add}
        </Button>
      )}
      <p aria-live="polite" className="text-xs text-amber-800 empty:hidden dark:text-amber-300">
        {said}
      </p>
    </div>
  );
}

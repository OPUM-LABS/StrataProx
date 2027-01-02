// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceLabel } from '../../engine/deviceList.ts';
import { withWaysKept } from '../../engine/plugIn.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { deviceName } from '../../model/naming.ts';
import { withAbility } from '../../model/switchEdit.ts';
import { actsAsOneWith, allSwitches, canLacp, canVlan, switchKey } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What this switch can do: VLANs, LACP, and which other one it acts as one with. */
export function SwitchAbilities({ index }: { index: number }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const locale = useLocale();
  const t = useT().wizard;
  const s = t.faces;
  const others = allSwitches(config).filter((i) => i !== index);
  const group = actsAsOneWith(config, index).filter((i) => i !== index);
  const nameOf = (i: number) =>
    deviceName(config, switchKey(i)) ?? deviceLabel(config, switchKey(i), locale);
  const box = 'h-4 w-4 accent-accent-500';
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label data-field="network.switch.vlan8021q" className="flex items-center gap-2">
          <input
            type="checkbox"
            className={box}
            checked={canVlan(config, index)}
            onChange={(e) => {
              // Read now: the edit may first wait for an answer.
              const vlan = e.target.checked;
              change((c) => withAbility(c, index, { vlan }));
            }}
          />
          {t.network.vlanLabel}
          <Info of={t.network.vlanLabel}>{t.network.vlanDescription}</Info>
        </label>
        <label data-field="network.switch.lacp8023ad" className="flex items-center gap-2">
          <input
            type="checkbox"
            className={box}
            checked={canLacp(config, index)}
            onChange={(e) => {
              const lacp = e.target.checked;
              change((c) => withWaysKept(c, withAbility(c, index, { lacp })));
            }}
          />
          {t.network.lacpLabel}
          <Info of={t.network.lacpLabel}>{t.network.lacpDescription}</Info>
        </label>
        {others.length > 0 && (
          <label className="flex flex-wrap items-center gap-2">
            {s.asOne}
            <Info of={s.asOne}>{s.asOneHint}</Info>
            <select
              value={group[0] ?? ''}
              onChange={(e) => {
                const other = e.target.value === '' ? null : Number(e.target.value);
                change((c) => withWaysKept(c, withAbility(c, index, { with: other })));
              }}
              className={`${inputClass} w-auto! max-w-full`}
            >
              <option value="">{s.asOneNone}</option>
              {others.map((i) => (
                <option key={i} value={i}>
                  {nameOf(i)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {group.length > 1 && (
        <p className={muted}>{s.asOneMore(group.slice(1).map(nameOf).join(', '))}</p>
      )}
    </div>
  );
}

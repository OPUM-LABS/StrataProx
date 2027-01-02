// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceLabel } from '../../engine/deviceList.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { switchCabling } from '../../engine/switchFailure.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { deviceName } from '../../model/naming.ts';
import { maintenanceOf, withMaintenance } from '../../model/switchEdit.ts';
import { allSwitches, switchKey } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/**
 * Where the management controllers are plugged in: all on one switch, spread over those of the
 * servers, or not planned. Their network and addresses are in the tables of the plan.
 */
export function RemoteMaintenance() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeSwitches);
  const locale = useLocale();
  const n = useT().wizard.network;
  const used = new Set(Object.values(switchCabling(config, planNetwork(config))).flat());
  const titleOf = (i: number) => {
    const label = deviceLabel(config, switchKey(i), locale);
    const name = deviceName(config, switchKey(i));
    const title = name ? `${label} · ${name}` : label;
    return used.has(i) ? title : n.oobAlone(title);
  };
  return (
    <Field
      field="network.oob.placement"
      label={n.oobTitle}
      hint={
        <>
          {n.oobDescription} {n.oobHint}
        </>
      }
    >
      {(id, hint) => (
        <select
          id={id}
          aria-describedby={hint}
          value={String(maintenanceOf(config))}
          onChange={(e) => {
            const to = e.target.value;
            change((c) => withMaintenance(c, to === 'shared' || to === 'none' ? to : Number(to)));
          }}
          className={inputClass}
        >
          <optgroup label={n.oobSeparate}>
            {allSwitches(config).map((i) => (
              <option key={i} value={i}>
                {titleOf(i)}
              </option>
            ))}
          </optgroup>
          <optgroup label={n.oobElse}>
            <option value="shared">{n.oobShared}</option>
            <option value="none">{n.oobNone}</option>
          </optgroup>
        </select>
      )}
    </Field>
  );
}

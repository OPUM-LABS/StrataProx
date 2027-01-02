// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  withDrawn,
  withPortPlug,
  withPortSpeed,
  type FacePort,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { onlySlots, plugName } from '../../engine/plugs.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { NIC_SPEEDS, type NicSpeed, type SwitchPlug } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** What these ports can do, and what they look like; the others of their kind keep theirs. */
export function PortSpeed({ face, ports }: { face: SwitchFace; ports: readonly FacePort[] }) {
  const t = useT();
  const s = t.wizard.faces;
  const stored = useProject((x) => x.config.switchFaces);
  const all = withDrawn(stored, face);
  const set = useProject((x) => x.setSwitchFaces);
  const same = ports.every((p) => p.speed === ports[0]!.speed);
  const alike = ports.every((p) => p.plug === ports[0]!.plug);
  const slots = ports.every((p) => onlySlots(p.speed));
  return (
    <div className="grid grid-cols-2 items-end gap-x-3">
      <Field label={ports.length === 1 ? s.portSpeed : s.portsSpeed}>
        {(id) => (
          <select
            id={id}
            value={same ? ports[0]!.speed : ''}
            onChange={(e) => set(withPortSpeed(all, face, ports, e.target.value as NicSpeed))}
            className={inputClass}
          >
            {!same && (
              <option value="" disabled>
                {s.different}
              </option>
            )}
            {NIC_SPEEDS.map((x) => (
              <option key={x} value={x}>
                {t.common.num(NIC_SPEED_LABEL[x])}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={s.connector}>
        {(id) => (
          <select
            id={id}
            value={alike ? ports[0]!.plug : ''}
            disabled={slots}
            title={slots ? s.slotsOnly : undefined}
            onChange={(e) => set(withPortPlug(all, face, ports, e.target.value as SwitchPlug))}
            className={inputClass}
          >
            {!alike && (
              <option value="" disabled>
                {s.different}
              </option>
            )}
            {(['rj45', 'sfp'] as const).map((x) => (
              <option key={x} value={x}>
                {same ? plugName(x, ports[0]!.speed) : x === 'rj45' ? 'RJ45' : 'SFP'}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

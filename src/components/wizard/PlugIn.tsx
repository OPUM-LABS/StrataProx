// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import {
  plugChoices,
  withDeviceAt,
  withLinkAt,
  withMovedHere,
  withPort,
} from '../../engine/plugIn.ts';
import {
  withDrawn,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { isBlocked, misfitOf } from '../../engine/plugs.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { handDevices } from '../../engine/handDevices.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { MAX_ITEM_NAME, MAX_SWITCH_ITEMS } from '../../model/schema.ts';
import { indexOfKey, switchId } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** What goes into a free port: everything the project knows that stands there, switches too. */
export function PlugIn({
  face,
  faces,
  port,
  onMove,
}: {
  face: SwitchFace;
  faces: readonly SwitchFace[];
  port: FacePort;
  /** For what is on this switch already. */
  onMove: (cable: Plugged, to: FacePort) => void;
}) {
  const s = useT().wizard.faces;
  const locale = useLocale();
  const config = useProject((x) => x.config);
  const noted = useProject((x) => x.devices);
  const set = useProject((x) => x.setSwitchFaces);
  const change = useProject((x) => x.changeSwitches);
  const plan = useNetworkPlan();
  const list = useMemo(
    () => plugChoices(config, plan, faces, face, locale, handDevices(noted).map((d) => d.name)), // prettier-ignore
    [config, plan, faces, face, locale, noted],
  );
  const all = withDrawn(config.switchFaces, face);
  const room = MAX_SWITCH_ITEMS - (all.own?.length ?? 0);
  const at = (c: Plugged) => face.ports.find((p) => p.cable?.key === c.key)?.label ?? s.noPort;
  /** `core-1`, or `Switch B` while it has no name. */
  const title = (f: SwitchFace) => f.title.split(' · ').at(-1)!;
  const put = (value: string) => {
    const [kind, rest] = [value.slice(0, 1), value.slice(2)];
    if (kind === 'h') {
      const cable = list.here.find((c) => c.key === rest);
      if (cable) onMove(cable, port);
    } else if (kind === 'e') {
      const from = list.elsewhere.find((x) => x.cable.key === rest);
      if (from) change((c) => withMovedHere(c, from, face, port.number));
    } else if (kind === 's') {
      const there = faces.find((f) => f.id === switchId(indexOfKey(rest)!));
      if (there) set(withLinkAt(all, face, port, there));
    } else if (kind === 'd') set(withDeviceAt(all, face, port.number, { device: rest }));
    else if (kind === 'n')
      set(withDeviceAt(all, face, port.number, { name: rest.slice(0, MAX_ITEM_NAME) }));
  };
  const group = (label: string, options: [value: string, text: string][]) =>
    options.length > 0 && (
      <optgroup label={label}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </optgroup>
    );
  return (
    <Field label={s.putHere}>
      {(id) => (
        <select id={id} value="" onChange={(e) => put(e.target.value)} className={inputClass}>
          <option value="">{s.choose}</option>
          {/* A cable between two switches has an entry at each of them. */}
          {room >= 2 &&
            group(
              s.groups.switches,
              list.switches.map((d) => [`s:${d.key}`, d.name]),
            )}
          {group(
            s.groups.here,
            list.here
              .filter((c) => !isBlocked(misfitOf(c, port)))
              .map((c) => [`h:${c.key}`, withPort(c, at(c))]),
          )}
          {group(
            s.groups.elsewhere,
            list.elsewhere
              .filter((x) => !isBlocked(misfitOf(x.cable, port)))
              .map(({ cable, face: f, port: p }) => [
                `e:${cable.key}`,
                withPort(cable, [title(f), p].filter(Boolean).join(', ')),
              ]),
          )}
          {room >= 1 &&
            group(s.groups.devices, [
              ...list.devices.map((d): [string, string] => [`d:${d.key}`, d.name]),
              ...list.names.map((n): [string, string] => [`n:${n}`, n]),
            ])}
        </select>
      )}
    </Field>
  );
}

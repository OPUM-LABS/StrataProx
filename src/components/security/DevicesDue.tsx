// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { localDay } from '../../lib/routines.ts';
import { useState } from 'react';
import { type KnownAttack, stateOf } from '../../engine/handDevices.ts';
import { useT } from '../../i18n/index.ts';
import { goToPart } from '../../lib/places.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { HandDeviceRow } from './HandDeviceRow.tsx';

/** Of the machines and devices only what somebody has to look at; all are under Connections. */
export function DevicesDue({ attacks }: { attacks: readonly KnownAttack[] }) {
  const t = useT().security.devices;
  const devices = useProject((s) => s.devices) ?? [];
  const [today] = useState(() => localDay());
  const due = devices.filter(({ hand }) => {
    if (!hand) return false;
    const state = stateOf(hand, attacks, today);
    return state.due || state.attacks.length > 0;
  });
  const connected = devices.filter((d) => d.connection).length;
  return (
    <FormSection
      id="security-devices"
      title={t.title}
      aside={<Button onClick={() => goToPart('connected-devices')}>{t.open}</Button>}
    >
      <p className="text-sm">
        {devices.length === 0 ? t.noneYet : t.count(connected, devices.length - connected)}
        {devices.length > connected && due.length === 0 && ` ${t.nothingDue}`}
      </p>
      {due.length > 0 && (
        <ul className="flex flex-col gap-3">
          {due.map(({ hand, of }) => (
            <li key={hand!.name}>
              <HandDeviceRow device={hand!} of={of} attacks={attacks} />
            </li>
          ))}
        </ul>
      )}
    </FormSection>
  );
}

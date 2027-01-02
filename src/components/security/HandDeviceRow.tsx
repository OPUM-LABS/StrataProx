// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { deviceList } from '../../engine/deviceList.ts';
import { handDevices, type KnownAttack, seenDevices } from '../../engine/handDevices.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { HandDevice } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { HandRow } from './HandRow.tsx';

/** A device of the project that somebody looks after, wherever it is shown. */
export function HandDeviceRow({
  device,
  of,
  attacks,
}: {
  device: HandDevice;
  /** Its key in the design. */
  of: string | undefined;
  attacks: readonly KnownAttack[];
}) {
  const t = useT().security.devices.noted;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices);
  const servers = useProject((s) => s.servers);
  const setDevices = useProject((s) => s.setDevices);
  const seen = useMemo(() => seenDevices({ servers }), [servers]);
  const label = of ? deviceList(config, locale).find((d) => d.key === of)?.label : undefined;
  const change = (next: HandDevice | null) =>
    setDevices(
      (devices ?? []).flatMap((d) =>
        d.hand?.name !== device.name ? [d] : next ? [{ ...d, hand: next }] : [],
      ),
    );
  return (
    <HandRow
      device={device}
      label={label ?? ''}
      attacks={attacks}
      seen={seen}
      taken={handDevices(devices)
        .map((d) => d.name)
        .filter((n) => n !== device.name)}
      onChange={change}
      onRemove={() => {
        if (window.confirm(t.removeConfirm(device.name))) change(null);
      }}
    />
  );
}

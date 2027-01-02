// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { addOwnDevice } from '../model/ownDevices.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { withDeviceAddresses } from './addressPlan.ts';
import { oobPlan } from './oobPlan.ts';
import { devicesThere, otherSwitches, type DeviceHere } from './switchItems.ts';
import { upsRooms } from '../model/ups.ts';

/** Which device can get an address by “Add a device”. Pure. */

/** Their addresses have a place of their own in the design. */
const PLACED = /^(?:server-\d+|(?:nas|san)-.+|pbs|qdevice|pdm)$/;

const upsAt = (config: ProjectConfig, key: string) => {
  for (const { room, units } of upsRooms(config)) {
    const index = units.findIndex((u) => u.name === key);
    if (index >= 0) return { ref: { kind: 'ups' as const, room, index }, unit: units[index]! };
  }
  return null;
};

/** Devices of the project the plan has no address of yet. */
export function withoutAddress(config: ProjectConfig, locale: Locale): DeviceHere[] {
  const own = config.network.devices ?? [];
  const known = new Set([
    ...own.flatMap((d) => [d.id, d.device ?? '']),
    ...oobPlan(config).ports.flatMap((p) => (p.address ? [p.id] : [])),
  ]);
  return [...otherSwitches(config, -1, locale), ...devicesThere(config, locale)].filter(
    ({ key }) => {
      if (PLACED.test(key) || known.has(key)) return false;
      const ups = upsAt(config, key);
      return !ups || (config.power.connection === 'network' && !ups.unit.address);
    },
  );
}

/** One more device with an address, where the design keeps it. */
export function withAddedDevice(
  config: ProjectConfig,
  what: { name: string; device?: string },
  address: string,
): ProjectConfig {
  const ups = what.device && upsAt(config, what.device);
  return ups
    ? withDeviceAddresses(config, [{ ref: ups.ref, address }])
    : addOwnDevice(config, { ...what, address });
}

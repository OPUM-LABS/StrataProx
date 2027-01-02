// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { managerRoom } from '../model/derive.ts';
import { deviceName, hostName, nameableDevices, withName } from '../model/naming.ts';
import type { OwnDevice, ProjectConfig, SwitchItem } from '../model/schema.ts';
import { allSwitches, indexOfKey, switchKey } from '../model/switches.ts';
import { deviceLabel } from './deviceList.ts';

/**
 * What somebody plugs into a switch besides the cables of the plan: a device of the project by its
 * key, another switch (one entry at each end, `far` names the other), or something with a name of
 * its own. Pure.
 */

export interface DeviceHere {
  /** As in `naming.devices` and the racks. */
  key: string;
  name: string;
}

/** Cables of these are in the plan already: their failure is told there. */
const PLANNED = /^(?:server-\d+|(?:nas|san)-.+|pbs|veeam|qdevice|pdm|router(?:-2)?)$/;

/** `core-1 (Switch A)`, or only what it is while it has no name. */
const called = (config: ProjectConfig, key: string, locale: Locale): string => {
  const [name, label] = [deviceName(config, key), deviceLabel(config, key, locale)];
  return name ? `${name} (${label})` : label;
};

export const otherSwitches = (config: ProjectConfig, index: number, locale: Locale): DeviceHere[] =>
  allSwitches(config)
    .filter((i) => i !== index)
    .map((i) => ({ key: switchKey(i), name: called(config, switchKey(i), locale) }));

const inRack = (config: ProjectConfig, id: string) =>
  config.racks?.own?.some((o) => o.id === id) === true;

/**
 * Every device that stands there and can have a cable, without the switches: the servers, then the
 * rest, then what somebody put into the racks. One that is virtual, or somewhere else, has none.
 */
export function devicesThere(config: ProjectConfig, locale: Locale): DeviceHere[] {
  const { backup, cluster } = config;
  const away = (key: string) =>
    key === 'offsite' ||
    key === 'witness' ||
    (key === 'pbs' && backup.pbsPlacement !== 'dedicated') ||
    (key === 'pdm' && managerRoom(config) === null);
  return [
    ...Array.from({ length: cluster.deployment === 'cluster' ? cluster.nodeCount : 1 }, (_, i) => ({
      ...{ key: `server-${i + 1}`, name: hostName(config, i + 1) },
    })),
    ...nameableDevices(config)
      .filter(({ key }) => indexOfKey(key) === null && !away(key))
      .map(({ key }) => ({ key, name: called(config, key, locale) })),
    ...(config.racks?.own ?? [])
      .filter((o) => !o.placeholder)
      .map((o) => ({ key: o.id, name: o.name || MESSAGES[locale].wizard.racks.newOwn })),
    // Those that are a device from above stand there already.
    ...(config.network.devices ?? [])
      .filter((d) => !d.device || (d.device.startsWith('rack.') && !inRack(config, d.device)))
      .map((d) => ({ key: d.id, name: d.name || MESSAGES[locale].wizard.racks.newOwn })),
  ];
}

/** The device an entry is; null = it has a name of its own, or its device is gone. */
export function deviceOfItem(
  config: ProjectConfig,
  item: Pick<SwitchItem, 'device'>,
  locale: Locale,
): DeviceHere | null {
  const key = item.device;
  if (!key) return null;
  const sw = indexOfKey(key);
  const there = devicesThere(config, locale).find((d) => d.key === key);
  if (sw === null ? !there : !allSwitches(config).includes(sw)) return null;
  // In a port there is room for one of both.
  return { key, name: deviceName(config, key) ?? there?.name ?? deviceLabel(config, key, locale) };
}

/** What a device with an address of its own is called; `Switch A · core-1` for one of the design. */
export function ownDeviceName(config: ProjectConfig, d: OwnDevice, locale: Locale): string {
  const known = deviceOfItem(config, d, locale);
  if (!known) return d.name || MESSAGES[locale].wizard.racks.newOwn;
  return known.key.startsWith('rack.')
    ? known.name
    : withName(config, deviceLabel(config, known.key, locale), known.key);
}

/** Those whose failure nothing else tells, by the name they have. */
export const itemsAlone = (
  config: ProjectConfig,
  locale: Locale = 'en',
): { item: SwitchItem; name: string }[] =>
  (config.switchFaces?.own ?? [])
    .filter((o) => !o.far && !(o.device && PLANNED.test(o.device)))
    .map((item) => ({ item, name: deviceOfItem(config, item, locale)?.name ?? item.name }));

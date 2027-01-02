// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { roomName } from '../model/derive.ts';
import { upsRooms } from '../model/ups.ts';
import { planStorages } from '../model/extraStorage.ts';
import { deviceName, nameableDevices, patternDeviceName } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { allSwitches, indexOfKey, letterOf } from '../model/switches.ts';

/** Every device beside the servers, as the plan calls it, with the name it has. Pure. */

export interface ListedDevice {
  /** As in `naming.devices`. */
  key: string;
  /** `Switch A`, `NAS nas-vm`, `UPS 1`. */
  label: string;
  name: string | null;
  /** What it is called without a name of its own. */
  fallback: string | null;
}

export function deviceLabel(config: ProjectConfig, key: string, locale: Locale): string {
  const M = MESSAGES[locale];
  const names = M.engine.network.oob;
  const t = M.engine.racks;
  const sw = indexOfKey(key);
  if (sw !== null) return names.switchName(letterOf(config, sw), allSwitches(config).length === 1);
  const ups = /^ups(?:-([ab]))?(\d)$/.exec(key);
  if (ups) {
    const mine = upsRooms(config).find((r) => r.names.includes(key));
    const label = t.ups(
      Number(ups[2]),
      mine ? mine.names.length === 1 : config.power.ups === 'one',
    );
    return ups[1] && mine
      ? `${label} (${M.wizard.cluster.sites.roomOption(roomName(config, mine.room))})`
      : label;
  }
  const storages = planStorages(config);
  const fc = /^fc-(.+)-(\d)$/.exec(key);
  if (fc) {
    const label = t.fcSwitch(Number(fc[2]) + 1);
    return storages.filter((p) => p.kind === 'shared-block').length > 1
      ? `${label} (${fc[1]})`
      : label;
  }
  for (const p of storages) {
    if (key === `nas-${p.id}`) return names.nas(p.id);
    if (key === `san-${p.id}`) return names.san(p.id, '');
    if (key === `san-${p.id}A` || key === `san-${p.id}B`) return names.san(p.id, key.slice(-1));
  }
  switch (key) {
    case 'pbs':
    case 'veeam':
      return names.backupHost[key];
    case 'router':
    case 'router-2': {
      const box = M.engine.router.box;
      const { router } = config.network;
      if (router?.kind === 'router') return box.router;
      return router?.pair ? `${box.firewall} ${key === 'router' ? 1 : 2}` : box.firewall;
    }
    case 'qdevice':
      return 'QDevice';
    case 'pdm':
      return t.manager;
    case 'offsite':
      return M.wizard.cluster.sites.parts.offsite(
        config.rooms.names[3] ? roomName(config, 'offsite') : M.wizard.cluster.sites.elsewhere,
      );
    case 'witness':
      return t.witness;
    default:
      return key;
  }
}

export const deviceList = (config: ProjectConfig, locale: Locale = 'en'): ListedDevice[] =>
  nameableDevices(config).map(({ key }) => ({
    key,
    label: deviceLabel(config, key, locale),
    name: deviceName(config, key),
    fallback: patternDeviceName(config, key),
  }));

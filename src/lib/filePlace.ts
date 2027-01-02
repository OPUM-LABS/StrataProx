// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceLabel } from '../engine/deviceList.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import { rackDevices, rackPlan, rackRoom, racksOf } from '../engine/rackPlan.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isTwoSites } from '../model/derive.ts';
import { deviceName, nameableDevices, withName } from '../model/naming.ts';
import type { ProjectData } from '../model/schema.ts';
import type { FilePlace } from './fileTypes.ts';

/**
 * What in a project a file can belong to: the order list, a server, a rack, a device or a change.
 * The file knows its key and the name it had. Numbers move up when a server or a switch goes, so
 * the name counts first. Pure.
 */

export const PLACE_GROUPS = ['order', 'servers', 'racks', 'devices', 'changes'] as const;
export type PlaceGroup = (typeof PLACE_GROUPS)[number];
export interface PlaceChoice extends FilePlace {
  group: PlaceGroup;
  /** As the page calls it. */
  label: string;
}

export const ORDER_PLACE: FilePlace = { key: 'order', name: '' };
/** Open or finished, a change is known by when it began. */
export const changePlace = (c: { startedAt: string; name: string }): FilePlace => ({
  ...{ key: `change-${c.startedAt}`, name: c.name },
});
export const serverPlace = (node: number, host: string): FilePlace => ({
  ...{ key: `server-${node}`, name: host },
});

export function filePlaces(
  { config, history, change }: Pick<ProjectData, 'config' | 'history' | 'change'>,
  locale: Locale,
): PlaceChoice[] {
  const out: PlaceChoice[] = [
    { ...ORDER_PLACE, group: 'order', label: MESSAGES[locale].engine.bom.title },
  ];
  for (const n of allNodes(config))
    out.push({ ...serverPlace(n.index, n.hostname), group: 'servers', label: n.hostname });
  for (const r of rackPlan(config, locale)?.racks ?? [])
    out.push({
      ...{ key: `rack-${r.id}`, name: racksOf(config, r.room)[r.index]?.name ?? '' },
      group: 'racks',
      label: isTwoSites(config) ? `${r.name} · ${rackRoom(config, r.room, locale)}` : r.name,
    });
  const devices = new Map<string, PlaceChoice>();
  for (const d of rackDevices(config, locale)) {
    if (d.kind === 'server' || d.kind === 'taken') continue;
    const own = config.racks?.own?.find((o) => o.id === d.key);
    const name = own ? own.name : (deviceName(config, d.key) ?? '');
    devices.set(d.key, { key: d.key, name, group: 'devices', label: d.name });
  }
  // Those in no rack of ours: the QDevice in a third room, the copy elsewhere.
  for (const { key } of nameableDevices(config))
    if (!devices.has(key))
      devices.set(key, {
        ...{ key, name: deviceName(config, key) ?? '', group: 'devices' },
        label: withName(config, deviceLabel(config, key, locale), key),
      });
  out.push(...devices.values());
  // The newest first.
  for (const c of [...(history ?? []), ...(change ? [change] : [])].reverse())
    out.push({ ...changePlace(c), group: 'changes', label: c.name });
  return out;
}

export interface FoundPlace {
  place: PlaceChoice;
  /** It was kept for something of this name, which has another one now. */
  was?: string;
}

/** What it belongs to in the project as it is now; null = that is no longer there. */
export function placeOf(of: FilePlace, places: readonly PlaceChoice[]): FoundPlace | null {
  const kind = (key: string) => key.replace(/[\d.].*$/, '');
  const here = places.find((p) => p.key === of.key);
  if (here?.group === 'order' || here?.group === 'changes') return { place: here };
  if (here && here.name === of.name) return { place: here };
  // Another number since something before it went.
  const moved = of.name && places.find((p) => p.name === of.name && kind(p.key) === kind(of.key));
  if (moved) return { place: moved };
  // A server is its name: under its number stands another one now.
  if (!here || here.group === 'servers') return null;
  return { place: here, ...(of.name && { was: of.name }) };
}

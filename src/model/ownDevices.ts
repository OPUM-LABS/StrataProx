// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { containsIp, ipToInt, parseCidr } from '../lib/ipv4.ts';
import { without } from '../lib/records.ts';
import { MAX_OWN_DEVICES, type OwnDevice, type ProjectConfig } from './schema.ts';

/** Devices the design knows only by their address, and addresses that do not count up. Pure. */

const withDevices = (c: ProjectConfig, devices: OwnDevice[]): ProjectConfig => {
  const network = { ...c.network, devices };
  if (devices.length === 0) Reflect.deleteProperty(network, 'devices');
  return { ...c, network };
};

export function addOwnDevice(c: ProjectConfig, device: Omit<OwnDevice, 'id'>): ProjectConfig {
  const list = c.network.devices ?? [];
  if (list.length >= MAX_OWN_DEVICES) return c;
  const last = Math.max(0, ...list.map((d) => Number(d.id.slice(7))));
  return withDevices(c, [...list, { ...device, id: `device.${last + 1}` }]);
}

export const renameOwnDevice = (c: ProjectConfig, id: string, name: string): ProjectConfig =>
  withDevices(
    c,
    (c.network.devices ?? []).map((d) => (d.id === id ? { ...d, name } : d)),
  );

/** Without it; where it is plugged in, its name stays. */
export function removeOwnDevice(c: ProjectConfig, id: string): ProjectConfig {
  const list = c.network.devices ?? [];
  const name = list.find((d) => d.id === id)?.name ?? '';
  const next = withDevices(
    c,
    list.filter((d) => d.id !== id),
  );
  if (!c.switchFaces?.own?.some((o) => o.device === id)) return next;
  const own = c.switchFaces.own.map(({ device, ...o }) =>
    device === id ? { ...o, name } : { ...o, ...(device && { device }) },
  );
  return { ...next, switchFaces: { ...c.switchFaces, own } };
}

/**
 * Another address for one server, in the management network; its number counts in every other
 * network too. null = it counts up from the first server again, like the others.
 */
export function withServerAddress(
  c: ProjectConfig,
  node: number,
  ip: string | null,
): ProjectConfig {
  const a = c.network.addressing;
  const key = String(node);
  const { subnet } = a.vlans.management;
  const mine = a.own?.[key];
  const addressing = { ...a };
  const hostIds = without(a.hostIds, node);
  if (ip === null) addressing.own = without(a.own, node);
  else if (mine?.management && containsIp(subnet, mine.management)) {
    // Read from the server: only this one of its addresses is another.
    addressing.own = { ...a.own, [key]: { ...mine, management: ip } };
    return { ...c, network: { ...c.network, addressing } };
  }
  const id = ip === null ? null : ipToInt(ip) - parseCidr(subnet).network;
  addressing.hostIds =
    id === null || id === a.firstHostId + node - 1 ? hostIds : { ...hostIds, [key]: id };
  for (const k of ['own', 'hostIds'] as const)
    if (Object.keys(addressing[k] ?? {}).length === 0) delete addressing[k];
  return { ...c, network: { ...c.network, addressing } };
}

/** The same for a port that is no server's: of a switch, a storage, the backup server. */
export function withMaintenancePort(
  c: ProjectConfig,
  id: string,
  ip: string | null,
): ProjectConfig {
  const given = { ...c.network.oob.given };
  if (ip) given[id] = ip;
  else Reflect.deleteProperty(given, id);
  const oob = { ...c.network.oob, given };
  if (Object.keys(given).length === 0) Reflect.deleteProperty(oob, 'given');
  return { ...c, network: { ...c.network, oob } };
}

/** A device gets a port for remote maintenance alone, or does without one. */
export function withOwnPort(c: ProjectConfig, id: string, has: boolean): ProjectConfig {
  const noPort = [...(c.network.oob.noPort ?? []).filter((x) => x !== id), ...(has ? [] : [id])];
  const oob = { ...withMaintenancePort(c, id, null).network.oob, noPort };
  if (noPort.length === 0) Reflect.deleteProperty(oob, 'noPort');
  return { ...c, network: { ...c.network, oob } };
}

/** Either of them, by the ID of its port. */
export const withPortAddress = (c: ProjectConfig, id: string, ip: string | null): ProjectConfig => {
  const node = /^bmc-(\d+)$/.exec(id)?.[1];
  return node ? withBmcAddress(c, Number(node), ip) : withMaintenancePort(c, id, ip);
};

/** Another address for the management controller of a server; null = counted like the server. */
export function withBmcAddress(c: ProjectConfig, node: number, ip: string | null): ProjectConfig {
  const addresses = { ...without(c.network.oob.addresses, node), ...(ip && { [node]: ip }) };
  const oob = { ...c.network.oob, addresses };
  if (Object.keys(addresses).length === 0) Reflect.deleteProperty(oob, 'addresses');
  return { ...c, network: { ...c.network, oob } };
}

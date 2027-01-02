// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement, maintenanceNet } from '../model/maintenance.ts';
import { withName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isMetro, siteOf, siteRoom, switchRoom, type Room } from '../model/derive.ts';
import { onHba, planStorages } from '../model/extraStorage.ts';
import { MAX_NODES, type ProjectConfig } from '../model/schema.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../lib/ipv4.ts';
import { allNodes } from './networkRenderer.ts';
import { backupHosts, backupSwitch, jackSwitch, switchCount } from './switchFailure.ts';
import {
  allSwitches,
  letterOf,
  networkSwitches,
  onlyForMaintenance,
  pickedIndex,
  switchKey,
} from '../model/switches.ts';

/**
 * Out-of-band management (`network.oob`, v1.13): every BMC and management port the plan
 * knows of, with an address in the OOB subnet and where it is cabled. It carries no service
 * traffic: Proxmox VE fences with a watchdog, not through the BMC. It is the way back in
 * when something else is broken (remote console, power, storage management).
 */

export interface OobPort {
  id: string;
  /** Device, e.g. `pve1`, `Switch A`, `SAN san-vm`. */
  device: string;
  /** Port on the device, e.g. `BMC`, `Controller A`. */
  port: string;
  address: string | null;
  /**
   * The switch it is cabled to by number, when that carries other traffic too; null when it goes
   * to the one for remote maintenance only, or is managed in-band.
   */
  switch: number | null;
  /** Cabled at all: false for a cluster switch managed in-band, and with `none`. */
  cabled: boolean;
}

export interface OobPlan {
  placement: ProjectConfig['network']['oob']['placement'];
  subnet: string;
  vlan: number | null;
  ports: OobPort[];
  /** The switch all of it is on, when that carries other traffic too. */
  on: number | null;
}

export function oobPlan(config: ProjectConfig, locale: Locale = 'en'): OobPlan {
  const t = MESSAGES[locale].engine.network.oob;
  const { placement } = config.network.oob;
  /** Beside the servers, in their network: then their numbers are taken. */
  const beside = inManagement(config);
  const { subnet } = maintenanceNet(config);
  const vlan = beside ? maintenanceNet(config).id : config.network.oob.vlan;
  const shared = placement === 'shared';
  const switches = switchCount(config);
  /** All of it is on this one, which carries other traffic too. */
  const on =
    placement === 'separate' && !onlyForMaintenance(config)
      ? (pickedIndex(config, config.network.oob.on ?? 'oob') ?? 0)
      : null;
  const nodes = allNodes(config);
  /** A controller's own address, as long as it is in this network. */
  const own = (node: number) => {
    const ip = config.network.oob.addresses?.[String(node)];
    return ip && containsIp(subnet, ip) ? ip : null;
  };
  const { network, size } = parseCidr(subnet);
  /** Devices that somebody gave an address in this network. */
  const given = (config.network.devices ?? []).filter(
    (d) => d.address && containsIp(subnet, d.address),
  );
  /** What somebody entered for a port that is no server's. */
  const entered = Object.entries(config.network.oob.given ?? {}).flatMap(([id, x]) => (containsIp(subnet, x) ? [[id, ipToInt(x) - network] as const] : [])); // prettier-ignore
  const there = beside ? numbersIn(config, subnet, nodes) : new Set<number>();
  const first = config.network.addressing.firstHostId;
  const shift = beside ? shiftOf(first, size) : 0;
  /** The controller of a server: its number, or the same one further up where the server has it; null = the next free one. */
  const ofServer = (n: { index: number; hostId: number }): number | null => {
    const ip = own(n.index);
    if (ip) return ipToInt(ip) - network;
    if (!beside) return n.hostId;
    const id = n.hostId + shift;
    return there.has(id) || id > size - 2 ? null : id;
  };
  const taken = new Set([
    ...there,
    ...nodes.flatMap((n) => ofServer(n) ?? []),
    ...given.map((d) => ipToInt(d.address) - network),
    ...entered.map(([, id]) => id),
  ]);
  // What had a number keeps it, whatever comes or goes beside it.
  const kept = new Map(
    Object.entries(config.network.oob.hosts ?? {}).filter(([, id]) => !taken.has(id)),
  );
  for (const id of kept.values()) taken.add(id);
  for (const [key, id] of entered) kept.set(key, id);
  // Hosts other than the servers take the free host numbers from .2 upwards (.1 is the
  // gateway), around the servers' own numbers.
  let next = 2;
  const freeId = (of: string) => {
    const mine = kept.get(of);
    if (mine !== undefined) return mine;
    while (taken.has(next)) next++;
    taken.add(next);
    return next;
  };
  const ip = (id: number) => (placement === 'none' ? null : hostIp(subnet, id));
  /**
   * The switch of the `i`th one in a room, by turns: one in the same room, so that a console is
   * there as long as its device is. Without a switch in the room, any of them.
   */
  const near = (room: Room, i: number): number => {
    const all = Array.from({ length: switches }, (_, k) => k);
    const here = all.filter((k) => switchRoom(config, k) === room);
    const from = here.length > 0 ? here : all;
    return from[i % from.length]!;
  };
  const ports: OobPort[] = [];
  const add = (id: string, device: string, port: string, hostId: number, sw: number) =>
    ports.push({
      id,
      device,
      port,
      address: ip(hostId),
      switch: shared ? jackSwitch(config, `oob/${id}`, sw) : on,
      cabled: placement !== 'none',
    });

  // The cluster switches: their management port goes to the OOB switch; with `shared` they
  // are managed in-band, over a VLAN interface of their own.
  // Their numbers come first (.2, .3), their rows last.
  const switchPorts: OobPort[] = [];
  for (const i of networkSwitches(config)) {
    const inBand = shared || i === on;
    switchPorts.push({
      id: switchKey(i),
      device: withName(
        config,
        t.switchName(letterOf(config, i), allSwitches(config).length === 1),
        switchKey(i),
      ),
      port: inBand ? t.inBand : t.mgmt,
      address:
        (placement !== 'none' && given.find((d) => d.device === switchKey(i))?.address) ||
        ip(freeId(switchKey(i))),
      switch: inBand ? null : on,
      cabled: placement === 'separate' && !inBand,
    });
  }
  // The servers: the BMC keeps the server's own host number; with `shared` they alternate by it, so
  // that the cables of the others stay where they are when one of them leaves.
  for (const n of nodes) {
    add(`bmc-${n.index}`, n.hostname, t.bmc, ofServer(n) ?? freeId(`bmc-${n.index}`), near(siteRoom(siteOf(config, n.index)), Math.abs(n.hostId - first))); // prettier-ignore
    const ip = own(n.index);
    if (ip && placement !== 'none') ports.at(-1)!.address = ip;
  }

  // Storage outside the servers: two controllers per SAN (four for a mirrored pair), one
  // management port per NAS. Controller A on switch A, B on B.
  for (const p of planStorages(config)) {
    if (p.kind === 'shared-file')
      add(
        `nas-${p.id}`,
        withName(config, t.nas(p.id), `nas-${p.id}`),
        t.mgmt,
        freeId(`nas-${p.id}`),
        0,
      );
    if (p.kind !== 'shared-block') continue;
    const arrays = p.main && isMetro(config.storage) ? ['A', 'B'] : [''];
    for (const array of arrays)
      ['A', 'B'].forEach((c, i) =>
        add(
          `san-${p.id}${array}-${c}`,
          withName(config, t.san(p.id, array), `san-${p.id}${array}`),
          t.controller(c),
          freeId(`san-${p.id}${array}-${c}`),
          i % switches,
        ),
      );
  }

  // Backup hosts on site, next to the backup server's switch.
  for (const h of backupHosts(config))
    if (!(h === 'pbs' && config.backup.pbsPlacement === 'remote'))
      add(
        `bmc-${h}`,
        withName(config, t.backupHost[h], h),
        t.bmc,
        freeId(`bmc-${h}`),
        backupSwitch(config),
      );

  // The switches of a Fibre Channel SAN are looked after over Ethernet as well.
  for (const p of planStorages(config))
    if (onHba(p) && p.blockProtocol !== 'sas')
      for (let i = 0; i < (p.paths > 1 ? 2 : 1); i++) {
        const id = `fc-${p.id}-${i}`;
        add(id, withName(config, MESSAGES[locale].engine.racks.fcSwitch(i + 1), id), t.mgmt, freeId(id), i % switches); // prettier-ignore
      }

  const without = new Set(config.network.oob.noPort);
  return { placement, subnet, vlan, on, ports: [...ports, ...switchPorts].filter((p) => !without.has(p.id)) }; // prettier-ignore
}

/** The numbers in this network that something of the design has, whatever it is. */
function numbersIn(
  config: ProjectConfig,
  subnet: string,
  nodes: readonly { hostId: number }[],
): Set<number> {
  const { network } = parseCidr(subnet);
  const rest = { ...config, network: { ...config.network, oob: undefined } };
  const entered = JSON.stringify(rest).match(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/g) ?? [];
  return new Set([
    ...nodes.map((n) => n.hostId),
    ...entered.filter((ip) => containsIp(subnet, ip)).map((ip) => ipToInt(ip) - network),
  ]);
}

/**
 * `.11` has its controller at `.111`, with room for the largest cluster in the smaller networks too.
 * It goes by the network alone, so that no number moves when a server or a device comes.
 */
const shiftOf = (first: number, size: number): number =>
  [100, 50].find((by) => first + by + MAX_NODES < size) ?? 0;

/** Somebody entered this address, or it was read: it is not one the plan counted. */
export const isEntered = ({ network }: ProjectConfig, p: OobPort): boolean =>
  p.address !== null &&
  [
    network.oob.addresses?.[p.id.replace(/^bmc-(?=\d+$)/, '')],
    network.oob.given?.[p.id],
    network.devices?.find((d) => d.device === p.id)?.address,
  ].includes(p.address);

/**
 * The ports with the address they really have: of a cluster others have set up only what somebody
 * entered or read, a number made up helps nobody there.
 */
export const realPorts = (config: ProjectConfig, locale: Locale = 'en'): OobPort[] =>
  oobPlan(config, locale).ports.filter(
    (p) => !config.meta.running || config.meta.built || isEntered(config, p),
  );

/** Ports cabled to cluster switch `index` (`shared`). */
export const oobOnSwitch = (p: OobPlan, index: number): OobPort[] =>
  p.ports.filter((x) => x.switch === index);

/** Cables the OOB network needs: to the OOB switch, or to the cluster switches. */
export const oobCables = (p: OobPlan): number => p.ports.filter((x) => x.cabled).length;

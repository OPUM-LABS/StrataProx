// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { controllerOf, hasTwoControllers } from '../model/nasControllers.ts';
import type { NicSpeed, ProjectConfig, SwitchId } from '../model/schema.ts';
import { MAX_DEVICE_PORTS } from '../model/schema.ts';
import { lacpAcross } from '../model/switches.ts';
import { deviceCables, type CableRun } from './cables.ts';
import { deviceSwitches } from './switchFailure.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import type { Plugged, SwitchFace } from './switchFaces.ts';

/**
 * The ports of the devices beside the servers: how many there are, and which work together. A backup
 * server or a NAS with several is planned as one bond, as it has one address. A SAN is reached over
 * each of its paths by itself, so it has none. Pure.
 */

type Bond = { ports: number[]; lacp?: true };
interface Ports {
  count: number;
  bonds: Bond[];
}

const hasBonds = (key: string) => !key.startsWith('san-');

/** Its ports as somebody said, or as StrataProx plans them. */
export function portsOfDevice(config: ProjectConfig, key: string, usual: number): Ports {
  const own = config.network.devicePorts?.[key];
  if (own)
    return {
      count: own.count,
      bonds: own.bonds
        .map((b) => ({ ...b, ports: b.ports.filter((p) => p <= own.count) }))
        .filter((b) => b.ports.length > 1),
    };
  const all = Array.from({ length: usual }, (_, i) => i + 1);
  if (hasTwoControllers(config, key)) {
    const half = usual / 2;
    const each = [all.slice(0, half), all.slice(half)].filter((ports) => ports.length > 1);
    return { count: usual, bonds: each.map((ports) => ({ ports })) };
  }
  return { count: usual, bonds: hasBonds(key) && usual > 1 ? [{ ports: all }] : [] };
}

/** Whether the switches these ports go to can use all of them at once. */
export function canLacpFor(config: ProjectConfig, key: string, ports: readonly number[]): boolean {
  const { count } = portsOfDevice(config, key, 2);
  const [device, id] = key.startsWith('nas-') ? (['nas', key.slice(4)] as const) : [key as 'pbs' | 'veeam', undefined]; // prettier-ignore
  const homes = deviceSwitches(config, device, count, id);
  const at = [...new Set(ports.map((p) => homes[(p - 1) % homes.length]!))];
  return lacpAcross(config, at);
}

/** At which of its two controllers port `n` is; null = it has one. */
export const controllerAt = (
  config: ProjectConfig,
  key: string,
  count: number,
  n: number,
): 1 | 2 | null =>
  hasTwoControllers(config, key) ? controllerOf(portsOfDevice(config, key, count), n) : null;

/** Those that work with port `n`, itself included; `first`: the device is reached at them. */
export function deviceLink(
  config: ProjectConfig,
  key: string,
  count: number,
  n: number,
): { ports: number[]; first: boolean; lag: string | null } {
  const { bonds } = portsOfDevice(config, key, count);
  const at = bonds.findIndex((b) => b.ports.includes(n));
  const ports = bonds[at]?.ports ?? [n];
  return {
    ports,
    // Each path of a SAN has an address.
    // The other controller takes the address over: its ports need the same networks.
    first: !hasBonds(key) || ports.includes(1) || hasTwoControllers(config, key),
    lag: bonds[at]?.lacp && canLacpFor(config, key, ports) ? `bond${at}` : null,
  };
}

const KEY = /^((?:pbs|veeam|nas-|san-).*)\/(\d+)$/;

/** The LAG of a cable whose device has more ports than the one it is reached at. */
export function lagOfDevice(config: ProjectConfig, c: Plugged): string | null {
  const m = c.of === 'device' && KEY.exec(c.key);
  if (!m || !config.network.devicePorts?.[m[1]!]) return null;
  const { lag } = deviceLink(config, m[1]!, 0, Number(m[2]));
  return lag && `${c.device}-${lag}`;
}

/** The cables that carry the same VLANs as this one: those of its bond. */
export function sameLink(config: ProjectConfig, key: string, all: readonly string[]): string[] {
  const m = KEY.exec(key);
  if (!m) return [key];
  const mine = all.filter((k) => KEY.exec(k)?.[1] === m[1]);
  const { ports } = deviceLink(config, m[1]!, mine.length, Number(m[2]));
  return mine.filter((k) => ports.includes(Number(KEY.exec(k)![2])));
}

export interface DevicePort {
  /** Counted from 1. */
  n: number;
  cable: Plugged;
  on: SwitchId;
  /** '' = it is in no port of the switch. */
  at: string;
}
export interface DeviceFace {
  /** `pbs`, `nas-main`, `san-main`. */
  key: string;
  run: CableRun;
  title: string;
  speed: NicSpeed;
  /** Ports that work together, or one by itself; the first one is where it is reached. */
  links: { name: string; ports: DevicePort[]; lacp: boolean }[];
  /** A SAN has a port for each path, which is said at the storage. */
  fixed: boolean;
}

/** The backup servers, NAS and SANs that are plugged into the switches. */
export function deviceFaces(
  config: ProjectConfig,
  plan: NetworkPlan,
  faces: readonly SwitchFace[],
): DeviceFace[] {
  return deviceCables(config, plan).flatMap((run): DeviceFace[] => {
    const key = run.key!;
    if (!KEY.test(`${key}/1`)) return [];
    const found = new Map<string, DevicePort[]>();
    for (const f of faces)
      for (const cable of f.cables) {
        const m = KEY.exec(cable.key);
        if (cable.of !== 'device' || m?.[1] !== key) continue;
        const at = f.ports.find((p) => p.cable?.key === cable.key)?.label ?? '';
        const port = { n: Number(m[2]), cable, on: f.id, at };
        // The two arrays of a mirrored SAN are two devices.
        found.set(cable.device, [...(found.get(cable.device) ?? []), port]);
      }
    return [...found].map(([title, list]) => {
      const ports = list.toSorted((a, b) => a.n - b.n);
      const { bonds } = portsOfDevice(config, key, run.count);
      const done = new Set<number>();
      const links = ports.flatMap((p) => {
        if (done.has(p.n)) return [];
        const i = bonds.findIndex((b) => b.ports.includes(p.n));
        const mine = i < 0 ? [p] : ports.filter((x) => bonds[i]!.ports.includes(x.n));
        mine.forEach((x) => done.add(x.n));
        const name = i < 0 ? p.cable.port || '1' : `bond${i}`;
        return [{ name, ports: mine, lacp: !!bonds[i]?.lacp }];
      });
      return { key, run, title, speed: run.speed, links, fixed: !hasBonds(key) };
    });
  });
}

function withPorts(c: ProjectConfig, key: string, usual: number, edit: (p: Ports) => Ports) {
  const next = edit(portsOfDevice(c, key, usual));
  const network = { ...c.network, devicePorts: { ...c.network.devicePorts, [key]: next } };
  return { ...c, network };
}

/** `usual`: so many it has now. More ports join the bond it is reached at. */
export const withDevicePortCount = (
  c: ProjectConfig,
  key: string,
  usual: number,
  count: number,
): ProjectConfig =>
  count < 1 || count > MAX_DEVICE_PORTS
    ? c
    : withPorts(c, key, usual, (p) => {
        const more = Array.from(
          { length: Math.max(0, count - p.count) },
          (_, i) => p.count + 1 + i,
        );
        const first = p.bonds.find((b) => b.ports.includes(1));
        const bonds = p.bonds
          .map((b) => ({
            ...b,
            ports: [...b.ports, ...(b === first ? more : [])].filter((x) => x <= count),
          })) // prettier-ignore
          .filter((b) => b.ports.length > 1);
        return {
          count,
          bonds: !first && p.count === 1 && count > 1 ? [{ ports: [1, ...more] }] : bonds,
        };
      });

/** These ports work as one; whoever was with one of them stays with the rest. */
export const withDeviceBond = (
  c: ProjectConfig,
  key: string,
  usual: number,
  ports: readonly number[],
): ProjectConfig =>
  ports.length < 2
    ? c
    : withPorts(c, key, usual, (p) => ({
        count: p.count,
        bonds: [
          ...p.bonds
            .map((b) => ({ ...b, ports: b.ports.filter((x) => !ports.includes(x)) }))
            .filter((b) => b.ports.length > 1),
          { ports: [...ports].sort((a, b) => a - b) },
        ].sort((a, b) => a.ports[0]! - b.ports[0]!),
      }));

/** Its ports work on their own again. */
export const withoutDeviceBond = (c: ProjectConfig, key: string, usual: number, port: number) =>
  withPorts(c, key, usual, (p) => ({
    ...p,
    bonds: p.bonds.filter((b) => !b.ports.includes(port)),
  }));

export const withDeviceLacp = (
  c: ProjectConfig,
  key: string,
  usual: number,
  port: number,
  lacp: boolean,
): ProjectConfig =>
  withPorts(c, key, usual, (p) => ({
    ...p,
    bonds: p.bonds.map((b) =>
      b.ports.includes(port) ? { ports: b.ports, ...(lacp && { lacp: true as const }) } : b,
    ),
  }));

/** As StrataProx plans it. */
export function withUsualPorts(c: ProjectConfig, key: string): ProjectConfig {
  const devicePorts = { ...c.network.devicePorts };
  delete devicePorts[key];
  const network = { ...c.network, devicePorts };
  if (Object.keys(devicePorts).length === 0) Reflect.deleteProperty(network, 'devicePorts');
  return { ...c, network };
}

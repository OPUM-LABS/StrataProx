// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement, maintenanceNet } from '../model/maintenance.ts';
import { containsIp, intToIp, ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { indexOfKey, letterOf } from '../model/switches.ts';
import { planDevices, withDeviceAddresses } from './addressPlan.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { oobPlan } from './oobPlan.ts';

/**
 * Addresses that stay with their device, and those that follow their network. Whoever has typed an
 * address into a device must find it on the next printout (test round 10). Pure.
 */

/** Switches are the same one by their letter: their numbers move up when one goes. */
const deviceOf = (c: ProjectConfig, id: string): string => {
  const index = indexOfKey(id);
  return index === null ? id : `switch ${letterOf(c, index)}`;
};

const withHosts = (c: ProjectConfig, hosts: Record<string, number>): ProjectConfig => {
  const oob = { ...c.network.oob, hosts };
  if (Object.keys(hosts).length === 0) delete (oob as Partial<typeof oob>).hosts;
  return { ...c, network: { ...c.network, oob } };
};

const numbers = (c: ProjectConfig): Map<string, { id: string; host: number }> => {
  const { network } = parseCidr(maintenanceNet(c).subnet);
  return new Map(
    oobPlan(c)
      // What somebody entered stays anyway.
      .ports.filter((p) => p.address && !/^bmc-\d+$/.test(p.id) && !c.network.oob.given?.[p.id])
      .map((p) => [deviceOf(c, p.id), { id: p.id, host: ipToInt(p.address!) - network }]),
  );
};

/** The ports for remote maintenance keep their numbers when something comes or goes beside them. */
export function withMaintenanceKept(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  if (before.network.oob.placement === 'none' || after.network.oob.placement === 'none')
    return after;
  const was = numbers(before);
  const same = (c: ProjectConfig) => [...numbers(c)].every(([k, v]) => (was.get(k)?.host ?? v.host) === v.host); // prettier-ignore
  const plain = after.network.oob.hosts ? withHosts(after, {}) : after;
  if (same(plain)) return plain;
  const now = numbers(plain);
  const hosts = Object.fromEntries(
    [...now].flatMap(([k, { id }]) => {
      const old = was.get(k);
      return old ? [[id, old.host] as const] : [];
    }),
  );
  return withHosts(plain, hosts);
}

/** The same last number in another network; an address of elsewhere stays. */
function follow(ip: string, from: string, to: string): string {
  if (!ip || !containsIp(from, ip)) return ip;
  const { network, size } = parseCidr(to);
  const host = (ipToInt(ip) - parseCidr(from).network) % size;
  return host === 0 || host === size - 1 ? ip : intToIp(network + host);
}

/**
 * A network got another subnet: the gateway and the devices entered in it go along, and so does the
 * network the servers are looked after from. Only what was in the old one.
 */
export function withNetworkMoved(
  before: ProjectConfig,
  after: ProjectConfig,
  role: TrafficRole,
): ProjectConfig {
  const from = before.network.addressing.vlans[role].subnet;
  const to = after.network.addressing.vlans[role].subnet;
  if (networkCidr(from) === networkCidr(to)) return after;
  const to2 = (ip: string) => follow(ip, from, to);
  /** What stands outside of the design, such as a time server: never onto something in it. */
  const beside = (ip: string) => {
    const at = to2(ip);
    if (at === ip) return ip;
    const plan = planNetwork(after);
    const taken = new Set([
      ...allNodes(after).map((n) => roleIp(plan, 'management', n)),
      ...planDevices(next, plan).map((d) => d.address),
    ]);
    return taken.has(at) ? ip : at;
  };
  const moved = planDevices(before, planNetwork(before)).flatMap((d) => {
    const at = d.address && d.network?.role === role ? to2(d.address) : d.address;
    return at === d.address ? [] : [{ ref: d.ref, address: at }];
  });
  const next = moved.length > 0 ? withDeviceAddresses(after, moved) : after;
  if (role !== 'management') return next;
  const { addressing, oob } = next.network;
  // Controllers in this network go along as well.
  const along = <T extends Record<string, string>>(list: T | undefined) =>
    list && (Object.fromEntries(Object.entries(list).map(([k, ip]) => [k, to2(ip)])) as T);
  const ports = inManagement(before) && { ...(oob.addresses && { addresses: along(oob.addresses)! }), ...(oob.given && { given: along(oob.given)! }) }; // prettier-ignore
  const { security } = next;
  const named = security.sourceNames ?? {};
  const old = networkCidr(from);
  const source = (cidr: string) =>
    cidr.includes('/')
      ? networkCidr(cidr) === old && cidr.split('/')[1] === old.split('/')[1]
        ? networkCidr(to)
        : cidr
      : to2(cidr);
  return {
    ...next,
    network: {
      ...next.network,
      ...(ports && { oob: { ...oob, ...ports } }),
      addressing: {
        ...addressing,
        gateway: to2(addressing.gateway),
        dnsServer: to2(addressing.dnsServer),
        ...(addressing.timeServers && {
          timeServers: addressing.timeServers.map((x) => (/^[\d.]+$/.test(x) ? beside(x) : x)),
        }),
      },
    },
    monitoring: { ...next.monitoring, server: beside(next.monitoring.server) },
    security: {
      ...security,
      syslogServer: beside(security.syslogServer),
      adminSources: [...new Set(security.adminSources.map(source))],
      ...(security.sourceNames && {
        sourceNames: Object.fromEntries(Object.entries(named).map(([k, v]) => [source(k), v])),
      }),
    },
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { containsIp, hostIp, intToIp, ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { allNodes, nodeIp } from './networkRenderer.ts';
import { withVlan } from './networks.ts';

/**
 * The network a machine without Proxmox VE reported from. Its address there is one of a DHCP server
 * and never becomes the server's; but most often the server will run in that network. Pure.
 */
export interface ReportedFrom {
  /** Its address with the prefix. */
  cidr: string;
  gateway: string | null;
  dns: string | null;
}

const IP = /^(\d{1,3}\.){3}\d{1,3}$/;
const isIp = (s: string | null): s is string =>
  !!s && IP.test(s) && s.split('.').every((o) => Number(o) <= 255);

export function reportedFrom({ management: m, dns }: ServerFacts): ReportedFrom | null {
  const [address = '', prefix = ''] = m?.cidr.split('/') ?? [];
  // Smaller ones have no room for servers, larger ones are none.
  if (!isIp(address) || !(Number(prefix) >= 8 && Number(prefix) <= 29)) return null;
  const gateway = isIp(m!.gateway) ? m!.gateway : null;
  return { cidr: `${address}/${Number(prefix)}`, gateway, dns: isIp(dns) ? dns : null };
}

export interface OtherNetwork {
  subnet: string;
  gateway: string;
  dns: string;
}

const management = (config: ProjectConfig) => config.network.addressing.vlans.management.subnet;

/** The network most of them reported from, when the design plans the servers in another one. */
export function otherNetwork(
  config: ProjectConfig,
  from: readonly ReportedFrom[],
): OtherNetwork | null {
  const count = new Map<string, number>();
  for (const f of from) {
    const net = networkCidr(f.cidr);
    count.set(net, (count.get(net) ?? 0) + 1);
  }
  const subnet = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!subnet || subnet === networkCidr(management(config))) return null;
  const mine = from.filter((f) => networkCidr(f.cidr) === subnet);
  // Without a router there, the first address, as in every new design.
  const gateway =
    mine.find((f) => f.gateway && containsIp(subnet, f.gateway))?.gateway ?? hostIp(subnet, 1)!;
  return { subnet, gateway, dns: mine.find((f) => f.dns)?.dns ?? gateway };
}

/** The design with its servers in this network, the first one at `first`. */
export function withServersIn(
  config: ProjectConfig,
  net: OtherNetwork,
  first: string,
): ProjectConfig {
  const c = withVlan(config, 'management', { subnet: net.subnet });
  const firstHostId = ipToInt(first) - parseCidr(net.subnet).network;
  const { gateway, dns: dnsServer } = net;
  const addressing = { ...c.network.addressing, gateway, dnsServer, firstHostId };
  return { ...c, network: { ...c.network, addressing } };
}

/** The addresses the servers get when the first one has `first`. */
export function addressesFrom(config: ProjectConfig, net: OtherNetwork, first: string): string[] {
  const next = withServersIn(config, net, first);
  return allNodes(next).flatMap((n) => nodeIp(n, 'management', net.subnet) ?? []);
}

/** Why the servers cannot count up from `first`, or null. */
export function firstProblem(
  config: ProjectConfig,
  net: OtherNetwork,
  first: string,
  /** The highest number the first server can have. */
  highest: number,
): 'address' | 'outside' | 'highest' | 'gateway' | null {
  if (!isIp(first)) return 'address';
  const { network, size } = parseCidr(net.subnet);
  const id = ipToInt(first) - network;
  const count = allNodes(config).length;
  if (id < 1 || id + count - 1 >= size - 1) return 'outside';
  if (id > highest) return 'highest';
  return addressesFrom(config, net, first).includes(net.gateway) ? 'gateway' : null;
}

/** What to suggest for the first server: as planned so far, where that fits. */
export function firstIn(config: ProjectConfig, net: OtherNetwork): string {
  const { network, size } = parseCidr(net.subnet);
  const count = allNodes(config).length;
  const { firstHostId: id } = config.network.addressing;
  return intToIp(network + (id + count - 1 < size - 1 ? id : 2));
}

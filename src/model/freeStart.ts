// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from './schema.ts';
import { sameStart } from './startValues.ts';

/**
 * Other values than those every design begins with, for a further cluster of the same customer:
 * networks, VLANs, names and VM IDs that no other one has (engine/clusterFit.ts finds them). Pure.
 */

/** What a further cluster can begin with, without meeting the others. */
export interface FreeStart {
  /** Second part of the addresses: `10.<net>.10.0/24`. */
  net: number;
  /** Added to every VLAN of a new design. */
  vlans: number;
  /** Servers are called `<prefix>1`. */
  prefix: string;
  /** Number of the first server where all clusters go by one pattern; missing = as it is. */
  start?: number;
  clusterName: string;
  vmIds: { from: number; to: number };
}

/** Every design begins in `10.10.0.0/16`. */
export const FIRST_NET = 10;

/** A new design with these values instead of those every design begins with. */
export function withFreeStart(config: ProjectConfig, free: FreeStart): ProjectConfig {
  const next = structuredClone(config);
  const move = (address: string) =>
    address.replace(new RegExp(`^10\\.${FIRST_NET}\\.`), `10.${free.net}.`);
  const { network, cluster } = next;
  const { addressing, oob, sdn } = network;
  addressing.gateway = move(addressing.gateway);
  addressing.dnsServer = move(addressing.dnsServer);
  addressing.nodeNamePrefix = free.prefix;
  if (free.start !== undefined) network.naming.start = free.start;
  for (const v of Object.values(addressing.vlans)) {
    v.subnet = move(v.subnet);
    if (v.id !== null) v.id += free.vlans;
  }
  oob.subnet = move(oob.subnet);
  if (oob.vlan !== null) oob.vlan += free.vlans;
  for (const v of sdn.vnets) {
    v.subnet = move(v.subnet);
    if (v.gateway) v.gateway = move(v.gateway);
    v.tag += free.vlans;
  }
  cluster.clusterName = free.clusterName;
  cluster.vmIds = free.vmIds;
  return next;
}

/**
 * What a design began with, when it is still exactly that; `fresh` = one without others. Names,
 * domain and time servers can be those of the company (startValues.ts), so they do not count.
 */
export function begunWith(config: ProjectConfig, plain: ProjectConfig): ProjectConfig {
  const fresh = sameStart(config, plain);
  const { addressing } = config.network;
  const { vmIds, clusterName } = config.cluster;
  const net = Number(/^10\.(\d+)\./.exec(addressing.vlans.management.subnet)?.[1] ?? NaN);
  if (!vmIds || Number.isNaN(net)) return fresh;
  const vlans =
    (addressing.vlans.corosync0.id ?? 0) - (fresh.network.addressing.vlans.corosync0.id ?? 0);
  return withFreeStart(fresh, {
    net,
    vlans,
    prefix: addressing.nodeNamePrefix,
    clusterName,
    vmIds,
  });
}

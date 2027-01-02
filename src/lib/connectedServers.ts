// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planNetwork } from '../engine/networkGenerator.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import { checkPeers } from '../engine/verifyServers.ts';
import type { ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';
import { splitAddress, type ServiceServer } from './serviceTypes.ts';

/**
 * Which connected servers belong to a project. StrataProx keeps one list for all projects, but a
 * page of a project shows only its own: the read of another cluster must not get into it. Pure.
 */

type Of = Pick<ProjectData, 'config' | 'servers' | 'follows' | 'followsBackup'>;
type Connected = Pick<ServiceServer, 'id' | 'address' | 'last'>;

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const short = (host: string) => host.toLowerCase().split('.')[0]!;

/** What is known of the project's servers: from their reads, else from the design. */
function known({ config, servers }: Of) {
  const reads = Object.values(currentReads(servers));
  const hosts = new Set([
    ...allNodes(config).map((n) => short(n.hostname)),
    ...reads.map((f) => short(f.host)),
  ]);
  if (reads.length === 0) {
    const { gateway } = config.network.addressing;
    const planned = checkPeers(config, planNetwork(config)).map((a) => a.split(':')[0]!);
    return {
      hosts,
      cluster: new Set([config.cluster.clusterName]),
      addresses: new Set(planned.filter((a) => a !== gateway)),
    };
  }
  return {
    hosts,
    cluster: new Set(reads.flatMap((f) => (f.cluster ? [f.cluster.name] : []))),
    addresses: new Set(
      reads
        .flatMap((f) => [
          f.management?.cidr ?? '',
          ...(f.live?.ifaces ?? []).flatMap((i) => i.addrs),
        ])
        .map((a) => a.split('/')[0]!)
        .filter(Boolean),
    ),
  };
}

/** The connected servers of the project, and those of others. */
export function ownServers<T extends Connected>(
  connected: readonly T[],
  project: Of,
): { own: T[]; others: T[] } {
  const k = known(project);
  const isOwn = (s: T): boolean => {
    if (s.id === project.follows || s.id === project.followsBackup) return true;
    if (s.last?.backup) return splitAddress(s.address)?.host === project.config.backup.pbsAddress;
    // Another cluster can have the same addresses, for example in a lab.
    const name = s.last?.name ?? '';
    const named = k.cluster.has(name) || k.hosts.has(short(name));
    if (name && !named) return false;
    const host = splitAddress(s.address)?.host ?? s.address;
    return IPV4.test(host) ? k.addresses.has(host) : k.hosts.has(short(host)) || named;
  };
  return { own: connected.filter(isOwn), others: connected.filter((s) => !isOwn(s)) };
}

/** The project's server that a new connection takes the place of: none, or one that is gone. */
export const followsNone = (follows: string | undefined, connected: readonly Connected[]) =>
  !follows || !connected.some((s) => s.id === follows);

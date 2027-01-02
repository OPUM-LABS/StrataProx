// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isRouterPair } from '../model/router.ts';
import {
  RouterSchema,
  type Device,
  type ProjectConfig,
  type RouterConfig,
} from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { readGuests } from './guestLoad.ts';

/**
 * A firewall StrataProx knows already: a VM on the cluster with the address of the gateway or the
 * name of a firewall, or a device it reads. It only suggests it; somebody has to agree. Pure.
 */

export interface RouterFound {
  /** `address`: it has the gateway's; `name`: it is called like one; `device`: it is connected. */
  by: 'address' | 'name' | 'device';
  /** What it is called, with the number of a VM. */
  names: string[];
  router: RouterConfig;
  /** Its connection in the self-hosted StrataProx. */
  connection?: string;
}

const CALLED =
  /opnsense|pfsense|ipfire|openwrt|vyos|fortigate|fortios|sophos|sonicwall|untangle|routeros|firewall|(?:^|[^a-z])fw\d*(?:$|[^a-z])/i;
/** Makers of firewalls and nothing else, as in deviceMakers.ts. */
const MAKERS = new Set(['checkpoint', 'fortinet', 'ipfire', 'opnsense', 'paloalto', 'pfsense', 'sonicwall', 'sophos', 'watchguard']); // prettier-ignore

const firewall = (given: Partial<RouterConfig>): RouterConfig =>
  RouterSchema.parse({ kind: 'firewall', ...given });

export function routerFound(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  devices: readonly Device[] = [],
  /** The connected firewalls, by the ID of their connection. */
  connected: ReadonlyMap<string, string> = new Map(),
): RouterFound | null {
  const vms = (readGuests(config, servers)?.guests ?? []).filter((g) => g.type === 'vm');
  const { gateway } = config.network.addressing;
  const named = vms.filter((g) => CALLED.test(g.name));
  const holder = vms.find((g) => g.check?.addresses?.some((a) => a.split('/')[0] === gateway));
  const asVm = (by: 'address' | 'name', list: typeof vms): RouterFound => ({
    by,
    names: list.map((g) => `${g.name} (${g.id})`),
    router: firewall({ place: 'vm', pair: list.length === 2, guests: list.map((g) => g.id) }),
  });
  if (holder) {
    // Two of them share that address; the other one is known by its name.
    const other = named.filter((g) => g.id !== holder.id);
    return asVm('address', CALLED.test(holder.name) && other.length === 1 ? [holder, ...other] : [holder]); // prettier-ignore
  }
  // More than two are something else, e.g. a lab.
  if (named.length === 1 || named.length === 2) return asVm('name', named);
  const mine = devices.flatMap((d) => {
    const name = d.connection === undefined ? undefined : connected.get(d.connection);
    if (name) return [{ name, connection: d.connection }];
    return d.hand && MAKERS.has(d.hand.maker) ? [{ name: d.hand.name, connection: undefined }] : [];
  });
  if (mine.length !== 1 && mine.length !== 2) return null;
  const { connection } = mine[0]!;
  return {
    by: 'device',
    names: mine.map((d) => d.name),
    router: firewall({ pair: mine.length === 2 }),
    ...(connection ? { connection } : {}),
  };
}

/** Whether there is something new in it for what the design says already. */
export const tellsMore = (router: RouterConfig | undefined, found: RouterFound): boolean =>
  !router ||
  (router.kind === 'firewall' &&
    router.place === 'vm' &&
    found.router.place === 'vm' &&
    router.guests.length < (isRouterPair({ ...router, kind: 'firewall' }) ? found.router.guests.length : 1)); // prettier-ignore

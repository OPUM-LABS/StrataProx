// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { deviceName } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { readGuests } from './guestLoad.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { isEntered, oobPlan } from './oobPlan.ts';
import { rackPlan } from './rackPlan.ts';
import { serverStates, type Known, type ServerIs } from './serverState.ts';
import { serverUpdates, type ServerUpdates } from './updateRound.ts';

/**
 * Everything the project knows about one server, in one place: where it is, what it is, how full
 * it is and what waits on it. What nobody told stays null, so that no page takes it for zero. Pure.
 */

export interface ServerView {
  node: number;
  host: string;
  /** The name somebody gave the machine, '' = none. */
  label: string;
  /** Of its web interface and SSH; `read` = the server said so itself. */
  address: string | null;
  addressRead: boolean;
  /** Of its remote maintenance; only planned, as no server tells it. */
  bmc: string | null;
  /** Somebody entered it, or it was read. */
  bmcReal: boolean;
  facts: ServerFacts | null;
  /** How it is, as every page and paper says it. */
  is: ServerIs;
  guests: LiveGuest[] | null;
  /** RAM its running guests may take, in GB. */
  guestGb: number | null;
  updates: ServerUpdates['updates'];
  /** `Rack A1, unit 12`; null = not placed. */
  rack: { name: string; from: number; to: number } | null;
}

export function serverViews(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
  known: Known = {},
): ServerView[] {
  const reads = currentReads(servers);
  const plan = planNetwork(config);
  const guests = readGuests(config, servers)?.guests ?? null;
  const states = new Map(serverStates({ ...known, config, servers }).map((s) => [s.node, s.is]));
  const updates = serverUpdates(config, servers);
  const bmc = oobPlan(config, locale).ports;
  const racks = rackPlan(config, locale)?.racks ?? [];
  return allNodes(config).map((n) => {
    const facts = reads[String(n.index)] ?? null;
    const host = facts?.host || n.hostname;
    const own = facts?.management?.cidr.split('/')[0];
    const console1 = bmc.find((p) => p.cabled && p.id === `bmc-${n.index}` && p.address);
    const mine = guests && guests.filter((g) => g.node === host).sort((a, b) => a.id - b.id);
    const rack = racks.find((r) => r.devices.some((d) => d.key === `server-${n.index}`));
    const placed = rack?.devices.find((d) => d.key === `server-${n.index}`);
    return {
      ...{ node: n.index, host, facts, guests: mine },
      label: deviceName(config, `server-${n.index}`) ?? '',
      address: own ?? roleIp(plan, 'management', n) ?? null,
      addressRead: own !== undefined,
      bmc: console1?.address ?? null,
      bmcReal: console1 !== undefined && isEntered(config, console1),
      is: states.get(n.index)!,
      guestGb: mine && mine.filter((g) => g.running).reduce((sum, g) => sum + g.memoryGb, 0),
      updates: updates.find((u) => u.node === n.index)?.updates ?? null,
      rack:
        rack && placed
          ? { name: rack.name, from: placed.at, to: placed.at + placed.units - 1 }
          : null,
    };
  });
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { hostIp } from '../lib/ipv4.ts';
import { inManagement, maintenanceNet } from '../model/maintenance.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { indexOfKey } from '../model/switches.ts';
import { oobPlan, realPorts } from './oobPlan.ts';
import { routedNetworks } from './router.ts';
import { planNetwork } from './networkGenerator.ts';

/**
 * Remote maintenance goes into another network, or its ports get other addresses: what that means for
 * each of them. The order is what keeps somebody from locking themselves out (round 32). Pure.
 */
export interface PortMove {
  id: string;
  device: string;
  port: string;
  /** null = nobody has entered it. */
  from: string | null;
  to: string | null;
}

/** The ports that get another address or another VLAN; the switches last, as the way goes over them. */
export function maintenanceMoves(
  before: ProjectConfig,
  after: ProjectConfig,
  locale: Locale = 'en',
): PortMove[] {
  if (before.network.oob.placement === 'none' || after.network.oob.placement === 'none') return [];
  const was = new Map(realPorts(before, locale).map((p) => [p.id, p.address]));
  const is = new Map(realPorts(after, locale).map((p) => [p.id, p.address]));
  const had = new Set(oobPlan(before).ports.map((p) => p.id));
  const sameVlan = maintenanceNet(before).id === maintenanceNet(after).id;
  return oobPlan(after, locale)
    .ports.filter(
      (p) => had.has(p.id) && !(sameVlan && (was.get(p.id) ?? null) === (is.get(p.id) ?? null)),
    ) // prettier-ignore
    .map((p) => ({
      id: p.id,
      device: p.device,
      port: p.port,
      from: was.get(p.id) ?? null,
      to: is.get(p.id) ?? null,
    })) // prettier-ignore
    .toSorted((a, b) => Number(indexOfKey(a.id) !== null) - Number(indexOfKey(b.id) !== null));
}

/** One line for each, to work through with. */
export function moveLines(before: ProjectConfig, after: ProjectConfig, locale: Locale): string[] {
  const t = MESSAGES[locale].engine.change.maintenance;
  const moves = maintenanceMoves(before, after, locale);
  const { id, subnet } = maintenanceNet(after);
  const routed = routedNetworks(after, planNetwork(after)).find((n) => n.key === 'oob');
  const gateway = inManagement(after) ? after.network.addressing.gateway : routed && routed.by !== 'none' ? hostIp(subnet, 1) : null; // prettier-ignore
  return [
    t.net(subnet, id),
    gateway ? t.gateway(gateway) : t.noGateway,
    ...moves.map((m) => t.line(`${m.device} (${m.port})`, m.from ?? t.unknown, m.to ?? t.open)),
  ];
}

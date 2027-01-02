// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { derive, allCompute } from './derive.ts';
import type { ProjectConfig, SubscriptionTier } from './schema.ts';

/**
 * Proxmox subscriptions for the plan and their list price. Proxmox VE is licensed per
 * occupied physical CPU socket, with one level for a whole cluster; Proxmox Backup Server
 * per backup server. Cores do not count. Pure.
 *
 * Prices: proxmox.com (pages below), EUR per year, net. Update both the numbers and the
 * date together; the app never fetches them.
 */
export const PRICES_AS_OF = '2026-12-19';
export const PVE_PRICING_URL =
  'https://www.proxmox.com/en/products/proxmox-virtual-environment/pricing';
export const PBS_PRICING_URL = 'https://www.proxmox.com/en/products/proxmox-backup-server/pricing';

export const TIERS = ['community', 'basic', 'standard', 'premium'] as const;

/** Product names, the same in every language. */
export const TIER_NAME: Record<SubscriptionTier, string> = {
  community: 'Community',
  basic: 'Basic',
  standard: 'Standard',
  premium: 'Premium',
};

interface TierTerms {
  /** EUR per unit and year, net. */
  price: number;
  /** Support tickets per year; null = unlimited, 0 = no support. */
  tickets: number | null;
  /** First response to critical requests, in hours; a business day for Basic. */
  response: '1d' | '4h' | '2h' | null;
}

export const PVE_TERMS: Record<SubscriptionTier, TierTerms> = {
  community: { price: 120, tickets: 0, response: null },
  basic: { price: 370, tickets: 3, response: '1d' },
  standard: { price: 550, tickets: 10, response: '4h' },
  premium: { price: 1100, tickets: null, response: '2h' },
};

export const PBS_TERMS: Record<SubscriptionTier, TierTerms> = {
  community: { price: 560, tickets: 0, response: null },
  basic: { price: 1120, tickets: 5, response: '1d' },
  standard: { price: 2240, tickets: 15, response: '4h' },
  premium: { price: 4480, tickets: null, response: '2h' },
};

export type SubscriptionChoice = SubscriptionTier | 'none';

export const pveChoice = (config: ProjectConfig): SubscriptionChoice =>
  config.backup.repository === 'enterprise' ? config.backup.subscription : 'none';

export interface Licensing {
  servers: number;
  /** null = the servers differ. */
  socketsPerServer: number | null;
  /** Sockets of all servers: the Proxmox VE subscriptions to buy. */
  sockets: number;
  pve: { choice: SubscriptionChoice; perYear: number };
  /** null = the plan has no Proxmox Backup Server. */
  pbs: { choice: SubscriptionChoice; perYear: number } | null;
  /** EUR per year, net. */
  perYear: number;
}

export const pvePerYear = (choice: SubscriptionChoice, sockets: number): number =>
  choice === 'none' ? 0 : PVE_TERMS[choice].price * sockets;
export const pbsPerYear = (choice: SubscriptionChoice): number =>
  choice === 'none' ? 0 : PBS_TERMS[choice].price;

export function licensing(config: ProjectConfig): Licensing {
  const d = derive(config);
  const servers = d.nodeCount;
  const each = allCompute(config).map((c) => c.socketsPerNode);
  const sockets = each.reduce((sum, n) => sum + n, 0);
  const choice = pveChoice(config);
  const pve = { choice, perYear: pvePerYear(choice, sockets) };
  const { pbsSubscription } = config.backup;
  const pbs = d.usesPbs ? { choice: pbsSubscription, perYear: pbsPerYear(pbsSubscription) } : null;
  return {
    servers,
    socketsPerServer: each.every((n) => n === each[0]) ? each[0]! : null,
    sockets,
    pve,
    pbs,
    perYear: pve.perYear + (pbs?.perYear ?? 0),
  };
}

/** `€1,110` or `1.110 €`, without cents: list prices have none. */
export const formatEuro = (amount: number, locale: 'en' | 'de'): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(amount);

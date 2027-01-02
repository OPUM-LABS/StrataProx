// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, RouterConfig } from './schema.ts';

export type OwnRouter = RouterConfig & { kind: 'router' | 'firewall' };

/** The router or firewall as a part of its own; null when the switch does it, or nobody said. */
export function routerOf({ network }: ProjectConfig): OwnRouter | null {
  const { router } = network;
  return router && router.kind !== 'switch' ? { ...router, kind: router.kind } : null;
}

/** Whether it is a machine beside the servers. An internet router always is, and there is one. */
export const isRouterDevice = (r: OwnRouter): boolean =>
  r.kind === 'router' || r.place === 'device';
/** One firewall with a cable to each switch; of two, each has a switch of its own. */
export const routerOnBoth = (r: OwnRouter): boolean =>
  r.kind === 'firewall' && r.place === 'device' && !r.pair && r.bothSwitches === true;
export const isRouterPair = (r: OwnRouter): boolean => r.kind === 'firewall' && r.pair;

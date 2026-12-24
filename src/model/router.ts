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
export const isRouterPair = (r: OwnRouter): boolean => r.kind === 'firewall' && r.pair;

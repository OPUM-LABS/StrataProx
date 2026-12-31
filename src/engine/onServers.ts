import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { removeBridge } from './moreBridges.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { notThere } from './notThere.ts';

/**
 * The design of a cluster that runs, without the bridges and storages that no server has: what is
 * not there can neither fail nor be tested. Pure.
 */
export function onServers(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
): { config: ProjectConfig; plan: NetworkPlan } {
  if (!config.meta.running) return { config, plan };
  const { bridges, storages } = notThere(config, plan, servers);
  const less = [...bridges].reduce(removeBridge, config);
  // Nor can a storage fail that nobody has set up.
  const real =
    storages.size === 0
      ? less
      : {
          ...less,
          storage: {
            ...less.storage,
            extra: less.storage.extra.filter((e) => !storages.has(e.id)),
          },
        };
  return real === config ? { config, plan } : { config: real, plan: planNetwork(real) };
}

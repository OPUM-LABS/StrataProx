import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { type FailureScenario, type FailureSim, simulateFailure } from './failures.ts';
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

/**
 * A failure, simulated with what the servers have. A planned bridge that no server has is left out
 * there: whether its guests stand still nobody can tell, and that is said, not "everything goes on".
 */
export function simulateReal(
  config: ProjectConfig,
  plan: NetworkPlan,
  real: { config: ProjectConfig; plan: NetworkPlan },
  scenario: FailureScenario,
  locale: Locale = 'en',
): FailureSim {
  const sim = simulateFailure(real.config, real.plan, scenario, locale);
  const there = new Set(real.plan.bridges.map((b) => b.name));
  const left = plan.bridges.filter((b) => b.port && !there.has(b.name));
  if (left.length === 0) return sim;
  const { links } = simulateFailure(config, plan, scenario, locale);
  const down = left.filter((b) => links[b.port!] === 'down').map((b) => b.name);
  if (down.length === 0) return sim;
  const text = MESSAGES[locale].engine.topology.failure.bridgeUnknown(down.join(', '));
  return {
    ...sim,
    unknown: true,
    verdict: sim.verdict === 'ok' || sim.verdict === 'degraded' ? 'partly' : sim.verdict,
    effects: [...sim.effects.filter((e) => e.severity === 'critical'), { severity: 'warning', text, cuts: true }, ...sim.effects.filter((e) => e.severity !== 'critical')], // prettier-ignore
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { type FailureScenario, type FailureSim, simulateFailure } from './failures.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { removeBridge } from './moreBridges.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { notThere } from './notThere.ts';
import { networkSwitches } from '../model/switches.ts';
import type { Guest } from '../model/guests.ts';
import type { BackupSolution } from '../model/schema.ts';

export interface OnServers {
  config: ProjectConfig;
  plan: NetworkPlan;
  /** Who is planned on each bridge that no server has, by name. */
  whom?: Record<string, string[]>;
}

/**
 * The design of a cluster that runs, without the bridges and storages that no server has: what is
 * not there can neither fail nor be tested. Pure.
 */
export function onServers(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  guests: readonly Guest[] = [],
): OnServers {
  if (!config.meta.running) return { config, plan };
  const { bridges, storages, backupServer } = notThere(config, plan, servers);
  const whom = Object.fromEntries([...bridges].map((b) => [b, guestsOnBridge(servers, guests, b)]));
  const less = [...bridges].reduce(removeBridge, config);
  // Nor can a storage fail that nobody has set up.
  const real =
    storages.size === 0 && !backupServer
      ? less
      : {
          ...less,
          // A backup server no server knows has saved nothing (round 30).
          ...(backupServer && {
            backup: { ...less.backup, solution: withoutPbs(less.backup.solution) },
          }),
          storage: {
            ...less.storage,
            extra: less.storage.extra.filter((e) => !storages.has(e.id)),
          },
        };
  return real === config ? { config, plan } : { config: real, plan: planNetwork(real), whom };
}

const withoutPbs = (s: BackupSolution) =>
  (s
    .split('+')
    .filter((x) => x !== 'pbs')
    .join('+') || 'none') as BackupSolution;

/** The guests with a network card on this bridge, as read, else as planned. */
export function guestsOnBridge(
  servers: Record<string, ServerFacts>,
  guests: readonly Guest[],
  bridge: string,
): string[] {
  const nameOf = (g: { id: number; name: string }) => g.name || String(g.id);
  const live = Object.values(currentReads(servers)).flatMap((f) => f.guests.list ?? []);
  const real = live.filter((g) => g.check?.nets?.some((n) => n.bridge === bridge));
  const planned = guests.filter((g) => !g.draft && [g.network, ...g.nets.map((n) => n.network)].some((n) => n === bridge || n.startsWith(`${bridge}.`) || n.startsWith(`${bridge}:`))); // prettier-ignore
  return [...new Set([...real, ...planned].map(nameOf))];
}

/**
 * A failure, simulated with what the servers have. A planned bridge that no server has is left out
 * there: whether its guests stand still nobody can tell, and that is said, not "everything goes on".
 */
export function simulateReal(
  config: ProjectConfig,
  plan: NetworkPlan,
  real: OnServers,
  scenario: FailureScenario,
  locale: Locale = 'en',
): FailureSim {
  const sim = simulateFailure(real.config, real.plan, scenario, locale);
  const there = new Set(real.plan.bridges.map((b) => b.name));
  const left = plan.bridges.filter((b) => b.port && !there.has(b.name));
  if (left.length === 0) return sim;
  const { links } = simulateFailure(config, plan, scenario, locale);
  // Where the bridge is nobody knows, so neither which switch it hangs on.
  const any = scenario.kind === 'switch' && networkSwitches(config).length > 1;
  const down = left.filter((b) => any || links[b.port!] === 'down').map((b) => b.name);
  if (down.length === 0) return sim;
  const text = MESSAGES[locale].engine.topology.failure.bridgeUnknown(
    down.join(', '),
    [...new Set(down.flatMap((b) => real.whom?.[b] ?? []))].join(', '),
  );
  return {
    ...sim,
    unknown: true,
    verdict: sim.verdict === 'ok' || sim.verdict === 'degraded' ? 'partly' : sim.verdict,
    effects: [...sim.effects.filter((e) => e.severity === 'critical'), { severity: 'warning', text, cuts: true }, ...sim.effects.filter((e) => e.severity !== 'critical')], // prettier-ignore
  };
}

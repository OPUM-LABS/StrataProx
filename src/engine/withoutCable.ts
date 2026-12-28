import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { FailureScenario, FailureSim } from './failures.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf, type FailureEffect } from './switchFailure.ts';

/**
 * A port without a cable is no second way. The plan counts on every port it has; this adds what
 * else goes down with a switch or a cable, because the port that should take over has none. Pure.
 */

/** Which ports a failure takes: those on these switches, or the last one of a bond. */
type Fails = (at: { switch: number; link: string; last: boolean }) => boolean;

function failsIn(scenario: FailureScenario, node: number, downSwitches: readonly number[]): Fails {
  if (scenario.kind === 'bond-cable')
    return (p) => scenario.node === node && p.link === scenario.link && p.last;
  return (p) => downSwitches.includes(p.switch);
}

/** The simulation with what is lost because a cable is not there. */
export function withoutSpareCables(
  config: ProjectConfig,
  plan: NetworkPlan,
  sim: FailureSim,
  locale: Locale,
): FailureSim {
  const { scenario, lost } = sim;
  if (!config.network.noCable) return sim;
  if (!['switch', 'site', 'bond-cable'].includes(scenario.kind)) return sim;
  const t = MESSAGES[locale].engine.topology.failure;
  const more: FailureEffect[] = [];
  const cutOff = [...lost.cutOff];
  for (const { index: node, hostname } of allNodes(config)) {
    if (!config.network.noCable[String(node)] || lost.servers.includes(node)) continue;
    const own = planForNode(config, node, plan);
    const cabling = switchCabling(config, own);
    const fails = failsIn(scenario, node, lost.switches);
    const ways = uplinksOf(own).map((l) => {
      const ports = l.members.map((m, i) => ({
        there: !isWithoutCable(config, node, m.ref),
        left: !fails({
          switch: cabling[l.name]?.[i] ?? -1,
          link: l.name,
          last: i === l.members.length - 1,
        }),
      }));
      return {
        name: l.name,
        /** In the plan it goes on; for real it does not. */
        planned: ports.some((p) => p.left),
        before: ports.some((p) => p.there),
        after: ports.some((p) => p.there && p.left),
      };
    });
    for (const w of ways)
      if (w.planned && w.before && !w.after)
        more.push({ severity: 'critical', text: t.noSpareCable(hostname, w.name) });
    const rings = (['corosync0', 'corosync1'] as const).flatMap((role) => {
      const link = own.assignments.find((a) => a.role === role)?.link;
      return ways.filter((w) => w.name === link);
    });
    const known = cutOff.some((c) => c.node === node);
    if (
      rings.some((w) => w.planned) &&
      rings.some((w) => w.before) &&
      !rings.some((w) => w.after)
    ) {
      more.push({ severity: 'critical', text: t.noRingCable(hostname) });
      if (!known) cutOff.push({ node, why: 'quorum' });
    }
  }
  if (more.length === 0) return sim;
  return {
    ...sim,
    verdict: 'outage',
    effects: [...more, ...sim.effects],
    lost: { ...lost, cutOff },
  };
}

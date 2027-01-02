// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { routerCables } from './switchFailure.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { NicSpeed, ProjectConfig } from '../model/schema.ts';
import { deviceCables, cableOf, cableRuns, type CableRun } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { switchFaces } from './switchFaces.ts';

/** A cable to buy. `port`: it is as fast as the port of the switch it is in, not as planned. */
export type BoughtRun = CableRun & { port?: true };

/**
 * The cables as they are bought. A NAS or a backup server is reckoned as fast as the servers, but
 * where somebody has plugged it into a slower port, fibre or a DAC would not even fit there: its
 * cable is the one for that port. A speed somebody chose counts, and so do the ports of servers,
 * which are known: there the design check says that the port is too slow.
 */
export function boughtCables(config: ProjectConfig, plan: NetworkPlan): BoughtRun[] {
  const runs = cableRuns(config, plan);
  if (!config.switchFaces && !config.network.switch.drawn) return runs;
  // In a slower port it is as fast as that, and in an RJ45 port a copper one. Ports that are only
  // assumed count as well: the list has the cables of the picture.
  const faces = switchFaces(config, plan, {}, 'en', true);
  const inPort = new Map(faces.flatMap((f) => f.ports.flatMap((p) => (p.cable?.of === 'device' ? [[p.cable.key, p] as const] : [])))); // prettier-ignore
  const routers = routerCables(config).map((c) => c.key as string);
  const out = new Map<string, BoughtRun>();
  for (const { each = [], ...run } of deviceCables(config, plan)) {
    const choice = config.order?.cables?.[run.key!];
    each.forEach(({ cable, far }, k) => {
      const p = inPort.get(run.device === 'router' ? routers[k]! : `${run.key}/${k + 1}`);
      const c = p?.cable;
      const jack = choice?.kind === undefined && p?.plug === 'rj45' && c?.plug === 'rj45';
      // Its cable follows the slot it is in, also where that is faster than the servers.
      const slot = cable.kind === 'copper' && c?.kind === 'dac';
      const other = !choice?.speed && p !== undefined && (p.slow || jack || slot);
      const speed = other ? (p.slow ? p.speed : (c?.speed ?? run.speed)) : run.speed;
      const kind = jack ? 'copper' : slot ? 'dac' : undefined;
      const mine: BoughtRun = {
        ...{ ...run, count: 1, speed, cable },
        ...(run.far && { far }),
        // As long as before: only what it ends in is another.
        ...(other && { cable: cableOf(config, speed, kind ? { ...choice, kind } : choice, far), port: true as const }), // prettier-ignore
      };
      const id = [run.key, speed, mine.cable.kind, mine.cable.lengthM, mine.cable.module, mine.port].join('|'); // prettier-ignore
      const known = out.get(id);
      if (known) known.count++;
      else out.set(id, mine);
    });
  }
  // The fastest first, as the ports of a device are named.
  const bought = [...out.values()].sort((a, b) => (a.key === b.key ? NIC_SPEED_GBPS[b.speed] - NIC_SPEED_GBPS[a.speed] : 0)); // prettier-ignore
  // A server's cable in a slot of the next smaller kind has that one's ends.
  const less = new Map<string, number>();
  for (const p of faces.flatMap((f) => f.ports))
    if (
      p.slow &&
      p.plug === 'sfp' &&
      p.cable?.of === 'server' &&
      p.cable.kind !== 'copper' &&
      p.cable.speed !== '10G'
    )
      // prettier-ignore
      less.set(`${p.cable.speed} ${p.speed}`, (less.get(`${p.cable.speed} ${p.speed}`) ?? 0) + 1);
  const servers = runs
    .filter((r) => r.use !== 'device')
    .flatMap((run): BoughtRun[] => {
      if (run.use !== 'server') return [run];
      const out: BoughtRun[] = [];
      let { count } = run;
      for (const [key, n] of less) {
        const [from, to] = key.split(' ') as [NicSpeed, NicSpeed];
        const here = from === run.speed ? Math.min(n, count) : 0;
        if (here === 0) continue;
        less.set(key, n - here);
        count -= here;
        out.push({ ...run, count: here, speed: to, cable: cableOf(config, to, run.cable, false), port: true }); // prettier-ignore
      }
      return count > 0 ? [{ ...run, count }, ...out] : out;
    });
  return [...servers, ...bought];
}

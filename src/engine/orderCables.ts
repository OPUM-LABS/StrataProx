import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { NicSpeed, ProjectConfig } from '../model/schema.ts';
import { cableOf, cableRuns, type CableRun } from './cables.ts';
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
  const slow = faces.flatMap((f) =>
    f.ports.flatMap((p) => {
      const c = p.cable;
      if (c?.of !== 'device' || !c.order) return [];
      const other = config.order?.cables?.[c.order.key]?.kind === undefined && p.plug === 'rj45' && c.plug === 'rj45'; // prettier-ignore
      // Its cable follows the slot it is in, also where that is faster than the servers.
      const planned = runs.find((r) => r.key === c.order!.key)?.cable.kind;
      const slot = planned === 'copper' && c.kind === 'dac';
      return p.slow || other || slot
        ? [
            {
              key: c.key,
              speed: p.slow ? p.speed : c.speed!,
              ...(other && { kind: 'copper' as const }),
              ...(slot && { kind: 'dac' as const }),
            },
          ]
        : [];
    }),
  );
  let left = slow;
  return runs.flatMap((run): BoughtRun[] => {
    const choice = config.order?.cables?.[run.key ?? ''];
    if (run.use !== 'device' || choice?.speed) return [run];
    // A device can have two runs: one cable that stays in the room, and one that leaves it.
    const all = left.filter((s) => s.key.startsWith(`${run.key}/`));
    const mine = all.slice(0, run.count);
    left = left.filter((s) => !mine.includes(s));
    if (mine.length === 0) return [run];
    const speeds = [...new Set(mine.map((s) => s.speed))].sort((a, b) => NIC_SPEED_GBPS[b] - NIC_SPEED_GBPS[a]); // prettier-ignore
    const kindAt = (speed: NicSpeed) => mine.find((s) => s.speed === speed && s.kind)?.kind;
    const rest = run.count - mine.length;
    return [
      ...(rest > 0 ? [{ ...run, count: rest }] : []),
      ...speeds.map((speed) => ({
        ...{ ...run, speed, count: mine.filter((s) => s.speed === speed).length },
        // As long as before: only what it ends in is another.
        ...{ cable: cableOf(config, speed, kindAt(speed) ? { ...choice, kind: kindAt(speed) } : choice, run.far === true), port: true as const }, // prettier-ignore
      })),
    ];
  });
}

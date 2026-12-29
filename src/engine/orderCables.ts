import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { cableOf, cableRuns, type CableRun } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { slowPorts, switchFaces } from './switchFaces.ts';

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
  if (!config.switchFaces) return runs;
  const slow = slowPorts(switchFaces(config, plan)).flatMap(({ port }) =>
    port.cable!.of === 'device' ? [{ key: port.cable!.key, speed: port.speed }] : [],
  );
  return runs.flatMap((run): BoughtRun[] => {
    const choice = config.order?.cables?.[run.key ?? ''];
    if (run.use !== 'device' || choice?.speed) return [run];
    const mine = slow.filter((s) => s.key.startsWith(`${run.key}/`));
    if (mine.length === 0) return [run];
    const speeds = [...new Set(mine.map((s) => s.speed))].sort((a, b) => NIC_SPEED_GBPS[b] - NIC_SPEED_GBPS[a]); // prettier-ignore
    const rest = run.count - mine.length;
    return [
      ...(rest > 0 ? [{ ...run, count: rest }] : []),
      ...speeds.map((speed) => ({
        ...{ ...run, speed, count: mine.filter((s) => s.speed === speed).length },
        ...{ cable: cableOf(config, speed, choice), port: true as const },
      })),
    ];
  });
}

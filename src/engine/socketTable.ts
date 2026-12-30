import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { namedNics } from '../model/nicNames.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { socketOf } from '../model/sockets.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * For whoever plugs in the cables: server by server, what goes into which socket at the back.
 * Only what somebody has looked up; empty = nothing. Pure.
 */
export function socketTable(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string[][] {
  const { num } = MESSAGES[locale].common;
  return allNodes(config).flatMap(({ index, hostname }) => {
    const { links } = planForNode(config, index, plan);
    return namedNics(config, index)
      .flatMap((nic) => {
        const socket = socketOf(config, index, nic.name);
        const link = links.find((l) => l.members.some((m) => m.name === nic.name));
        const used = link && link.name !== nic.name ? link.name : (link?.bridge ?? '–');
        return socket ? [[hostname, socket, nic.name, num(NIC_SPEED_LABEL[nic.speed]), used]] : [];
      })
      .sort((a, b) => a[1]!.localeCompare(b[1]!, undefined, { numeric: true }));
  });
}

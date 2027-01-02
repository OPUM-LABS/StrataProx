// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { namedNics } from '../model/nicNames.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { socketOf } from '../model/sockets.ts';
import { cableTables, portCell } from './cableTable.ts';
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
  if (!config.network.sockets) return [];
  const tables = cableTables(config, plan, {}, locale);
  /** Where the other end goes: what stands at the switch, and its port. */
  const farOf = (node: number, nic: string): [string, string] => {
    for (const t of tables) {
      const row = t.rows.find((r) => r.node === node && r.port === nic);
      if (row) return [t.title, portCell(row) || '–'];
    }
    return ['–', '–'];
  };
  return allNodes(config).flatMap(({ index, hostname }) => {
    const { links } = planForNode(config, index, plan);
    return namedNics(config, index)
      .flatMap((nic) => {
        const socket = socketOf(config, index, nic.name);
        const link = links.find((l) => l.members.some((m) => m.name === nic.name));
        const used = link && link.name !== nic.name ? link.name : (link?.bridge ?? '–');
        const far = link?.to ? [MESSAGES[locale].engine.router.box.router, '–'] : farOf(index, nic.name); // prettier-ignore
        // One nobody has looked up yet is there as well: it needs its cable, too.
        if (!socket && far[0] === '–') return [];
        return [[hostname, socket || '?', nic.name, num(NIC_SPEED_LABEL[nic.speed]), used, ...far]];
      })
      .sort((a, b) => a[1]!.localeCompare(b[1]!, undefined, { numeric: true }));
  });
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { planForNode, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { routerLinks } from './switchFailure.ts';
import { isWithoutCable } from '../model/noCable.ts';

/**
 * The cables that go from a server straight to the router of the internet line, past every switch:
 * the list of the cables, the order list, the rooms and a change all have them from here. Pure.
 */
export interface RouterCable {
  node: number;
  host: string;
  link: Link;
  member: Link['members'][number];
}

export const routerCablesOf = (config: ProjectConfig, plan: NetworkPlan): RouterCable[] =>
  allNodes(config).flatMap(({ index, hostname }) =>
    routerLinks(planForNode(config, index, plan)).flatMap((link) =>
      link.members
        .filter((m) => !isWithoutCable(config, index, m.ref))
        .map((member) => ({ node: index, host: hostname, link, member })),
    ),
  );

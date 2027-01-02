// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Change, ProjectConfig } from '../../model/schema.ts';

import type { Guest } from '../../model/guests.ts';
import { guestsBack } from '../changeGuests.ts';
import { diffProjects } from '../changePlan.ts';
import type { ServerFacts } from '../../model/serverFacts.ts';
import { orderBefore, renumberRecord, renumberServers } from '../../model/serverOrder.ts';

// During a repair, the one that waits may have moved a server to the end.
const orderOf = (change: Change) =>
  orderBefore(change.before.cluster.nodeCount, change.moved ?? change.paused?.change.moved);

/**
 * The config the documents describe. While a change is open the project holds the target, which
 * nobody has built yet: the documents keep to the cluster as it runs, with their own settings.
 */
export function documentConfig(
  config: ProjectConfig,
  change: Change | undefined,
  /** The cluster as it runs, while edits of its design wait for an answer what they are. */
  asRuns?: ProjectConfig,
): ProjectConfig {
  if (!change) {
    if (!asRuns) return config;
    const { items, unplanned } = diffProjects(asRuns, config);
    return items.length + unplanned.length > 0
      ? { ...asRuns, meta: { ...asRuns.meta, name: config.meta.name }, report: config.report }
      : config;
  }
  const before = renumberServers(change.before, orderOf(change));
  return {
    ...before,
    meta: { ...before.meta, name: config.meta.name },
    report: config.report,
  };
}

export const documentProject = <
  T extends {
    config: ProjectConfig;
    servers: Record<string, ServerFacts>;
    change?: Change | undefined;
    asRuns?: ProjectConfig | undefined;
    guests?: Guest[];
  },
>(
  project: T,
): T => ({
  ...project,
  // What the open change wants: a step of it that is done is no deviation.
  ...(project.change && { target: project.config }),
  config: documentConfig(project.config, project.change, project.asRuns),
  ...(project.guests && project.change && { guests: guestsBack(project.guests, project.change.guests).guests }), // prettier-ignore
  servers: project.change
    ? renumberRecord(project.servers, orderOf(project.change))
    : project.servers,
});

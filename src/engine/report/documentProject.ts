import type { Change, ProjectConfig } from '../../model/schema.ts';

import type { ServerFacts } from '../../model/serverFacts.ts';
import { orderBefore, renumberRecord, renumberServers } from '../../model/serverOrder.ts';

const orderOf = (change: Change) => orderBefore(change.before.cluster.nodeCount, change.moved);

/**
 * The config the documents describe. While a change is open the project holds the target, which
 * nobody has built yet: the documents keep to the cluster as it runs, with their own settings.
 */
export function documentConfig(config: ProjectConfig, change: Change | undefined): ProjectConfig {
  if (!change) return config;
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
  },
>(
  project: T,
): T => ({
  ...project,
  config: documentConfig(project.config, project.change),
  servers: project.change
    ? renumberRecord(project.servers, orderOf(project.change))
    : project.servers,
});

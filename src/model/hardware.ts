// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { nodeCompute } from './derive.ts';
import { withModel } from './order.ts';
import type { ComputeConfig, ProjectConfig } from './schema.ts';

/** What is in each server: CPUs, RAM, its model and a card for passthrough. Pure. */

type Config = ProjectConfig;
export type Hardware = NonNullable<ComputeConfig['nodes']>[string];

const countOf = ({ cluster }: Config) => (cluster.deployment === 'cluster' ? cluster.nodeCount : 1);

/** What all servers without hardware of their own have. */
export const usualHardware = ({ cluster: { compute: c } }: Config): Hardware => ({
  coresPerSocket: c.coresPerSocket,
  socketsPerNode: c.socketsPerNode,
  ramPerNodeGb: c.ramPerNodeGb,
});

const withCompute = (c: Config, compute: ComputeConfig): Config => ({
  ...c,
  cluster: { ...c.cluster, compute },
});

export const withUsualHardware = (c: Config, patch: Partial<Hardware>): Config =>
  withCompute(c, { ...c.cluster.compute, ...patch });

/** Other hardware in one server; null = as the others. */
export function withHardwareOn(c: Config, node: number, patch: Partial<Hardware> | null): Config {
  const { nodes, ...rest } = c.cluster.compute;
  const next = { ...nodes };
  const { coresPerSocket, socketsPerNode, ramPerNodeGb } = nodeCompute(c, node);
  if (patch) next[String(node)] = { coresPerSocket, socketsPerNode, ramPerNodeGb, ...patch };
  else delete next[String(node)];
  return withCompute(c, Object.keys(next).length > 0 ? { ...rest, nodes: next } : rest);
}

// ---------------------------------------------------------------- models

/** The line of the order list for all servers, and for one with a model of its own. */
export const SERVERS_LINE = 'servers';
export const serverLine = (node: number): string => `server-${node}`;
const nodeOf = (line: string): number | null => Number(/^server-(\d+)$/.exec(line)?.[1]) || null;

/** The model of one server that is not that of the others; '' = the same. */
export const ownModel = (c: Config, node: number): string =>
  c.order?.models?.[serverLine(node)] ?? '';
export const modelOf = (c: Config, node: number): string =>
  ownModel(c, node) || (c.order?.models?.[SERVERS_LINE] ?? '');

/** The servers with a model of their own, those of one model together, the first one first. */
export function ownModels(c: Config): { model: string; nodes: number[] }[] {
  const out = new Map<string, number[]>();
  for (let n = 1; n <= countOf(c); n++) {
    const model = ownModel(c, n);
    if (model) out.set(model, [...(out.get(model) ?? []), n]);
  }
  return [...out].map(([model, nodes]) => ({ model, nodes }));
}

/** A model typed at a line of the order list counts for all servers of that line. */
export function withLineModel(c: Config, line: string, model: string): Config {
  const node = nodeOf(line);
  const group = ownModels(c).find((g) => node !== null && g.nodes.includes(node));
  return (group?.nodes ?? []).reduce(
    (next, n) => withModel(next, serverLine(n), model),
    withModel(c, line, model),
  );
}

// ---------------------------------------------------------------- cards for passthrough

/** The servers with a card that a VM gets as its own; a design that names none means all. */
export function passthroughServers(c: Config): number[] {
  const { gpuPassthrough, gpuServers } = c.backup.features;
  if (!gpuPassthrough) return [];
  const all = Array.from({ length: countOf(c) }, (_, i) => i + 1);
  return gpuServers ? all.filter((n) => gpuServers.includes(n)) : all;
}

const withCards = (c: Config, nodes: readonly number[]): Config => {
  const features = { ...c.backup.features };
  delete features.gpuServers;
  features.gpuPassthrough = nodes.length > 0;
  // All of them: a server that comes later has one, too.
  if (nodes.length > 0 && nodes.length < countOf(c))
    features.gpuServers = [...nodes].sort((a, b) => a - b);
  return { ...c, backup: { ...c.backup, features } };
};

export const withCardOn = (c: Config, node: number, yes: boolean): Config =>
  withCards(
    c,
    yes
      ? [...new Set([...passthroughServers(c), node])]
      : passthroughServers(c).filter((n) => n !== node),
  );
export const withCardsInAll = (c: Config, yes: boolean): Config =>
  withCards(c, yes ? Array.from({ length: countOf(c) }, (_, i) => i + 1) : []);

/** One server differs from the others in anything of this. */
export const differs = (c: Config, node: number): boolean =>
  c.cluster.compute.nodes?.[String(node)] !== undefined || ownModel(c, node) !== '';

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../lib/omit.ts';
import { withPortSettings } from './nicNames.ts';
import type { CableChoice, OrderConfig, OrderDelivery, OwnPart, ProjectConfig } from './schema.ts';

/**
 * What the user says about the order list: models, what is already there, own lines, and the
 * cables. Empty answers leave nothing behind. Pure.
 */

const filled = <T extends object>(record: T): T | undefined =>
  Object.keys(record).length > 0 ? record : undefined;

export function withOrder(c: ProjectConfig, patch: OrderConfig): ProjectConfig {
  const order = Object.fromEntries(
    Object.entries({ ...c.order, ...patch }).filter(
      ([, v]) => v !== undefined && Object.keys(v).length > 0,
    ),
  ) as OrderConfig;
  const next = { ...c, order };
  if (Object.keys(order).length === 0) delete (next as Partial<ProjectConfig>).order;
  return next;
}

export function withModel(c: ProjectConfig, line: string, model: string): ProjectConfig {
  const models = { ...c.order?.models };
  if (model.trim()) models[line] = model.trim();
  else delete models[line];
  // Without a model there is nothing it has to be exactly.
  return withExact(withOrder(c, { models }), line, !!model.trim() && !!c.order?.exact?.[line]);
}

/** What one piece of a line costs; null = nobody has said. */
export function withPrice(c: ProjectConfig, line: string, price: number | null): ProjectConfig {
  const prices = { ...c.order?.prices };
  if (price === null) delete prices[line];
  else prices[line] = price;
  return withOrder(c, { prices });
}

/** No equivalent will do for this line. */
export function withExact(c: ProjectConfig, line: string, yes: boolean): ProjectConfig {
  const exact = { ...c.order?.exact };
  if (yes) exact[line] = true;
  else delete exact[line];
  return withOrder(c, { exact });
}

export const withDelivery = (c: ProjectConfig, patch: OrderDelivery): ProjectConfig =>
  withOrder(c, {
    delivery: Object.fromEntries(
      Object.entries({ ...c.order?.delivery, ...patch }).filter(([, v]) => v),
    ),
  });

/** `usual`: what counts without a word of the user. */
export function withThere(
  c: ProjectConfig,
  line: string,
  there: boolean,
  usual: boolean,
): ProjectConfig {
  const all = { ...c.order?.there };
  if (there === usual) delete all[line];
  else all[line] = there;
  return withOrder(c, { there: all });
}

/** One of the two switches the servers are on: together they are one line of the order list. */
export const oneSwitch = (index: number): string => `switches/${index}`;
const lineOfSwitch = (index: number): string => (index < 2 ? 'switches' : `switch-${index}`);
/** It is there already: nobody has to buy it. */
export const ownsSwitch = (c: ProjectConfig, index: number): boolean =>
  c.order?.there?.[lineOfSwitch(index)] ??
  (index < 2 && c.order?.there?.[oneSwitch(index)] === true);
/** Make and model of one that is there; '' = nobody has said. */
export const modelOfSwitch = (c: ProjectConfig, index: number): string =>
  ownsSwitch(c, index)
    ? (c.order?.models?.[index < 2 ? oneSwitch(index) : lineOfSwitch(index)] ?? '')
    : '';
export const withModelOfSwitch = (c: ProjectConfig, index: number, model: string): ProjectConfig =>
  withModel(c, index < 2 ? oneSwitch(index) : lineOfSwitch(index), model);
export function withSwitchOwned(c: ProjectConfig, index: number, there: boolean): ProjectConfig {
  if (index > 1) return withThere(c, lineOfSwitch(index), there, false);
  const other = c.network.switch.redundantSwitches && ownsSwitch(c, 1 - index);
  const all = { ...c.order?.there };
  for (const key of ['switches', oneSwitch(0), oneSwitch(1)]) delete all[key];
  if (there && (other || !c.network.switch.redundantSwitches)) all.switches = true;
  else if (there) all[oneSwitch(index)] = true;
  else if (other) all[oneSwitch(1 - index)] = true;
  return withOrder(c, { there: all });
}

export function withOwnPart(c: ProjectConfig, part: Omit<OwnPart, 'id'>, id?: string) {
  const own = c.order?.own ?? [];
  if (id) return withOrder(c, { own: own.map((p) => (p.id === id ? { ...part, id } : p)) });
  const last = Math.max(0, ...own.map((p) => Number(p.id.slice(4))));
  return withOrder(c, { own: [...own, { ...part, id: `own.${last + 1}` }] });
}

/** With all that was said about it: a later line may get the same ID. */
export function withoutOwnPart(c: ProjectConfig, id: string): ProjectConfig {
  const there = { ...c.order?.there };
  delete there[id];
  const own = (c.order?.own ?? []).filter((p) => p.id !== id);
  return withPrice(withExact(withOrder(c, { own, there }), id, false), id, null);
}

type DeviceCable = NonNullable<OrderConfig['cables']>[string];

/** The cable of a device beside the servers. */
export const withDeviceCable = (c: ProjectConfig, key: string, patch: DeviceCable): ProjectConfig =>
  withOrder(c, { cables: { ...c.order?.cables, [key]: { ...withCable(c.order?.cables?.[key], patch), ...(patch.speed ?? c.order?.cables?.[key]?.speed ? { speed: patch.speed ?? c.order!.cables![key]!.speed! } : {}) } } }); // prettier-ignore

/** What was chosen before, with this; the module belongs to the kind it was chosen with. */
export const withCable = (was: CableChoice | undefined, patch: CableChoice): CableChoice => ({
  ...(patch.kind && was ? omit(was, 'module') : was),
  ...patch,
});

/** The same cable for these ports of every server. */
export function withPortCables(
  c: ProjectConfig,
  refs: readonly string[],
  patch: CableChoice,
  /** A server with ports of its own has their cables too. */
  node?: number,
): ProjectConfig {
  const own = node === undefined ? undefined : c.network.nodePorts?.[String(node)];
  const cables = { ...(own ?? c.network).cables };
  for (const ref of refs) cables[ref] = withCable(cables[ref], patch);
  return withPortSettings(c, { cables }, node);
}

/** Ports are named by the row they are in: without row `index`, the later ones move up. */
export function cablesWithoutRow(
  cables: ProjectConfig['network']['cables'],
  index: number,
): ProjectConfig['network']['cables'] {
  return filled(
    Object.fromEntries(
      Object.entries(cables ?? {}).flatMap(([ref, cable]) => {
        const [group, position] = ref.split('.').map(Number) as [number, number];
        if (group === index) return [];
        return [[`${group > index ? group - 1 : group}.${position}`, cable]];
      }),
    ),
  );
}

/** This server is there already, or has to be bought after all. */
export function withServerThere(
  c: ProjectConfig,
  node: number,
  there: boolean,
  /** What is in it, by line. */
  holds?: Record<string, number>,
): ProjectConfig {
  const others = (c.order?.serversThere ?? []).filter((n) => n !== node);
  const serversHold = { ...c.order?.serversHold };
  delete serversHold[`server-${node}`];
  if (there && holds) serversHold[`server-${node}`] = holds;
  return withOrder(c, {
    serversThere: there ? [...others, node].sort((a, b) => a - b) : others,
    serversHold: Object.keys(serversHold).length > 0 ? serversHold : undefined,
  });
}

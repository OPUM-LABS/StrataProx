// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { namedNics } from './nicNames.ts';
import type { ProjectConfig } from './schema.ts';
import type { ServerFacts } from './serverFacts.ts';

/**
 * Ports that carry a network in the design and have no cable, on purpose: somebody said so. It
 * tells how the cluster is and changes nothing on it. A read that finds a link again ends it, so
 * that a port in use is watched as before. Pure.
 */

type Refs = ProjectConfig['network']['noCable'];

/** Without servers that have nothing left; undefined = none at all. */
const filled = (all: NonNullable<Refs>): Refs => {
  const left = Object.entries(all).filter(([, refs]) => refs.length > 0);
  return left.length > 0 ? Object.fromEntries(left) : undefined;
};
const withRefs = (config: ProjectConfig, refs: Refs): ProjectConfig => {
  const network = { ...config.network, noCable: refs };
  if (!refs) Reflect.deleteProperty(network, 'noCable');
  return { ...config, network };
};

/** How the design refers to a port of a server (`group.position`), by its name. */
export function portRef(config: ProjectConfig, node: number, name: string): string | undefined {
  const nic = namedNics(config, node).find((n) => n.name === name);
  return nic && `${nic.group}.${nic.position}`;
}

/** Whether somebody said that this port (`group.position`) has no cable. */
export const isWithoutCable = (config: ProjectConfig, node: number, ref: string): boolean =>
  config.network.noCable?.[String(node)]?.includes(ref) ?? false;

export function withoutCable(
  config: ProjectConfig,
  node: number,
  ref: string,
  on: boolean,
): ProjectConfig {
  const key = String(node);
  const others = (config.network.noCable?.[key] ?? []).filter((r) => r !== ref);
  const refs = on ? [...others, ref].sort() : others;
  return withRefs(config, filled({ ...config.network.noCable, [key]: refs }));
}

/** After a read: a port with a link has a cable again. */
export function withCablesSeen(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
): ProjectConfig {
  const mine = config.network.noCable?.[String(node)];
  if (!mine) return config;
  const names = new Map(namedNics(config, node).map((n) => [`${n.group}.${n.position}`, n.name]));
  const left = mine.filter(
    (ref) => !facts.live.ifaces.some((i) => i.name === names.get(ref) && i.up),
  );
  return left.length === mine.length
    ? config
    : withRefs(config, filled({ ...config.network.noCable, [String(node)]: left }));
}

/** Without a row of the shared ports; those of servers with ports of their own stay. */
export function noCableWithoutRow(config: ProjectConfig, index: number): Refs {
  const { noCable, nodePorts } = config.network;
  if (!noCable) return undefined;
  return filled(
    Object.fromEntries(
      Object.entries(noCable).map(([node, refs]) => [
        node,
        nodePorts?.[node]
          ? refs
          : refs.flatMap((ref) => {
              const [group, position] = ref.split('.').map(Number) as [number, number];
              return group === index ? [] : [`${group > index ? group - 1 : group}.${position}`];
            }),
      ]),
    ),
  );
}

/** Where the cables are plugged in, without a row of the shared ports: those after it move up. */
export function placesWithoutRow(
  config: ProjectConfig,
  index: number,
): ProjectConfig['switchFaces'] {
  const { switchFaces, network } = config;
  if (!switchFaces) return undefined;
  const keyOf = (key: string): string | null => {
    const m = /^server-(\d+)\/(\d+)\.(\d+)$/.exec(key);
    if (!m || network.nodePorts?.[m[1]!]) return key;
    const row = Number(m[2]);
    return row === index ? null : `server-${m[1]}/${row > index ? row - 1 : row}.${m[3]}`;
  };
  const faces = Object.fromEntries(
    Object.entries(switchFaces.faces).map(([id, face]) => [
      id,
      face?.place
        ? {
            ...face,
            place: Object.fromEntries(
              Object.entries(face.place).flatMap(([key, port]) => {
                const now = keyOf(key);
                return now === null ? [] : [[now, port]];
              }),
            ),
          }
        : face,
    ]),
  );
  return { ...switchFaces, faces };
}

/** The switches of the ports, without a row of the shared ones. */
export function switchesWithoutRow(
  config: ProjectConfig,
  index: number,
): Pick<ProjectConfig['network'], 'portSwitch' | 'nodeSwitches'> {
  const { portSwitch, nodeSwitches, nodePorts } = config.network;
  const shifted = <T>(all: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(all).flatMap(([ref, x]) => {
        const [group, position] = ref.split('.').map(Number) as [number, number];
        return group === index ? [] : [[`${group > index ? group - 1 : group}.${position}`, x]];
      }),
    );
  const some = <T extends object>(x: T): T | undefined =>
    Object.keys(x).length > 0 ? x : undefined;
  const shared = portSwitch && some(shifted(portSwitch));
  const own =
    nodeSwitches &&
    some(
      Object.fromEntries(
        Object.entries(nodeSwitches)
          .map(([node, all]) => [node, nodePorts?.[node] ? all : shifted(all)] as const)
          .filter(([, all]) => Object.keys(all).length > 0),
      ),
    );
  return { ...(shared && { portSwitch: shared }), ...(own && { nodeSwitches: own }) };
}

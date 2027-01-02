// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { namedNics } from '../model/nicNames.ts';
import { DeviceLabelSchema, type ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { switchId, switchKey } from '../model/switches.ts';
import { readPlugs } from './cabling.ts';
import { planNetwork } from './networkGenerator.ts';
import { withServerPortOn } from './serverCabling.ts';
import { portCalled, switchFaces, withReadPlaces } from './switchFaces.ts';

/**
 * Somebody stands at a server whose cables are in as they will stay, and the switches say who they
 * are: the design gets each cable at the switch and in the port it is in. Pure.
 */

export interface HeardPort {
  nic: string;
  /** The switch, and its port as the switch calls it. */
  name: string;
  port: string;
}
export interface Heard {
  config: ProjectConfig;
  servers: Record<string, ServerFacts>;
  /** What the design cannot show: the port is not in the use of the server, or not in the picture. */
  open: HeardPort[];
}

export function withSwitchesHeard(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
  list: readonly HeardPort[],
): Heard {
  const key = String(node);
  const facts = servers[key];
  if (!facts) return { config, servers, open: [...list] };
  const now = { ...servers, [key]: { ...facts, live: { ...facts.live, neighbours: [...list] } } };
  let c = config;
  const { plugs, order } = readPlugs(c, planNetwork(c), now);
  // First the names: from then on it is certain which switch is which.
  const devices = { ...c.network.naming.devices };
  order.forEach((name, i) => {
    if (name && !devices[switchKey(i)] && DeviceLabelSchema.safeParse(name).success)
      devices[switchKey(i)] = name;
  });
  if (Object.keys(devices).length > 0)
    c = { ...c, network: { ...c.network, naming: { ...c.network.naming, devices } } };
  const refOf = (nic: string) => {
    const at = namedNics(c, node).find((n) => n.name === nic);
    return at ? `${at.group}.${at.position}` : null;
  };
  for (const p of plugs) {
    const [ref, to] = [refOf(p.nic), order.indexOf(p.name)];
    if (p.node === node && ref && to >= 0 && to !== p.planned)
      c = withServerPortOn(c, node, ref, to);
  }
  const mine = `server-${node}/`;
  for (const face of switchFaces(c, planNetwork(c), now)) {
    const differs = face.differs.filter((d) => d.cable.key.startsWith(mine));
    if (differs.length > 0)
      c = { ...c, switchFaces: withReadPlaces(c.switchFaces, { ...face, differs }) };
  }
  const faces = switchFaces(c, planNetwork(c), now, 'en', true);
  const open = list.filter((x) => {
    const to = order.indexOf(x.name);
    const face = to < 0 ? undefined : faces.find((f) => f.id === switchId(to));
    const at = face?.ports.find((p) => p.cable?.key === `${mine}${refOf(x.nic)}`);
    return !at || (x.port !== '' && portCalled(face!.ports, x.port) !== at);
  });
  return { config: c, servers: now, open };
}

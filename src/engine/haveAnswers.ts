// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../lib/omit.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { withAbility } from '../model/switchEdit.ts';
import { actingAsOne, networkSwitches } from '../model/switches.ts';
import { withNetworkMoved } from './addressesKept.ts';
import { withVlan } from './networks.ts';
import { withWaysKept } from './plugIn.ts';

/**
 * Answers to “What do you have?” that are more than a number: whether the switches can act as one,
 * and which addresses the network has. Each can stay open; then the plan says what it assumes. Pure.
 */

const EXAMPLE = createDefaultConfig(new Date(0)).network.addressing;

const withSaid = (c: ProjectConfig, id: string, said: boolean): ProjectConfig => {
  const others = (c.meta.confirmed ?? []).filter((x) => x !== id && x !== laterId(id));
  const meta = omit(c.meta, 'confirmed');
  const list = said ? [...others, id] : others;
  return { ...c, meta: { ...meta, ...(list.length > 0 && { confirmed: list }) } };
};
/** Somebody typed it, so it is no example any more. */
export const withTyped = (c: ProjectConfig, id: 'ports'): ProjectConfig =>
  c.meta.confirmed?.includes(id) ? c : withSaid(c, id, true);
/** Somebody does not know it yet: it is asked again before anything is set up. */
export const laterId = (id: string): string => `${id}-later`;
export const isLater = (c: ProjectConfig, id: string): boolean =>
  c.meta.confirmed?.includes(laterId(id)) === true;
const withLater = (c: ProjectConfig, id: string): ProjectConfig => ({
  ...c,
  meta: { ...c.meta, confirmed: [...new Set([...(c.meta.confirmed ?? []), laterId(id)])] },
});

// --- Two switches as one -----------------------------------------------------------------------

export type AsOne = 'yes' | 'no';
/** null = it is planned that way, and nobody has said that they can. */
export function asOneAnswer(c: ProjectConfig): AsOne | null {
  if (actingAsOne(c).length === 0) return 'no';
  return c.meta.confirmed?.includes('asOne') ? 'yes' : null;
}
/** The plan needs switches that can do it, and nobody has said it. */
export const asOneOpen = (c: ProjectConfig): boolean =>
  c.meta.running !== true && networkSwitches(c).length > 1 && asOneAnswer(c) === null;

export function withAsOne(c: ProjectConfig, answer: AsOne | null): ProjectConfig {
  const there = networkSwitches(c);
  const open = withSaid(c, 'asOne', answer === 'yes');
  const said = answer === null ? withLater(open, 'asOne') : open;
  if (answer === 'no')
    return withWaysKept(
      c,
      there.reduce((x, i) => withAbility(x, i, { with: null }), said),
    );
  if (actingAsOne(c).length > 0 || there.length < 2) return said;
  return withWaysKept(c, withAbility(said, there[0]!, { with: there[1]! }));
}

// --- The addresses of the network there is -----------------------------------------------------

/** Still what a new plan begins with. */
export const isExampleNetwork = ({ network: { addressing: a } }: ProjectConfig): boolean =>
  a.gateway === EXAMPLE.gateway && a.vlans.management.subnet === EXAMPLE.vlans.management.subnet;

export const addressesSaid = (c: ProjectConfig): boolean =>
  !isExampleNetwork(c) || c.meta.confirmed?.includes('addresses') === true;

function withGateway(c: ProjectConfig, gateway: string, subnet: string): ProjectConfig {
  const moved = withNetworkMoved(c, withVlan(c, 'management', { subnet }), 'management');
  const { addressing } = moved.network;
  // The DNS server was the same machine: it goes along.
  const same = c.network.addressing.dnsServer === c.network.addressing.gateway;
  return {
    ...moved,
    network: {
      ...moved.network,
      addressing: { ...addressing, gateway, ...(same && { dnsServer: gateway }) },
    },
  };
}

/** The router of the network the servers come into has this address: they get theirs beside it. */
export const withOwnNetworkAt = (c: ProjectConfig, gateway: string): ProjectConfig =>
  withSaid(withGateway(c, gateway, `${gateway.split('.').slice(0, 3).join('.')}.0/24`), 'addresses', true); // prettier-ignore

/** Back to the example, until somebody knows it. */
export const withAddressesOpen = (c: ProjectConfig): ProjectConfig =>
  withLater(withSaid(withGateway(c, EXAMPLE.gateway, EXAMPLE.vlans.management.subnet), 'addresses', false), 'addresses'); // prettier-ignore

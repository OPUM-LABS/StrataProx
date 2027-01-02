// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from './schema.ts';

/** The colours the user gave to VLANs, by number; `native` = untagged without a number. Pure. */

export const vlanKey = (vlan: number | 'native' | null): string =>
  vlan === null ? 'native' : String(vlan);

/** null = the usual one again. */
export function withVlanColor(c: ProjectConfig, key: string, color: string | null): ProjectConfig {
  const vlanColors = { ...c.network.vlanColors };
  if (color === null) delete vlanColors[key];
  else vlanColors[key] = color.toLowerCase();
  const network = { ...c.network, vlanColors };
  if (Object.keys(vlanColors).length === 0) Reflect.deleteProperty(network, 'vlanColors');
  return { ...c, network };
}

type Network = ProjectConfig['network'];

/** Every place where somebody chose the VLANs of a port. `to`: another number, or null for none. */
export function withPortVlansMoved(
  c: ProjectConfig,
  from: number | null | undefined,
  to: number | null | undefined,
): ProjectConfig {
  if (typeof from !== 'number' || to === undefined || from === to) return c;
  const list = (all: readonly number[]) =>
    [...new Set(all.flatMap((v) => (v === from ? (to ?? []) : [v])))].sort((a, b) => a - b);
  const links = (layout: Network['portLayout']) =>
    layout?.map((l) => {
      const next = { ...l };
      if (l.native === from) {
        if (to === null) delete next.native;
        else next.native = to;
      }
      if (l.vlans) next.vlans = list(l.vlans);
      if (next.vlans?.length === 0) delete next.vlans;
      return next;
    });
  const network = { ...c.network };
  const mine = links(network.portLayout);
  if (mine) network.portLayout = mine;
  if (network.nodePorts)
    network.nodePorts = Object.fromEntries(
      Object.entries(network.nodePorts).map(([node, own]) => {
        const layout = links(own.portLayout);
        return [node, layout ? { ...own, portLayout: layout } : own];
      }),
    );
  if (network.portVlans)
    network.portVlans = Object.fromEntries(
      Object.entries(network.portVlans).map(([key, v]) => [
        key,
        { untagged: v.untagged === from ? to : v.untagged, tagged: list(v.tagged) },
      ]),
    );
  return { ...c, network };
}

/** What a VLAN is for that only the switches know; null = it goes, also from every port. */
export function withVlanNamed(c: ProjectConfig, vlan: number, name: string | null): ProjectConfig {
  const next = name === null ? withPortVlansMoved(c, vlan, null) : c;
  const vlanNames = { ...next.network.vlanNames };
  if (name === null) delete vlanNames[String(vlan)];
  else vlanNames[String(vlan)] = name;
  const network = { ...next.network, vlanNames };
  if (Object.keys(vlanNames).length === 0) Reflect.deleteProperty(network, 'vlanNames');
  return { ...next, network };
}

/** A network that gets another number keeps its colour and its ports, unless that number has one. */
export function withColorKept(
  before: ProjectConfig,
  from: number | null | undefined,
  to: number | null | undefined,
): ProjectConfig {
  const c = withPortVlansMoved(before, from, to);
  const colors = c.network.vlanColors;
  if (!colors || from === to || from === undefined || to === undefined) return c;
  const [was, is] = [vlanKey(from), vlanKey(to)];
  if (!colors[was] || colors[is]) return c;
  return withVlanColor(withVlanColor(c, is, colors[was]), was, null);
}

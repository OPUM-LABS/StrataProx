// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { portCable } from './cables.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { LostParts } from './lostParts.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { portStrip, type StripPort } from './portStrip.ts';
import { bridgesOnOne, singleSwitchLinks, switchCabling, switchCount } from './switchFailure.ts';
import { switchWord } from './switchNames.ts';
import type { Traffic } from './topology.ts';

/**
 * The ports of the servers as a list, beside the design check: what each is for and where its cable
 * goes. Servers that are alike are one list. From the same plan as the live topology. Pure.
 */

export interface PortLine {
  /** The first port, as the design refers to it (`group.position`); '' = not a port of the design. */
  ref: string;
  /** Ports that work together, or free ones that are alike. */
  names: string[];
  /** `2 × 10 GbE`. */
  speed: string;
  traffic: Traffic[];
  /** In words, for whoever does not see the colours. */
  use: string;
  /** Where the cables go; '' = nowhere. */
  to: string;
  /** What is wrong with it, in words. */
  warning: string;
  free: boolean;
  /** Down in the simulated failure. */
  lost: boolean;
  /** So many of its ports are down in it, not all. */
  part: number;
  /** Those with a cable. */
  cabled: number;
  /** So many of its slots need a module for an RJ45 cable. */
  modules: number;
  /** Lit together with the live topology. */
  lane: string | null;
}
export interface PortGroup {
  nodes: number[];
  hosts: string[];
  lines: PortLine[];
  /** The server itself is down in the simulated failure. */
  lost: boolean;
}

/** `Switch A`, `Switch A + B`: a name somebody gave stands as it is. */
function switchesIn(config: ProjectConfig, at: readonly number[], locale: Locale): string {
  const t = MESSAGES[locale].health.sidebar.portList;
  if (switchCount(config) === 1 && at.every((i) => i === 0)) return t.theSwitch;
  const words = [...new Set(at)].toSorted((a, b) => a - b).map((i) => switchWord(config, i));
  return words.every((w) => /^[A-H]$/.test(w)) ? t.switches(words.join(' + ')) : words.join(' + ');
}

function linesOf(
  config: ProjectConfig,
  own: NetworkPlan,
  node: number,
  ports: readonly StripPort[],
  locale: Locale,
): PortLine[] {
  const t = MESSAGES[locale].health.sidebar.portList;
  const { legend } = MESSAGES[locale].engine.topology;
  const cabling = switchCabling(config, own, node);
  const alone = new Set(
    switchCount(config) < 2
      ? []
      : [...singleSwitchLinks(config, own, node), ...bridgesOnOne(config, own, node)].map(
          (l) => l.link,
        ),
  );
  const { trafficRole } = MESSAGES[locale].common.labels;
  /** One colour stands for the storage and for moving VMs: in words it is what really runs there. */
  const storageOn = (link: string | null) =>
    [...new Set(own.assignments.filter((a) => a.link === link && ['storage', 'storage2', 'migration'].includes(a.role)).map((a) => trafficRole[a.role]))].join(', '); // prettier-ignore
  const out: PortLine[] = [];
  /** The link of each line: two bonds with the same use are two lines, each with its cables. */
  const linkOf = new Map<PortLine, string | null>();
  const isDown = (p: StripPort) => {
    const nic = own.nics.find((n) => n.name === p.name);
    return p.lost === true && !(p.kind === 'nic' && nic && isWithoutCable(config, node, nic.ref));
  };
  for (const p of ports) {
    const nic = p.kind === 'nic' ? own.nics.find((n) => n.name === p.name) : undefined;
    const link = own.links.find((l) => l.name === p.link);
    const free = p.link === null;
    // Those of a bond, and free ones of one speed, are one line.
    const last = out.find((l) => (free ? l.free && l.speed.endsWith(p.speedLabel) : p.link !== 'mesh' && p.kind === 'nic' && linkOf.get(l) === p.link && !l.free)); // prettier-ignore
    if (last) {
      last.names.push(p.name);
      last.speed = `${last.names.length} × ${p.speedLabel}`;
      if (isDown(p)) last.part++;
      continue;
    }
    const cables = link?.members.map((m, i) => ({
      name: own.nics.find((n) => n.ref === m.ref)?.name ?? m.name,
      there: !isWithoutCable(config, node, m.ref),
      at: cabling[link.name]?.[i],
    }));
    const at = cables?.flatMap((c) => (c.there && c.at !== undefined ? [c.at] : [])) ?? [];
    const without = cables?.filter((c) => !c.there).map((c) => c.name) ?? [];
    const to =
      p.kind === 'hba'
        ? (p.storage ?? '')
        : p.link === 'mesh'
          ? t.server
          : link?.to
            ? t.router
            : switchesIn(config, at, locale);
    const line: PortLine = {
      ref: nic?.ref ?? '',
      names: [p.name],
      speed: p.speedLabel,
      traffic: p.traffic,
      use: free ? t.free : p.traffic.map((x) => (x === 'storage' && storageOn(p.link) ? storageOn(p.link) : legend[x])).join(', '), // prettier-ignore
      to: free ? '' : at.length === 0 && link && !link.to ? '' : to,
      warning: free
        ? ''
        : without.length > 0
          ? t.noCable(without.join(', '))
          : link && alone.has(link.name)
            ? t.oneSwitch
            : '',
      free,
      lost: false,
      part: isDown(p) ? 1 : 0,
      cabled: 0,
      modules: link?.members.filter((m) => !isWithoutCable(config, node, m.ref) && portCable(config, m.ref, m.speed, node).module).length ?? 0, // prettier-ignore
      lane: p.lane ?? p.link,
    };
    linkOf.set(line, p.link);
    out.push(line);
  }
  for (const l of out) {
    // One without a cable goes down with nothing.
    const refs = own.nics.filter((n) => l.names.includes(n.name)).map((n) => n.ref);
    l.cabled = l.names.length - refs.filter((r) => isWithoutCable(config, node, r)).length;
    l.lost = l.part > 0 && l.part === l.cabled;
    if (l.lost) l.part = 0;
  }
  // What is free helps nobody who looks for something: last.
  return [...out.filter((l) => !l.free), ...out.filter((l) => l.free)];
}

export function portGroups(
  config: ProjectConfig,
  locale: Locale,
  plan: NetworkPlan = planNetwork(config),
  lost?: LostParts,
): PortGroup[] {
  const groups = new Map<string, PortGroup>();
  for (const row of portStrip(config, plan, lost)) {
    const lines = linesOf(config, planForNode(config, row.node, plan), row.node, row.ports, locale);
    const down = row.lost === true;
    const key = JSON.stringify([lines, down]);
    const group = groups.get(key);
    if (group) {
      group.nodes.push(row.node);
      group.hosts.push(row.hostname);
    } else groups.set(key, { nodes: [row.node], hosts: [row.hostname], lines, lost: down });
  }
  return [...groups.values()];
}

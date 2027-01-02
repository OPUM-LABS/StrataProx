// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { placeOf, placesFor, sameHardware } from '../../engine/bareServers.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { canDeploy } from '../../lib/service.ts';
import { useT } from '../../i18n/index.ts';
import type { ReadMachine } from '../../lib/serviceTypes.ts';
import { MAX_NODES } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

/** Not one of the servers of this design. */
export const OUT = 0;

export type MachineState = 'new' | 'taken' | 'changed' | 'moved' | 'out';

/** A machine that reported, and the server it is or becomes. */
export interface PlacedMachine {
  machine: ReadMachine;
  /** Beyond the plan = a server to be added; OUT = none. */
  node: number;
  state: MachineState;
}

export interface ReadPlaces {
  placed: PlacedMachine[];
  /** Those the design does not know yet, or knows as they were before. */
  open: PlacedMachine[];
  /** The names to choose from: the servers of the design, and those that would be added. */
  names: string[];
  /** How many servers the design has once the open ones are taken over. */
  wanted: number;
  choose: (id: string, node: number) => void;
  take: () => void;
}

/** Which server of the design each machine is that reported. */
export function useReadPlaces(machines: readonly ReadMachine[]): ReadPlaces {
  const m = useT().bare.machines;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const takeAll = useProject((s) => s.takeBareServers);
  const updateCluster = useProject((s) => s.updateCluster);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const nodes = allNodes(config);
  const mine = machines.filter((x) => chosen[x.id] !== OUT);
  const places = placesFor(mine, servers, nodes.length, chosen);
  const placed = machines.map((machine): PlacedMachine => {
    const node = places[machine.id] ?? OUT;
    if (node === OUT) return { machine, node, state: 'out' };
    const now = placeOf(servers, machine.facts, nodes.length);
    // One that was changed and read again has to be looked at once more.
    if (now === null) return { machine, node, state: 'new' };
    // Proxmox VE runs on it and was read since: that says more than the ISO did.
    if (!servers[String(now)]!.bare) return { machine, node: now, state: 'taken' };
    const same = sameHardware(servers[String(now)]!, machine.facts);
    return { machine, node, state: !same ? 'changed' : now === node ? 'taken' : 'moved' };
  });
  const open = placed.filter(
    (x) => x.state !== 'taken' && x.state !== 'out' && x.node <= MAX_NODES,
  );
  const wanted = Math.max(nodes.length, ...open.map((x) => x.node));
  return {
    placed,
    open,
    wanted,
    names: Array.from(
      { length: Math.min(MAX_NODES, Math.max(wanted, machines.length)) },
      (_, i) => nodes[i]?.hostname ?? m.added(i + 1),
    ),
    choose: (id, node) => {
      // Two cannot be the same one: they change places.
      const other = mine.find((x) => x.id !== id && places[x.id] === node);
      const from = places[id];
      setChosen((c) => ({
        ...c,
        [id]: node,
        ...(other && node !== OUT && { [other.id]: from ?? wanted + 1 }),
      }));
    },
    take: () => {
      if (wanted > nodes.length) updateCluster({ deployment: 'cluster', nodeCount: wanted });
      takeAll(
        open.map((x) => ({ node: x.node, facts: x.machine.facts })),
        canDeploy,
      );
    },
  };
}

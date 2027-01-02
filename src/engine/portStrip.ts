// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { portsForPaths } from './cables.ts';
import { sanPortSpeed } from '../model/derive.ts';
import { hasCeph, onHba, planStorages } from '../model/extraStorage.ts';
import type { NicSpeed, ProjectConfig, SanPortSpeed } from '../model/schema.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { portLost, type LostParts } from './lostParts.ts';
import { allNodes } from './networkRenderer.ts';
import { laneKeys, linkTraffic, type Traffic } from './topology.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';

/**
 * The port strip of the health sidebar (PLAN.md v1.11 item 6): one row per server, one block
 * per NIC port, sized by speed and coloured by the traffic its link carries. Built from the
 * same network plan as the live topology, so both always agree. Pure.
 */

export interface StripPort {
  /** `nic` = Ethernet port; `hba` = Fibre Channel or SAS port to the SAN. */
  kind: 'nic' | 'hba';
  /** Interface name on this server (the user's name, else `nicN`; `fc0`, `sas0` for HBAs). */
  name: string;
  speed: NicSpeed | SanPortSpeed;
  /** Label of the speed, e.g. `10 GbE`, `32G FC`, `12G SAS`. */
  speedLabel: string;
  gbps: number;
  /** Traffic the port carries; empty = not used. */
  traffic: Traffic[];
  /** Bond or NIC carrying it, or `mesh`; null when unused. */
  link: string | null;
  /** The line of the live topology it ends on: other servers may call their port differently. */
  lane?: string;
  /** RDMA-capable (RoCE v2), from its NIC row. */
  rdma: boolean;
  /** Block width in px: grows with the logarithm of the speed (1G 10px … 100G 50px). */
  width: number;
  /** Down in the simulated failure, or with nothing left to reach (v1.13 item 2). */
  lost?: boolean;
  /** The storage an HBA port reaches, by its storage ID. */
  storage?: string;
}

export interface StripRow {
  node: number;
  hostname: string;
  ports: StripPort[];
  /** The server is down, or cut off, in the simulated failure. */
  lost?: boolean;
}

export const portWidth = (gbps: number): number =>
  Math.round(10 + 6 * Math.log2(Math.max(gbps, 1)));

/**
 * One HBA port per multipath path for every SAN on Fibre Channel or SAS, the main one and the
 * extra ones (v1.13 item 4), numbered on across them (`fc0`, `fc1`, then `fc2` for the second
 * SAN); none for iSCSI or NVMe/TCP.
 */
function hbaPorts(config: ProjectConfig): StripPort[] {
  const count: Record<'fc' | 'sas', number> = { fc: 0, sas: 0 };
  return planStorages(config)
    .filter(onHba)
    .flatMap((p) => {
      const hba = sanPortSpeed({
        sharedBlockProtocol: p.blockProtocol,
        sanPortSpeed: p.sanPortSpeed,
      })!;
      const prefix = p.blockProtocol === 'sas' ? 'sas' : 'fc';
      return Array.from(
        { length: prefix === 'fc' ? portsForPaths(p.paths) : p.paths },
        (): StripPort => ({
          kind: 'hba',
          name: `${prefix}${count[prefix]++}`,
          speed: hba.speed,
          speedLabel: hba.label,
          gbps: hba.gbps,
          rdma: false,
          traffic: ['storage'],
          link: 'san',
          width: portWidth(hba.gbps),
          storage: p.id,
        }),
      );
    });
}

function portsOf(plan: NetworkPlan, cephPublic: boolean): StripPort[] {
  return plan.nics.map((nic) => {
    const base = {
      kind: 'nic' as const,
      name: nic.name,
      speed: nic.speed,
      speedLabel: `${NIC_SPEED_LABEL[nic.speed]}${nic.rdma ? ' RDMA' : ''}`,
      rdma: nic.rdma,
      gbps: nic.gbps,
      width: portWidth(nic.gbps),
    };
    if (plan.mesh?.ports.includes(nic.name))
      return {
        ...base,
        traffic: [plan.mesh.role === 'cephPublic' ? 'ceph' : 'storage'],
        link: 'mesh',
      };
    const link = plan.links.find((l) => l.members.some((m) => m.slot === nic.slot));
    if (!link || link.purposes.includes('unused')) return { ...base, traffic: [], link: null };
    return {
      ...base,
      traffic: linkTraffic(link, plan, cephPublic),
      link: link.name,
    };
  });
}

export function portStrip(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
  lost?: LostParts,
): StripRow[] {
  const cephPublic = hasCeph(config);
  const mainId = planStorages(config)[0]!.id;
  return allNodes(config).map((n) => {
    const own = planForNode(config, n.index, plan);
    const lanes = laneKeys(config, plan, n.index);
    const ports = [
      ...portsOf(own, cephPublic).map((p): StripPort => {
        const lane = p.link === null ? undefined : lanes.get(p.link);
        return lane === undefined || lane === p.link ? p : { ...p, lane };
      }),
      ...hbaPorts(config),
    ];
    if (!lost) return { node: n.index, hostname: n.hostname, ports };
    const slotOf = (name: string) => own.nics.find((x) => x.name === name)?.slot;
    return {
      node: n.index,
      hostname: n.hostname,
      lost: lost.servers.includes(n.index) || lost.cutOff.some((c) => c.node === n.index),
      ports: ports.map((p) => {
        const slot = p.kind === 'nic' ? slotOf(p.name) : undefined;
        const down =
          p.kind === 'hba'
            ? p.storage === mainId
              ? lost.hba.includes(n.index)
              : lost.servers.includes(n.index) ||
                (lost.extraPaths[p.storage!]?.includes(n.index) ?? false)
            : slot !== undefined && p.link !== null && portLost(lost, n.index, slot);
        return down ? { ...p, lost: true } : p;
      }),
    };
  });
}

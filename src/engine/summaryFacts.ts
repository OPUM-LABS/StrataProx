import { NIC_SPEED_LABEL, describeNics } from '../model/derive.ts';
import { describeSdn } from './sdnGenerator.ts';
import { CEPH_MEDIA_LABEL, cephCapacity, describeHosts, formatTb, pct } from './cephCapacity.ts';
import {
  BACKUP_SOLUTION_LABEL,
  MESH_MODE_LABEL,
  PBS_PLACEMENT_LABEL,
  PRIMARY_STORAGE_LABEL,
} from '../model/labels.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { roleLabel, type NetworkPlan } from './networkGenerator.ts';

export interface FactGroup {
  title: string;
  facts: [string, string][];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Architecture facts shown in the Summary tab and in exports. */
export function summaryFacts(config: ProjectConfig, plan: NetworkPlan): FactGroup[] {
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;
  const prefix = network.addressing.nodeNamePrefix;
  const bonds = plan.links.filter((l) => l.kind === 'bond');
  const vlanIds = [
    ...new Set(plan.assignments.map((a) => a.vlan).filter((v): v is number => v !== null)),
  ].sort((a, b) => a - b);
  const corosync = plan.assignments.filter((a) => a.role.startsWith('corosync'));
  const features = [
    backup.features.gpuPassthrough && 'GPU passthrough',
    backup.features.nestedVirt && 'nested virtualization',
    backup.features.vlanAwareBridges && 'VLAN-aware bridges',
  ].filter(Boolean);

  return [
    {
      title: 'Cluster & compute',
      facts: [
        [
          'Topology',
          d.isCluster ? `${d.nodeCount}-node cluster “${cluster.clusterName}”` : 'Standalone node',
        ],
        [
          'Nodes',
          `${prefix}1${d.nodeCount > 1 ? ` … ${prefix}${d.nodeCount}` : ''}.${network.addressing.domain}`,
        ],
        [
          'Quorum',
          d.isCluster
            ? `${d.expectedVotes} votes${d.hasQDevice ? ` (incl. QDevice${cluster.qdeviceAddress ? ` ${cluster.qdeviceAddress}` : ''})` : ''}, ${d.quorum} required`
            : '—',
        ],
        ['Tolerated failures', plural(d.toleratedNodeFailures, 'node')],
        [
          'Proxmox VE',
          `${config.meta.pveVersion}.x · ${backup.repository === 'enterprise' ? 'enterprise' : 'no-subscription'} repository`,
        ],
      ],
    },
    {
      title: 'Network',
      facts: [
        ['NICs per node', describeNics(config)],
        [
          'Bonds',
          bonds.length
            ? bonds
                .map((b) => `${b.name} (2× ${NIC_SPEED_LABEL[b.members[0]!.speed]}, ${b.bondMode})`)
                .join(', ')
            : 'none',
        ],
        [
          'VLANs',
          network.switch.vlan8021q
            ? vlanIds.length
              ? vlanIds.join(', ')
              : 'none used'
            : 'not available',
        ],
        [
          'Corosync',
          corosync.length
            ? corosync
                .map((a) => `${roleLabel(a.role).replace('Corosync ', '')} on ${a.iface}`)
                .join(', ')
            : '—',
        ],
        [
          'Stack',
          network.stack === 'sdn' ? 'Proxmox SDN on Linux bridges' : 'Linux bridges & bonds',
        ],
        ...(network.stack === 'sdn'
          ? ([['SDN', describeSdn(config, plan) ?? '—']] as [string, string][])
          : []),
      ],
    },
    {
      title: 'Storage',
      facts: [
        ['Primary', PRIMARY_STORAGE_LABEL[storage.primary]],
        ...(storage.primary === 'shared-block'
          ? ([
              [
                'SAN',
                `${storage.sharedBlockProtocol === 'fc' ? 'Fibre Channel' : 'iSCSI'}, ${plural(storage.multipathPaths, 'path')}`,
              ],
            ] as [string, string][])
          : []),
        ...(storage.primary === 'ceph' ? cephFacts(config) : []),
        ...(storage.primary === 'shared-file'
          ? ([['Protocol', storage.sharedFileProtocol.toUpperCase()]] as [string, string][])
          : []),
        [
          'Storage network',
          plan.mesh
            ? `Full mesh, ${MESH_MODE_LABEL[plan.mesh.mode]}`
            : storage.dedicatedStorageNetwork
              ? 'Dedicated'
              : 'Shared with other traffic',
        ],
        ['Boot disks', storage.bootDisk === 'zfs-mirror' ? 'ZFS RAID1 mirror' : 'Single disk'],
      ],
    },
    {
      title: 'Backup & operations',
      facts: [
        ['Backup', BACKUP_SOLUTION_LABEL[backup.solution]],
        ...(d.usesPbs
          ? ([['PBS placement', PBS_PLACEMENT_LABEL[backup.pbsPlacement]]] as [string, string][])
          : []),
        [
          'Offsite copy',
          backup.solution === 'none'
            ? '—'
            : backup.offsiteCopy || (d.usesPbs && backup.pbsPlacement === 'remote')
              ? 'Yes'
              : 'No',
        ],
        ['Features', features.join(', ') || 'none'],
      ],
    },
  ];
}

function cephFacts(config: ProjectConfig): [string, string][] {
  const cap = cephCapacity(config);
  return [
    [
      'Ceph OSDs',
      cap.uniform
        ? `${cap.osdCount} × ${formatTb(cap.osdSizeTb)} ${CEPH_MEDIA_LABEL[cap.media]} (${plural(cap.osdsPerNode, 'OSD')} per node)`
        : `${cap.osdCount} OSDs — ${describeHosts(cap)}`,
    ],
    [
      'Ceph capacity',
      `${formatTb(cap.rawTb)} raw · ${formatTb(cap.usableTb)} usable (size ${cap.size}/min ${cap.minSize}) · plan ≤ ${formatTb(cap.recommendedTb)}${cap.strandedTb > 0.01 ? ` · ${formatTb(cap.strandedTb)} raw unusable (uneven nodes)` : ''}`,
    ],
    ...(cap.plannedTb === null || cap.plannedFill === null
      ? []
      : ([['Planned data', `${formatTb(cap.plannedTb)} (${pct(cap.plannedFill)} of usable)`]] as [
          string,
          string,
        ][])),
  ];
}

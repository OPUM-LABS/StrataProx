import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL, describeNics } from '../model/derive.ts';
import { describeSdn } from './sdnGenerator.ts';
import { cephCapacity, describeHosts, formatTb, pct } from './cephCapacity.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';

export interface FactGroup {
  title: string;
  facts: [string, string][];
}

/** Architecture facts shown in the Summary tab and in exports. */
export function summaryFacts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): FactGroup[] {
  const m = MESSAGES[locale];
  const t = m.engine.summary;
  const L = t.labels;
  const v = t.values;
  const labels = m.common.labels;
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;
  const prefix = network.addressing.nodeNamePrefix;
  const bonds = plan.links.filter((l) => l.kind === 'bond');
  const vlanIds = [
    ...new Set(plan.assignments.map((a) => a.vlan).filter((id): id is number => id !== null)),
  ].sort((a, b) => a - b);
  const corosync = plan.assignments.filter((a) => a.role.startsWith('corosync'));
  const features = [
    backup.features.gpuPassthrough && v.gpuPassthrough,
    backup.features.nestedVirt && v.nestedVirt,
    backup.features.vlanAwareBridges && v.vlanAwareBridges,
  ].filter(Boolean);

  return [
    {
      title: t.groups.cluster,
      facts: [
        [L.topology, d.isCluster ? v.cluster(d.nodeCount, cluster.clusterName) : v.standalone],
        [
          L.nodes,
          `${prefix}1${d.nodeCount > 1 ? ` … ${prefix}${d.nodeCount}` : ''}.${network.addressing.domain}`,
        ],
        [
          L.quorum,
          d.isCluster
            ? v.quorum(d.expectedVotes, d.hasQDevice, cluster.qdeviceAddress, d.quorum)
            : t.dash,
        ],
        [L.toleratedFailures, v.nodeCount(d.toleratedNodeFailures)],
        [L.pve, v.pve(config.meta.pveVersion, backup.repository === 'enterprise')],
      ],
    },
    {
      title: t.groups.network,
      facts: [
        [L.nicsPerNode, describeNics(config, locale)],
        [
          L.bonds,
          bonds.length
            ? bonds
                .map((b) =>
                  v.bond(
                    b.name,
                    m.common.num(NIC_SPEED_LABEL[b.members[0]!.speed]),
                    b.bondMode ?? '',
                  ),
                )
                .join(', ')
            : v.none,
        ],
        [
          L.vlans,
          network.switch.vlan8021q
            ? vlanIds.length
              ? vlanIds.join(', ')
              : v.noneUsed
            : v.notAvailable,
        ],
        [
          L.corosync,
          corosync.length
            ? corosync
                .map((a) => v.corosyncOn(a.role === 'corosync0' ? 'link0' : 'link1', a.iface))
                .join(', ')
            : t.dash,
        ],
        [L.stack, network.stack === 'sdn' ? v.stackSdn : v.stackLinux],
        ...(network.stack === 'sdn'
          ? ([[L.sdn, describeSdn(config, plan, locale) ?? t.dash]] as [string, string][])
          : []),
      ],
    },
    {
      title: t.groups.storage,
      facts: [
        [L.primary, labels.primaryStorage[storage.primary]],
        ...(storage.primary === 'shared-block'
          ? ([
              [
                L.san,
                v.san(
                  storage.sharedBlockProtocol === 'fc' ? 'Fibre Channel' : 'iSCSI',
                  storage.multipathPaths,
                ),
              ],
            ] as [string, string][])
          : []),
        ...(storage.primary === 'ceph' ? cephFacts(config, locale) : []),
        ...(storage.primary === 'shared-file'
          ? ([[L.protocol, storage.sharedFileProtocol.toUpperCase()]] as [string, string][])
          : []),
        [
          L.storageNetwork,
          plan.mesh
            ? v.fullMesh(labels.meshMode[plan.mesh.mode])
            : storage.dedicatedStorageNetwork
              ? v.dedicated
              : v.shared,
        ],
        [
          L.bootDisks,
          storage.bootDisk === 'zfs-mirror'
            ? v.bootZfsMirror
            : storage.bootDisk === 'hw-raid'
              ? v.bootHwRaid
              : v.bootSingle,
        ],
      ],
    },
    {
      title: t.groups.backup,
      facts: [
        [L.backup, labels.backupSolution[backup.solution]],
        ...(d.usesPbs
          ? ([[L.pbsPlacement, labels.pbsPlacement[backup.pbsPlacement]]] as [string, string][])
          : []),
        [
          L.offsiteCopy,
          backup.solution === 'none'
            ? t.dash
            : backup.offsiteCopy || (d.usesPbs && backup.pbsPlacement === 'remote')
              ? v.yes
              : v.no,
        ],
        [L.features, features.join(', ') || v.none],
      ],
    },
  ];
}

function cephFacts(config: ProjectConfig, locale: Locale): [string, string][] {
  const m = MESSAGES[locale];
  const t = m.engine.summary;
  const tb = (x: number) => m.common.num(formatTb(x));
  const cap = cephCapacity(config);
  return [
    [
      t.labels.cephOsds,
      cap.uniform
        ? t.values.osdsUniform(
            cap.osdCount,
            tb(cap.osdSizeTb),
            m.common.labels.cephMedia[cap.media],
            cap.osdsPerNode,
          )
        : t.values.osdsMixed(cap.osdCount, describeHosts(cap, locale)),
    ],
    [
      t.labels.cephCapacity,
      t.values.cephCapacity(
        tb(cap.rawTb),
        tb(cap.usableTb),
        cap.size,
        cap.minSize,
        tb(cap.recommendedTb),
        cap.strandedTb > 0.01 ? tb(cap.strandedTb) : null,
      ),
    ],
    ...(cap.plannedTb === null || cap.plannedFill === null
      ? []
      : ([
          [t.labels.plannedData, t.values.plannedData(tb(cap.plannedTb), pct(cap.plannedFill))],
        ] as [string, string][])),
  ];
}

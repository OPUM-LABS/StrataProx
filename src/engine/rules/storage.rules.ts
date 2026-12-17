import { MESH_MODE_LABEL } from '../../model/labels.ts';
import {
  CEPH_FULL,
  CEPH_NEARFULL,
  CEPH_MEDIA_LABEL,
  cephCapacity,
  describeHosts,
  formatTb,
  pct,
} from '../cephCapacity.ts';
import { DOCS, type Rule, type RuleHit } from './types.ts';

export const storageRules: Rule[] = [
  // --- Ceph ----------------------------------------------------------------
  {
    id: 'ceph.min-nodes',
    category: 'ceph',
    label: 'Ceph has enough nodes',
    step: 'cluster',
    field: 'cluster.nodeCount',
    docs: DOCS.ceph,
    evaluate: ({ d }) => {
      if (!d.isHyperConverged) return null;
      if (d.nodeCount < 3)
        return {
          severity: 'critical',
          title: `Ceph with ${d.nodeCount} node${d.nodeCount === 1 ? '' : 's'}`,
          detail:
            'Ceph needs at least 3 nodes (3 MONs for quorum, size=3/min_size=2 pools with host failure domain). With fewer nodes you must lower replication or failure domain, risking data loss and I/O freezes when a node is down. Use ZFS replication for 2 nodes instead.',
          inputs: { nodes: d.nodeCount },
          field: d.isCluster ? 'cluster.nodeCount' : 'cluster.deployment',
        };
      if (d.nodeCount === 3)
        return {
          severity: 'info',
          title: '3-node Ceph cannot self-heal',
          detail:
            'Three nodes run size=3/min_size=2 pools fine, but after a node failure Ceph has nowhere to re-create the third copy and stays degraded until the node returns. A 4th node allows automatic recovery.',
          inputs: { nodes: 3 },
        };
      return null;
    },
  },
  {
    id: 'ceph.network-speed',
    category: 'ceph',
    label: 'Ceph network is fast enough',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.ceph,
    evaluate: ({ config, d }): RuleHit | null => {
      if (!d.isHyperConverged) return null;
      if (d.fastestNicGbps < 10)
        return {
          severity: 'critical',
          title: `Ceph on ${d.fastestNicGbps} GbE`,
          detail:
            'Every write is replicated to other nodes over the network. Below 10 GbE, recovery after a disk or node failure takes hours and VM I/O suffers severely. Proxmox requires at least 10 GbE for Ceph.',
          inputs: { fastest: d.fastestNicGbps },
        };
      if (d.fastestNicGbps === 10)
        return cephCapacity(config).mediaUsed.includes('nvme')
          ? {
              severity: 'warning',
              title: 'NVMe OSDs on 10 GbE',
              detail:
                'A single NVMe drive can outrun a 10 GbE link, so the network caps write speed and makes recovery slow. Plan 25 GbE or faster for the Ceph network.',
              inputs: { fastest: 10, media: 'nvme' },
            }
          : {
              severity: 'info',
              title: '10 GbE is the Ceph minimum',
              detail:
                'Enough for HDD and SATA SSD OSDs. With NVMe OSDs a single 10 GbE link becomes the bottleneck; 25 GbE or faster is recommended.',
              inputs: { fastest: 10 },
            };
      return null;
    },
  },
  {
    id: 'ceph.dedicated-network',
    category: 'ceph',
    label: 'Ceph traffic is separated',
    step: 'storage',
    field: 'storage.dedicatedStorageNetwork',
    docs: DOCS.ceph,
    evaluate: ({ config, d }) =>
      d.isHyperConverged && d.isCluster && !config.storage.dedicatedStorageNetwork && !d.isFullMesh
        ? {
            severity: 'warning',
            title: 'Ceph without a dedicated network',
            detail:
              'Ceph replication and recovery share links with VM and Corosync traffic. Recovery bursts then cause VM latency spikes and Corosync token loss. Use dedicated NICs for Ceph (optionally a separate cluster network for OSD replication).',
            inputs: { dedicated: false },
          }
        : null,
  },
  {
    id: 'ceph.replicas',
    category: 'ceph',
    label: 'Ceph keeps three copies',
    step: 'storage',
    field: 'storage.ceph.replicas',
    docs: DOCS.ceph,
    evaluate: ({ config, d }) =>
      d.isHyperConverged && config.storage.ceph.replicas === 2
        ? {
            severity: 'critical',
            title: 'Ceph pool with only 2 copies',
            detail:
              'With size=2 a single failed disk leaves one copy. With min_size=2 all I/O on the affected PGs then stops until recovery; lowering min_size to 1 keeps VMs running but risks permanent data loss if that last copy fails or is corrupt. Proxmox recommends size=3/min_size=2.',
            inputs: { replicas: 2 },
          }
        : null,
  },
  {
    id: 'ceph.capacity',
    category: 'ceph',
    label: 'Ceph has room for the planned data',
    step: 'storage',
    field: 'storage.ceph.plannedDataTb',
    docs: DOCS.ceph,
    evaluate: ({ config, d }) => {
      if (!d.isHyperConverged) return null;
      const cap = cephCapacity(config);
      if (cap.plannedTb === null || cap.plannedFill === null) return null;
      if (cap.plannedTb <= cap.recommendedTb) return null;
      const inputs = {
        planned: cap.plannedTb,
        raw: cap.rawTb,
        replicas: cap.size,
        nodes: cap.nodes,
      };
      if (cap.plannedFill >= CEPH_NEARFULL)
        return {
          severity: 'critical',
          title:
            cap.plannedFill >= 1
              ? `${formatTb(cap.plannedTb)} does not fit into Ceph`
              : `${formatTb(cap.plannedTb)} fills Ceph to ${pct(cap.plannedFill)}`,
          detail: `The cluster holds at most ${formatTb(cap.usableTb)} with ${cap.size} copies. Above ${pct(CEPH_NEARFULL)} Ceph warns (nearfull) and at ${pct(CEPH_FULL)} it blocks all writes. Add OSDs or larger disks; plan for at most ${formatTb(cap.recommendedTb)}.`,
          inputs,
        };
      return {
        severity: 'warning',
        title: `${formatTb(cap.plannedTb)} leaves too little Ceph headroom`,
        detail: `It fits (${pct(cap.plannedFill)} of ${formatTb(cap.usableTb)} usable), but ${
          cap.limit === 'node-loss'
            ? 'after a node failure the recovered data would push the remaining nodes past nearfull'
            : cap.limit === 'osd-loss'
              ? 'after a disk failure the other disks in that node would run past nearfull'
              : 'there is no room left for growth, snapshots and rebalancing'
        }. Plan for at most ${formatTb(cap.recommendedTb)}.`,
        inputs,
      };
    },
  },
  {
    id: 'ceph.osd-count',
    category: 'ceph',
    label: 'Ceph has several OSDs per node',
    step: 'storage',
    field: 'storage.ceph.osdsPerNode',
    docs: DOCS.ceph,
    evaluate: ({ config, d }) => {
      if (!d.isHyperConverged) return null;
      const single = cephCapacity(config).hosts.filter((h) => h.osdsPerNode === 1);
      if (!single.length) return null;
      return {
        severity: 'warning',
        title:
          single.length === d.nodeCount
            ? 'One OSD per node'
            : `One OSD on ${single.map((h) => h.hostname).join(', ')}`,
        detail:
          'A single failed disk then takes out a whole node’s copy, and Ceph spreads load over very few drives. Use at least two, ideally four or more OSDs per node of the same size.',
        inputs: { nodes: single.map((h) => h.node).join(',') },
      };
    },
  },
  {
    id: 'ceph.uneven',
    category: 'ceph',
    label: 'Ceph nodes are balanced',
    step: 'storage',
    field: 'storage.ceph.nodes',
    docs: DOCS.ceph,
    evaluate: ({ config, d }): RuleHit | null => {
      if (!d.isHyperConverged) return null;
      const cap = cephCapacity(config);
      if (cap.nodes < cap.size) return null;
      const raws = cap.hosts.map((h) => h.rawTb);
      const spread = Math.max(...raws) / Math.min(...raws);
      const stranded = cap.strandedTb / cap.rawTb;
      if (stranded >= 0.05)
        return {
          severity: 'warning',
          title: `${formatTb(cap.strandedTb)} of Ceph raw capacity is unusable`,
          detail: `Each node holds at most one copy of every object, so with ${cap.size} copies the larger nodes cannot be filled beyond what the smaller ones can mirror (${describeHosts(cap)}). Even out the nodes or add disks to the smaller ones.`,
          inputs: { raws: raws.join(','), size: cap.size },
        };
      if (spread > 1.2 || cap.mediaUsed.length > 1)
        return {
          severity: 'info',
          title: 'Uneven Ceph nodes',
          detail: `${describeHosts(cap)}. Ceph weights OSDs by size, so larger nodes get more data and more I/O${cap.mediaUsed.length > 1 ? ', and mixed disk types make the slowest OSDs set the pace — use device classes (pveceph pool create … --crush_rule) to keep pools on one type' : ''}. Failure planning already accounts for losing the largest node.`,
          inputs: { raws: raws.join(','), media: cap.mediaUsed.join(',') },
        };
      return null;
    },
  },
  {
    id: 'ceph.media',
    category: 'ceph',
    label: 'Ceph OSD media suits VM disks',
    step: 'storage',
    field: 'storage.ceph.media',
    docs: DOCS.ceph,
    evaluate: ({ config, d }) =>
      d.isHyperConverged && cephCapacity(config).mediaUsed.includes('hdd')
        ? {
            severity: 'info',
            title: `${CEPH_MEDIA_LABEL.hdd} OSDs are slow for VM disks`,
            detail:
              'Spinning disks give few IOPS and long recovery times. Put each OSD’s DB/WAL on an enterprise SSD/NVMe, or use HDD pools only for bulk data and backups.',
            inputs: { media: 'hdd' },
          }
        : null,
  },
  {
    id: 'ceph.hardware',
    category: 'ceph',
    label: 'Ceph hardware guidance',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.ceph,
    evaluate: ({ d }) =>
      d.isHyperConverged
        ? {
            severity: 'info',
            title: 'Ceph needs raw disks',
            detail:
              'Use an HBA (or RAID controller in IT/passthrough mode) — never hardware RAID volumes as OSDs. Prefer enterprise SSDs/NVMe with power-loss protection, and plan RAM: roughly 4–8 GiB per OSD plus MON/MGR.',
            inputs: {},
          }
        : null,
  },

  // --- ZFS replication -----------------------------------------------------
  {
    id: 'storage.zfs-replication-standalone',
    category: 'storage',
    label: 'Replication has a target',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replication,
    evaluate: ({ config, d }) =>
      config.storage.primary === 'zfs-replication' && !d.isCluster
        ? {
            severity: 'info',
            title: 'Replication needs a second node',
            detail:
              'Storage replication (pvesr) copies ZFS volumes between cluster nodes. On a standalone host this is plain local ZFS — backups are the only copy.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.zfs-replication-rpo',
    category: 'storage',
    label: 'Replication data-loss window understood',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replication,
    evaluate: ({ config, d }) =>
      config.storage.primary === 'zfs-replication' && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'info',
            title: 'HA with ZFS replication may lose recent writes',
            detail:
              'Replication is asynchronous (shortest interval 1 minute). When HA recovers a guest on another node it starts from the last replicated snapshot; changes since then are lost. Suitable where an RPO of minutes is acceptable.',
            inputs: {},
          }
        : null,
  },
  {
    id: 'storage.zfs-replication-scale',
    category: 'storage',
    label: 'Replication fits cluster size',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.replication,
    evaluate: ({ config, d }) =>
      config.storage.primary === 'zfs-replication' && d.nodeCount > 4
        ? {
            severity: 'warning',
            title: `ZFS replication across ${d.nodeCount} nodes`,
            detail:
              'Each replication job targets specific nodes and each guest must be replicated to every node HA may move it to. This grows quickly and wastes capacity; for larger clusters Ceph or shared storage is a better fit.',
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },

  // --- Shared storage ------------------------------------------------------
  {
    id: 'storage.multipath',
    category: 'storage',
    label: 'SAN has multiple paths',
    step: 'storage',
    field: 'storage.multipathPaths',
    docs: DOCS.multipath,
    evaluate: ({ config }) =>
      config.storage.primary === 'shared-block' && config.storage.multipathPaths < 2
        ? {
            severity: 'warning',
            title: 'Single path to the SAN',
            detail:
              'One cable, HBA, switch or controller port failure makes every LUN disappear and freezes all guests. Configure at least two independent paths with multipath-tools.',
            inputs: { paths: config.storage.multipathPaths },
          }
        : null,
  },
  {
    id: 'storage.shared-lvm',
    category: 'storage',
    label: 'Shared LVM limitations',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.storage,
    evaluate: ({ config }) =>
      config.storage.primary === 'shared-block'
        ? {
            severity: 'info',
            title: 'Use thick LVM on shared LUNs',
            detail: `Put a shared (thick) LVM volume group on the multipath device — LVM-thin is not cluster-safe. ${config.meta.pveVersion === 9 ? 'PVE 9 adds snapshots on shared LVM as a technology preview (volume chains); on older setups there are no VM snapshots on this storage.' : 'Shared LVM on PVE 8 does not support VM snapshots.'}`,
            inputs: {},
          }
        : null,
  },
  {
    id: 'spof.nas',
    category: 'spof',
    label: 'Shared storage is not a single point of failure',
    step: 'storage',
    field: 'storage.primary',
    docs: DOCS.storage,
    evaluate: ({ config, d }) =>
      (config.storage.primary === 'shared-file' || config.storage.primary === 'shared-block') &&
      d.isCluster &&
      config.cluster.haRequired
        ? {
            severity: 'warning',
            title: `The ${config.storage.primary === 'shared-file' ? 'NAS' : 'SAN'} is a single point of failure`,
            detail:
              'HA protects against node failures, but every guest disk lives on one external system. Make sure it has redundant controllers, power and network paths — otherwise its outage stops the whole cluster.',
            inputs: { storage: config.storage.primary },
          }
        : null,
  },

  // --- Boot disk -----------------------------------------------------------
  {
    id: 'spof.boot-disk',
    category: 'spof',
    label: 'Boot disk is mirrored',
    step: 'storage',
    field: 'storage.bootDisk',
    docs: DOCS.zfs,
    evaluate: ({ config, d }) =>
      config.storage.bootDisk === 'single'
        ? {
            severity: 'warning',
            title: 'Single boot disk',
            detail: d.isCluster
              ? 'A failed OS disk takes the node down and requires a reinstall and re-join. A ZFS RAID1 mirror (selectable in the installer) avoids this for the price of a second small SSD.'
              : 'A failed OS disk takes down the only host and every guest on it. Use a ZFS RAID1 mirror (selectable in the installer).',
            inputs: { bootDisk: 'single' },
          }
        : null,
  },

  // --- Full mesh -----------------------------------------------------------
  {
    id: 'mesh.port-count',
    category: 'mesh',
    label: 'Enough ports for the mesh',
    step: 'network',
    field: 'network.nicGroups',
    docs: DOCS.fullMesh,
    overridable: false,
    evaluate: ({ d }) =>
      d.isFullMesh && d.totalNics < d.nodeCount
        ? {
            severity: 'critical',
            title: 'Not enough NICs for a full mesh',
            detail: `Each node needs ${d.nodeCount - 1} ports for the mesh plus at least one for management/VM/Corosync traffic — ${d.nodeCount} in total, but only ${d.totalNics} are planned.`,
            inputs: { nics: d.totalNics, nodes: d.nodeCount },
          }
        : null,
  },
  {
    id: 'mesh.node-count',
    category: 'mesh',
    label: 'Mesh size',
    step: 'storage',
    field: 'storage.storageTopology',
    docs: DOCS.fullMesh,
    evaluate: ({ d }) =>
      d.isFullMesh && d.nodeCount > 3
        ? {
            severity: d.nodeCount > 5 ? 'critical' : 'warning',
            title: `Full mesh with ${d.nodeCount} nodes`,
            detail: `A full mesh needs ${(d.nodeCount * (d.nodeCount - 1)) / 2} direct cables and ${d.nodeCount - 1} ports per node. It is the documented pattern for 3 nodes and gets impractical beyond that — use storage switches.`,
            inputs: { nodes: d.nodeCount },
          }
        : null,
  },
  {
    id: 'mesh.routing-mode',
    category: 'mesh',
    label: 'Mesh survives a cable failure',
    step: 'storage',
    field: 'storage.meshMode',
    docs: DOCS.fullMesh,
    evaluate: ({ config, d }) => {
      const mode = config.storage.meshMode;
      if (!d.isFullMesh || d.nodeCount < 3 || mode.startsWith('frr')) return null;
      return {
        severity: mode === 'routed-simple' ? 'warning' : 'info',
        title: `${MESH_MODE_LABEL[mode]} mesh`,
        detail:
          mode === 'routed-simple'
            ? 'With static routes a broken cable cuts the two nodes off from each other; traffic is not rerouted via the third node. FRR (OpenFabric or OSPF) reroutes automatically.'
            : 'A broadcast bond sends every packet on all mesh ports, halving usable bandwidth. FRR (OpenFabric or OSPF) uses each link point-to-point and reroutes on failure.',
        inputs: { mode },
      };
    },
  },
  {
    id: 'mesh.external-storage',
    category: 'mesh',
    label: 'Mesh fits the storage type',
    step: 'storage',
    field: 'storage.storageTopology',
    docs: DOCS.fullMesh,
    evaluate: ({ config, d }) =>
      d.isFullMesh &&
      (config.storage.primary === 'shared-block' || config.storage.primary === 'shared-file')
        ? {
            severity: 'warning',
            title: 'A node-to-node mesh cannot reach external storage',
            detail:
              'A full mesh only connects the cluster nodes with each other (Ceph, ZFS replication, migration). A SAN or NAS needs a switched storage network.',
            inputs: { storage: config.storage.primary },
          }
        : null,
  },
  {
    id: 'mesh.corosync',
    category: 'mesh',
    label: 'Mesh operating notes',
    step: 'storage',
    field: 'storage.storageTopology',
    docs: DOCS.fullMesh,
    evaluate: ({ d }) =>
      d.isFullMesh
        ? {
            severity: 'info',
            title: 'Full mesh: plan for growth and keep Corosync separate',
            detail:
              'Adding a node later means re-cabling to switches. Do not run Corosync only over the mesh — use it at most as an additional link besides a switched Corosync network.',
            inputs: {},
          }
        : null,
  },
];

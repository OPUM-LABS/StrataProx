/** English texts — namespace "storage". Keys are referenced as t.storage.<key>. */
export const storage = {
  step: {
    primaryLabel: 'Where do VM disks live?',
    primaryDesc: {
      'zfs-replication':
        'Each node has its own ZFS pool; pvesr replicates guests asynchronously (≥ 1 min interval). Failover may lose recent writes.',
      ceph: 'Distributed storage on the cluster nodes themselves. Needs ≥ 3 nodes, fast networking and HBA/IT-mode disks.',
      'shared-block':
        'LUNs over iSCSI, Fibre Channel or SAS, or NVMe over Fabrics, with multipath and shared LVM on top.',
      'shared-file':
        'NFS or SMB/CIFS export used by all nodes. Simple, but the NAS must itself be highly available.',
    },
    metro: {
      arrays: 'Arrays',
      single: 'One array',
      metro: 'Mirrored pair (metro)',
      hint: 'Two arrays mirror every write synchronously and show the hosts one LUN or namespace, with paths to both. A failed array is taken over by the other without a restart.',
      vendor: 'Mirroring feature',
      other: 'Other (metro / active-active)',
      witness: (name: string) => `${name} at a third site`,
      witnessOther: 'Witness',
      witnessDesc:
        'Decides which array carries on when the two lose sight of each other. Without it, both stop or both carry on: data stops, or diverges.',
      pathsLabel: 'Paths to each array',
      pathsHint:
        'Every server reaches both arrays: this many paths to each, so twice as many in all.',
    },
    sanFamily: 'SAN protocol',
    sanFamilies: { scsi: 'SCSI', nvme: 'NVMe over Fabrics' },
    sanTransport: 'Transport',
    sanTransports: {
      iscsi: 'iSCSI',
      fc: 'Fibre Channel',
      sas: 'SAS',
      'nvme-tcp': 'TCP',
      'nvme-roce': 'RoCE (RDMA)',
      'nvme-fc': 'Fibre Channel',
    },
    roceHint:
      'Needs RDMA-capable NICs (RoCE v2) on the storage network and lossless switches (PFC and ECN on the storage VLAN).',
    sanSpeed: 'Speed of each HBA port',
    sanSpeedHint: {
      fc: 'Fibre Channel generation of the HBAs and the fabric; the slower side sets the speed.',
      sas: 'SAS-3 (12G) or SAS-4 (24G); each path is one HBA port cabled to one array controller.',
      'nvme-fc':
        'Fibre Channel generation of the HBAs and the fabric; NVMe/FC needs HBAs and an array that support FC-NVMe.',
    },
    multipathLabel: 'Paths to the SAN (multipath)',
    multipathHint:
      'Independent paths via separate NICs/HBAs and switches, fabrics or array controllers.',
    fileProtocol: 'File protocol',
    bootLabel: 'Proxmox VE system disk',
    bootMirror: 'ZFS RAID1 mirror',
    bootMirrorDesc: 'Two disks, selectable in the installer. Survives a disk failure.',
    bootSingle: 'Single disk',
    bootSingleDesc: 'ext4/xfs or ZFS on one disk. A disk failure takes the node down.',
    bootHwRaid: 'Hardware RAID 1 / boot kit',
    bootHwRaidDesc:
      'Mirrored boot device from the vendor (e.g. Dell BOSS, HPE NS204i). Install ext4/xfs on it — no ZFS on hardware RAID — and monitor the controller.',
    recommended: 'Recommended',
    networkTitle: 'Storage network',
    dedicatedLabel: 'Dedicated storage network available',
    dedicatedDesc:
      'Separate NICs (and ideally switches) only for storage replication/Ceph/iSCSI/NFS traffic.',
    topologyLabel: 'Storage network topology',
    switched: 'Switched',
    switchedDesc: 'Every node connects to storage switches. Scales to any node count.',
    fullMesh: 'Full mesh (direct-attached)',
    fullMeshDesc: (ports: number) =>
      `Nodes cabled directly to each other, no storage switch. Each node needs ${ports} mesh port${ports === 1 ? '' : 's'}. Typical for 3-node Ceph.`,
    meshModeLabel: 'Mesh routing method',
    meshModeDesc: {
      'frr-openfabric':
        'Routed mesh with fabricd. Traffic reroutes via the third node if a cable fails.',
      'frr-ospf': 'Same resilience using OSPF (ospfd) — familiar to network engineers.',
      'routed-simple': 'Static /32 routes per peer. No failover when a cable breaks.',
      'broadcast-bond':
        'bond-mode broadcast across mesh ports. Simple, but duplicates every packet.',
    },
    pve9Before: 'Proxmox VE 9 can manage OpenFabric/OSPF meshes natively as an',
    pve9Fabric: 'SDN Fabric',
    pve9After:
      '(Datacenter → SDN → Fabrics); the plan will include both GUI steps and the equivalent FRR config.',
    pve8Install: 'On Proxmox VE 8 the mesh is configured manually: install',
    pve8Enable: ', enable the daemon in',
    pve8Deploy: 'and deploy a per-node',
    pve8After: '(generated in the plan).',
    corosyncOff: 'Keep Corosync off the mesh-only links.',
  },
  ceph: {
    title: 'Ceph disks & capacity',
    description:
      'The default OSD layout applies to every node unless a node has its own below. The calculator uses a replicated pool with the host failure domain.',
    osdsPerNodeDefault: 'OSD disks per node (default)',
    osdsPerNode: 'OSD disks per node',
    osdsHint: 'One OSD per data disk; not counting the boot disks.',
    diskSize: 'Disk size (TB)',
    diskSizeHint: 'As printed on the drive, e.g. 1.92, 3.84 or 7.68.',
    diskType: 'Disk type',
    replicas: 'Copies per object (pool size)',
    replicas3: '3 (size 3 / min 2)',
    replicas2: '2 (size 2 / min 2)',
    plannedLabel: 'Data to store (TB, optional)',
    plannedHint:
      'Total of all guest disks including expected growth. Leave empty to skip the check.',
    plannedPlaceholder: 'e.g. 8',
    raw: 'Raw',
    rawUniform: (osds: number, size: string) => `${osds} OSDs × ${size}`,
    rawMixed: (osds: number, nodes: number) => `${osds} OSDs on ${nodes} nodes`,
    usable: 'Usable',
    usableSub: (copies: number, tib: string) => `÷ ${copies} copies · ${tib}`,
    planAtMost: 'Plan for at most',
    planAtMostSub: (percent: string, tib: string) => `${percent} of usable · ${tib}`,
    plannedData: 'Planned data',
    notSpecified: 'not specified',
    ofUsable: (percent: string) => `${percent} of usable`,
    barScale: (safe: string, nearfull: string, full: string) =>
      `safe ${safe} · nearfull ${nearfull} · full ${full}`,
    noSelfHealing: (nodes: number, copies: number) =>
      `With ${nodes} nodes and ${copies} copies a failed node cannot be re-created elsewhere; data stays degraded until it returns.`,
    stranded: (tb: string) =>
      `${tb} of raw capacity on the larger nodes can never be used: each node holds at most one copy of every object.`,
    perNodeTitle: 'Nodes with different disks',
    customisedCount: (custom: number, nodes: number) => `${custom} of ${nodes} customised`,
    allDefault: 'all nodes use the default',
    colNode: 'Node',
    colOsds: 'OSD disks',
    colSize: 'Size (TB)',
    colType: 'Type',
    colRaw: 'Raw',
    colActions: 'Actions',
    osdsOn: (host: string) => `OSD disks on ${host}`,
    sizeOn: (host: string) => `Disk size on ${host} in TB`,
    typeOn: (host: string) => `Disk type on ${host}`,
    defaultLayout: (layout: string) => `Default · ${layout}`,
    useDefaultFor: (host: string) => `Use default disks for ${host}`,
    customiseFor: (host: string) => `Customise disks of ${host}`,
    useDefault: 'Use default',
    customise: 'Customise',
  },
};

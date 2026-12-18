/** Texts produced by src/engine/topology.ts (live topology diagram). Keep box labels short. */
export const topology = {
  /** Short role names in a node's NIC rows. */
  purpose: {
    frontend: 'vmbr0 · VMs',
    storage: 'storage',
    cephCluster: 'Ceph cluster',
    management: 'management',
    corosync: 'Corosync',
    unused: 'unused',
  },
  corosyncLinks: (links: string) => `Corosync ${links}`,
  meshRow: {
    ceph: 'mesh · Ceph',
    storage: 'mesh · storage',
  },
  qdevice: {
    title: 'QDevice witness',
    missingTitle: 'No QDevice',
    missingSub: 'tie-break vote missing',
  },
  pbs: {
    vmTitle: 'PBS as VM',
    title: 'Backup Server',
    vmSub: 'runs on this cluster',
    remoteSub: 'PBS · remote site',
    dedicatedSub: 'PBS · dedicated host',
  },
  veeam: { title: 'Veeam B&R', sub: 'Proxmox VE plug-in' },
  noBackup: { title: 'No backup', sub: 'nothing protects the data' },
  offsite: 'Offsite copy',
  switchCaps: {
    vlan: '802.1Q',
    noVlan: 'no VLANs',
    lacp: 'LACP',
    noLacp: 'no LACP',
  },
  switchTitle: 'Switch',
  switchTitleRedundant: (letter: string) => `Switch ${letter}`,
  switchSubRedundant: (caps: string) => `${caps} · MLAG/stack`,
  moreNodes: (count: number) => `+${count} more`,
  meshLabel: (mode: string) => `Full mesh · ${mode} · direct cables, no switch`,
  replicationLabel: 'Local ZFS on every node · asynchronous replication between nodes',
  osdCell: (host: string, osds: number, size: string) => `${host} · ${osds}× ${size}`,
  cephTitle: (nodeCount: number) =>
    `Ceph cluster · MON/MGR/OSDs on ${nodeCount === 1 ? 'the node' : `all ${nodeCount} nodes`}`,
  cephSub: (osds: number, usable: string, size: number, minSize: number) =>
    `${osds} OSDs · ${usable} usable · RBD pool size ${size} / min_size ${minSize}, failure domain host`,
  sanSub: (protocol: string, paths: number) =>
    `${protocol} · ${paths} path${paths === 1 ? '' : 's'} · shared LVM`,
  nasSub: (protocol: string) => `${protocol} share`,
  localLabel: 'Local ZFS on the node · no replication target',
  legend: {
    vm: 'VM / frontend',
    management: 'Management',
    corosync: 'Corosync',
    storage: 'Storage / migration',
    ceph: 'Ceph / mesh',
    backup: 'Backup',
    witness: 'QDevice witness',
  },
  captionCluster: (nodes: number, votes: number, quorum: number, tolerated: number) =>
    `${nodes}-node cluster · ${votes} votes, quorum ${quorum}, tolerates ${tolerated} node failure${tolerated === 1 ? '' : 's'}`,
  captionStandalone: 'Standalone node',
  redundantSwitches: 'redundant switches',
  singleSwitch: 'single switch',
  failure: {
    simulate: 'Simulate a failure',
    severity: { critical: 'Stops:', warning: 'Reduced:', info: 'Note:' },
    fails: (letter: string) => `Switch ${letter} fails`,
    failsSingle: 'The switch fails',
    failedSub: 'failed',
    laneDown: 'down',
    laneDegraded: (left: number, total: number) => `${left} of ${total} ports left`,
    verdict: {
      ok: 'Nothing stops: everything keeps running.',
      degraded: 'The cluster keeps running, with less redundancy.',
      outage: 'Outage: some services stop until the switch is back.',
    },
    vmDown: (link: string) => `${link} is down: the VMs lose their network.`,
    cephPublicDown: (link: string) =>
      `${link} is down: Ceph's public network is gone, VM disks stall.`,
    cephClusterDown: (link: string) =>
      `${link} is down: Ceph's cluster network is gone, OSDs cannot replicate and I/O stops.`,
    storageDown: (link: string) =>
      `${link} is down: the storage network is gone, VM disks on the shared storage stall.`,
    corosyncDown: (ha: boolean) =>
      `All Corosync links are down: the nodes lose quorum${ha ? ' and HA fences (reboots) them' : ''}.`,
    corosyncOneLeft: (links: string) => `Corosync keeps quorum over ${links}.`,
    managementDown: (link: string) => `${link} is down: web UI, SSH and API are unreachable.`,
    migrationDown: (link: string) => `${link} is down: live migration stops.`,
    backupNetworkDown: (link: string) => `${link} is down: backups stop.`,
    qdeviceDown: (letter: string) =>
      `The QDevice (connected to Switch ${letter}) is unreachable: no tie-break vote until it is back.`,
    backupHostDown: (letter: string) =>
      `The backup server (connected to Switch ${letter}) is unreachable: backups pause.`,
    degraded: (link: string, left: number, total: number) =>
      `${link} runs on ${left} of ${total} ports: less bandwidth, no further redundancy.`,
    meshUnaffected: 'The full mesh does not use the switches: Ceph keeps running.',
  },
};

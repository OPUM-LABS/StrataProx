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
  },
  captionCluster: (nodes: number, votes: number, quorum: number, tolerated: number) =>
    `${nodes}-node cluster · ${votes} votes, quorum ${quorum}, tolerates ${tolerated} node failure${tolerated === 1 ? '' : 's'}`,
  captionStandalone: 'Standalone node',
  redundantSwitches: 'redundant switches',
  singleSwitch: 'single switch',
};

import type { topology as en } from '../../en/engine/topology.ts';
import type { Translation } from '../../types.ts';

export const topology: Translation<typeof en> = {
  purpose: {
    frontend: 'vmbr0 · VMs',
    storage: 'Speicher',
    cephCluster: 'Ceph-Cluster',
    management: 'Mgmt',
    corosync: 'Corosync',
    unused: 'ungenutzt',
  },
  corosyncLinks: (links: string) => `Corosync ${links}`,
  meshRow: {
    ceph: 'Mesh · Ceph',
    storage: 'Mesh · Speicher',
  },
  qdevice: {
    title: 'QDevice-Zeuge',
    missingTitle: 'Kein QDevice',
    missingSub: 'Tie-Break-Stimme fehlt',
  },
  pbs: {
    vmTitle: 'PBS als VM',
    title: 'Backup Server',
    vmSub: 'läuft auf diesem Cluster',
    remoteSub: 'PBS · externer Standort',
    dedicatedSub: 'PBS · eigener Host',
  },
  veeam: { title: 'Veeam B&R', sub: 'Proxmox-VE-Plug-in' },
  noBackup: { title: 'Kein Backup', sub: 'Daten ungeschützt' },
  offsite: 'Offsite-Kopie',
  switchCaps: {
    vlan: '802.1Q',
    noVlan: 'keine VLANs',
    lacp: 'LACP',
    noLacp: 'kein LACP',
  },
  switchTitle: 'Switch',
  switchTitleRedundant: (letter: string) => `Switch ${letter}`,
  switchSubRedundant: (caps: string) => `${caps} · MLAG/Stack`,
  moreNodes: (count: number) => `+${count} weitere`,
  meshLabel: (mode: string) => `Full Mesh · ${mode} · Direktkabel, kein Switch`,
  replicationLabel: 'Lokales ZFS auf jedem Knoten · asynchrone Replikation zwischen Knoten',
  cephTitle: (nodeCount: number) =>
    `Ceph-Cluster · MON/MGR/OSDs auf ${nodeCount === 1 ? 'dem Knoten' : `allen ${nodeCount} Knoten`}`,
  cephSub: (osds: number, usable: string, size: number, minSize: number) =>
    `${osds} OSDs · ${usable} nutzbar · RBD-Pool size ${size} / min_size ${minSize}, Failure Domain host`,
  sanSub: (protocol: string, paths: number) =>
    `${protocol} · ${paths} ${paths === 1 ? 'Pfad' : 'Pfade'} · gemeinsames LVM`,
  nasSub: (protocol: string) => `${protocol}-Freigabe`,
  localLabel: 'Lokales ZFS auf dem Knoten · kein Replikationsziel',
  legend: {
    vm: 'VM / Frontend',
    management: 'Management',
    corosync: 'Corosync',
    storage: 'Speicher / Migration',
    ceph: 'Ceph / Mesh',
  },
  captionCluster: (nodes: number, votes: number, quorum: number, tolerated: number) =>
    `Cluster mit ${nodes} Knoten · ${votes} Stimmen, Quorum ${quorum}, verkraftet ${tolerated} ${tolerated === 1 ? 'Knotenausfall' : 'Knotenausfälle'}`,
  captionStandalone: 'Einzelner Knoten',
  redundantSwitches: 'redundante Switches',
  singleSwitch: 'ein Switch',
};

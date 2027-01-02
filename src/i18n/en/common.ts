// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type {
  BackupSolution,
  MeshMode,
  PrimaryStorage,
  ProjectConfig,
  TrafficRole,
} from '../../model/schema.ts';

/** Words and labels used across the app. */
/** What the parser and the browser say, in words. */
function plainValidation(message: string): string {
  if (message.startsWith('Not valid JSON')) return 'The file is cut off or damaged.';
  if (/quota/i.test(message))
    return 'This browser has no more room. Delete projects you no longer need, then try again.';
  const m = /^(\S+): Too (small|big): expected \S+ to be [<>]=?(\S+)$/.exec(message);
  return m ? `${m[1]}: must be ${m[2] === 'small' ? 'at least' : 'at most'} ${m[3]}` : message;
}

export const common = {
  language: 'Language',
  none: 'none',
  yes: 'Yes',
  no: 'No',
  /**
   * Translates a validation message produced by the schema or a parser (those stay English,
   * because they also validate imported files). English shows it unchanged.
   */
  /** Localises the decimal point of an already formatted number such as `1.92 TB`. */
  num: (formatted: string): string => formatted,
  outOfRange: (text: string, min: number, max: number) =>
    `${text} is not possible: from ${min} to ${max}.`,
  notTakenAs: (text: string, why: string, is: string) =>
    `“${text}” was not taken over: ${why.replace(/\.$/, '')}. It is still ${is || 'empty'}.`,
  notTaken: (text: string, is: string) =>
    `“${text}” is not possible and was not taken over: it is still ${is || 'empty'}.`,
  validationError: plainValidation,
  /** The search over everything (components/search). */
  search: {
    open: 'Search',
    placeholder: 'Search settings, guests, plan steps …',
    title: (keys: string) => `Search everything (${keys})`,
    none: (query: string) => `Nothing found for “${query}”.`,
    noneHint: 'Try another word, or fewer. German and English both work.',
    off: 'Not used in this plan yet. Opens the choice it depends on.',
    later: 'Shows something once there is a cluster.',
    portUse: 'What each port is used for',
    noCable: 'Ports without a cable',
    groups: {
      action: 'Actions',
      server: 'Servers',
      guest: 'VMs and containers',
      setting: 'Settings',
      page: 'Pages and sections',
      step: 'Plan steps',
      guide: 'Guide',
      snippet: 'Snippets',
    },
    close: 'Close',
    inGerman: 'Language: German',
    inEnglish: 'Language: English',
    results: (n: number) => `${n} results`,
  },
  close: 'Close',
  discardTyped: 'Close this and lose what you typed?',
  backTo: (page: string) => `Back to ${page}`,
  steps: {
    servers: { title: 'Servers' },
    cluster: { title: 'Hardware & licences' },
    network: { title: 'Networking' },
    storage: { title: 'Storage' },
    backup: { title: 'Backup' },
    rooms: { title: 'Rooms & power' },
    operations: { title: 'Administration' },
  },
  /** One-sentence explanations behind dotted terms (ui/Term.tsx). */
  glossary: {
    qdevice:
      'A small vote-only service on a separate machine that breaks ties, so half of the servers can fail without the cluster stopping.',
    quorum:
      'The majority of votes a cluster needs to keep running; without it the servers stop changing anything, to avoid split decisions.',
    corosync:
      'The cluster’s heartbeat: servers check on each other several times a second, so it needs a quiet, low-latency link. Link0 and link1 are two ways for it: when one is cut, the other keeps the cluster together.',
    ha: 'High availability: when a server fails, its VMs start again on the remaining servers automatically.',
    ceph: 'Storage built from the disks inside the servers; every block is kept on several servers.',
    osd: 'Ceph’s name for one data disk; each OSD stores a share of the data.',
    zfsReplication:
      'Each server keeps VM disks on its own disks and copies changes to another server every few minutes.',
    bond: 'Several ports combined into one link, for more bandwidth or a spare when a cable or switch fails.',
    lacp: 'A switch protocol (802.3ad) that lets both ends use all ports of a bond at once.',
    mlag: 'Two switches acting as one for bonds, so a bond survives losing a whole switch.',
    bmc: 'A small computer on the mainboard (iDRAC, iLO, IPMI) with its own network port: remote console and power, even when the server itself is down.',
    vlan: 'A tag that keeps kinds of traffic apart on the same cable, as if they were separate networks.',
    jumbo: 'Larger packets (MTU 9000) that move storage traffic with less overhead.',
    fullMesh: 'Servers cabled directly to each other, without a switch; works for 2–4 servers.',
    pbs: 'Proxmox Backup Server: keeps deduplicated backups of your VMs that it can verify.',
    offsite:
      'A further copy of the backups in another building, so a fire or ransomware cannot destroy both.',
    room: 'A place with its own power and fire protection: a server room, a rack room or a building. Whatever stands in a room fails with it.',
    bridge:
      'What the VMs of a server are plugged into, like a switch inside it (vmbr0). With a port they reach the network, without one only each other.',
    linuxVlan:
      'A VLAN for the servers themselves, such as vmbr0.30: each server gets an address in it. VMs do not use it.',
    vnet: 'A network for VMs that the SDN creates on every server under one name; a VM picks it like a bridge. Its zone says how it travels between the servers: usually as a VLAN.',
    guest: 'A virtual machine or a container: whatever runs on the servers.',
    retention:
      'Which backups stay. “Prune” removes those that no rule keeps any more; the space comes back with the next garbage collection.',
    garbageCollection:
      'Backups share their data blocks. This job deletes the blocks that no backup needs any more; until it has run, removed backups free no space.',
    realm:
      'Where an account comes from: “pam” are the Linux users of the servers, “pve” the users of Proxmox VE itself, others a directory such as Active Directory. It stands behind the name: root@pam.',
    collector:
      'A script that reads how a server is set up and writes it to one file. It changes nothing and reads no passwords or keys.',
    sdn: 'Software-defined networking: guest networks (zones, VNets) managed for the whole cluster in the web interface.',
  },
  /** Opens the explanation of a term. */
  /** Before the glossary tips beside a section title. */
  termsLabel: 'Explained:',
  /** Button of a section in the expert view. */
  explain: 'Explain',
  termName: {
    qdevice: 'QDevice',
    quorum: 'Quorum',
    corosync: 'Corosync',
    ha: 'HA',
    ceph: 'Ceph',
    osd: 'OSD',
    zfsReplication: 'ZFS replication',
    bond: 'Bond',
    lacp: 'LACP',
    mlag: 'MLAG',
    bmc: 'BMC',
    vlan: 'VLAN',
    jumbo: 'Jumbo frames',
    fullMesh: 'Full mesh',
    pbs: 'PBS',
    offsite: 'Offsite copy',
    room: 'Room',
    bridge: 'Bridge',
    linuxVlan: 'Linux VLAN',
    vnet: 'VNet and zone',
    guest: 'Guest',
    retention: 'Prune',
    garbageCollection: 'Garbage collection',
    realm: 'Realm',
    collector: 'Collector',
    sdn: 'SDN',
  },
  termAria: (term: string) => `What is ${term}?`,
  infoAria: (label: string) => `About: ${label}`,
  more: 'More about this',
  /** The wizard's sections: the list in the step rail, folding, and a finding in one. */
  sections: {
    isDefault: 'Default',
    list: (step: string) => `Sections of ${step}`,
    onThisPage: 'On this page',
    toTop: 'To the top',
    collapseAll: 'Collapse all',
    expandAll: 'Expand all',
    critical: 'Critical finding in this section',
    warning: 'Warning in this section',
    question: 'An open question in this section',
  },
  stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
  viewDeploymentPlan: 'View deployment plan',
  /** Labels for enum values (mirrors src/model/labels.ts, which the exports keep in English). */
  labels: {
    /** Where VMs come out that nobody moved (guestReach.ts). */
    place: {
      role: (network: string) => `in the network ${network}`,
      vlan: (vlan: number) => `in VLAN ${vlan}`,
      plain: 'in an untagged network without a number',
      router: 'straight on the internet line, before any firewall',
      none: 'without a network',
      then: (where: string, guests: string) =>
        `${where.charAt(0).toUpperCase()}${where.slice(1)} then: ${guests}`,
      notThere: (hosts: string, guests: string) =>
        `Their network is not on ${hosts} as before, so they cannot be moved there: ${guests}`,
    },
    trafficRole: {
      management: 'Management',
      corosync0: 'Corosync link0',
      corosync1: 'Corosync link1',
      vm: 'VM traffic',
      storage: 'Storage',
      storage2: 'Storage, second path',
      cephPublic: 'Ceph public',
      cephCluster: 'Ceph cluster',
      migration: 'Migration',
      backup: 'Backup',
    } satisfies Record<TrafficRole, string>,
    /** With one server there is nobody to replicate to. */
    zfsAlone: 'Local ZFS',
    primaryStorage: {
      'zfs-replication': 'Local ZFS + Replication',
      local: 'Local disks',
      ceph: 'Ceph (hyper-converged)',
      'shared-block': 'Shared block storage (SAN)',
      'shared-file': 'Shared file storage (NAS)',
    } satisfies Record<PrimaryStorage, string>,
    meshMode: {
      'frr-openfabric': 'FRR OpenFabric',
      'frr-ospf': 'FRR OSPF',
      'routed-simple': 'Routed (simple)',
      'broadcast-bond': 'Broadcast bond',
    } satisfies Record<MeshMode, string>,
    backupSolution: {
      none: 'None',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam Backup & Replication',
      'pbs+veeam': 'PBS + Veeam',
      other: 'Another backup solution',
      'pbs+other': 'PBS + another solution',
      storage: 'Backups of Proxmox VE',
    } satisfies Record<BackupSolution | 'storage', string>,
    pbsPlacement: {
      dedicated: 'Dedicated physical server',
      vm: 'VM inside this cluster',
      remote: 'Remote / offsite',
    } satisfies Record<ProjectConfig['backup']['pbsPlacement'], string>,
    ssdClass: { consumer: 'consumer', enterprise: 'enterprise with PLP' },
    cephMedia: { nvme: 'NVMe', ssd: 'SATA/SAS SSD', hdd: 'HDD' },
    severity: { critical: 'Critical', warning: 'Warning', info: 'Recommendation' },
  },
};

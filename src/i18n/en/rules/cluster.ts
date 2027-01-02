// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Texts of the rules in src/engine/rules/cluster.rules.ts, keyed by rule id.
 * `label` is the neutral name shown under "passed checks"; the rest is the finding.
 * Backticks mark inline code (rendered by InlineCode) and must be kept in translations.
 */
export const cluster = {
  'cluster.pve-eol': {
    label: 'The plan uses a supported version',
    title: 'Proxmox VE 8 is out of support',
    detail:
      'It gets no more updates since August 2026, security fixes included. Plan new servers with Proxmox VE 9.',
  },
  'quorum.site-loss': {
    detailQdeviceWay: (letter: string) =>
      `When room ${letter} fails, the servers that are left no longer reach the QDevice: their management network hangs on the switch there. So its votes are missing too, and there is no majority. Connect the management network to a switch in each room.`,
    detailQdeviceSwitch: (letter: string) =>
      `The QDevice hangs on one switch only, and that one stands in room ${letter}: losing the room takes the servers there and the QDevice’s votes, and the other room is left without a majority. Connect the QDevice to a switch in each room.`,
    detailSwitches: (letter: string, count: number) =>
      `${count > 1 ? 'Both switches stand' : 'The only switch stands'} in room ${letter}. Without it the servers in the other room lose the network and each other, whatever the votes say. Put a switch into each room.`,
    label: 'The cluster survives losing a room',
    titleBoth: 'Losing either room stops the cluster',
    detailBothNoQdevice:
      'With the servers split evenly, neither room holds a majority alone: losing a room, or only the link between the rooms, stops the whole cluster. Add a QDevice in a third room, reachable from both rooms on its own path.',
    detailBoth:
      'Neither room keeps a majority of the votes on its own, even with the QDevice. Move servers so that the rooms are even and the QDevice in a third room decides.',
    detailOneOdd: (letter: string) =>
      `Room ${letter} holds the majority of the votes: the other room survives only the loss of the smaller one. Add a QDevice in a third room, reachable from both rooms on its own path: with an odd number of servers it holds one vote less than there are servers and lets either room keep the majority.`,
    detailQdeviceHere: (letter: string) =>
      `The QDevice stands in room ${letter}: losing that room takes the servers there and the QDevice’s votes, and the other room is left without a majority. Put the QDevice in room C, reachable from both rooms on its own path.`,
    titleOne: (letter: string) => `Losing room ${letter} stops the cluster`,
    detailOne: (letter: string) =>
      `Room ${letter} holds the majority of the votes: the other room survives only the loss of the smaller one. To survive either room, split the servers evenly and add a QDevice in a third room.`,
  },
  'quorum.ha-single-node': {
    label: 'HA has a cluster to run on',
    title: 'HA requires a cluster',
    detail:
      'High Availability restarts guests on other servers. A standalone host has no other server and no quorum, so ha-manager cannot do anything. Plan at least 3 servers (or 2 + QDevice), or disable HA.',
  },
  'quorum.two-node-no-qdevice': {
    label: '2-server cluster has a tie-breaker',
    title: '2-server cluster without QDevice',
    detailHa:
      'Two votes need both servers for quorum: if either server fails, the survivor loses quorum, /etc/pve becomes read-only and HA cannot fail anything over. Add a QDevice (corosync-qnetd on an external host).',
    detailNoHa:
      'If either server fails, the other loses quorum: /etc/pve becomes read-only and guests cannot be started until you run `pvecm expected 1` by hand. A QDevice avoids this.',
  },
  'quorum.even-no-qdevice': {
    label: 'Even server count has a tie-breaker',
    title: (nodes: number) => `Even server count (${nodes}) without QDevice`,
    detail: (half: number) =>
      `A 50/50 split (e.g. a failed inter-switch link with ${half} servers on each side) leaves both halves without quorum, stopping HA cluster-wide. A QDevice or an odd number of servers provides a tie-breaker.`,
  },
  'quorum.qdevice-odd': {
    label: 'QDevice used only where it helps',
    title: 'QDevice on an odd-sized cluster',
    detail:
      'Proxmox does not recommend a QDevice for odd server counts: the cluster already has a clear majority, and the QDevice then holds (N−1) votes, making it a single point of failure for quorum. Remove it, or add/remove a server.',
  },
  'quorum.qdevice-room': {
    label: 'The QDevice has a room of its own',
    title: 'QDevice in the servers’ room',
    detail:
      'The QDevice stands in the same room as the servers: a power cut or a network fault there takes the tie-breaker with it. A room of its own (room C), on separate power, keeps its vote independent.',
  },
  'quorum.qdevice-placement': {
    label: 'QDevice placement',
    title: 'Place the QDevice outside the cluster',
    detail:
      'Run corosync-qnetd on a host that does not depend on the cluster (not a VM inside it), ideally on separate power and network paths. It needs only TCP port 5403 to all servers, no low latency.',
  },
  'quorum.qdevice-single-uplink': {
    label: 'QDevice on both switches',
    title: 'The QDevice hangs on one switch',
    detail:
      'If that switch fails, the cluster loses the tie-break vote exactly when it may need it. Give the QDevice host a second NIC on the other switch (Servers → Votes → “QDevice connected to”).',
  },
  'quorum.large-cluster': {
    label: 'Cluster size within comfortable Corosync limits',
    title: (nodes: number) => `Large cluster (${nodes} servers)`,
    detail:
      'Corosync traffic and membership changes grow with every server. Beyond ~16 servers use dedicated, redundant Corosync links on their own switches and consider splitting into several clusters.',
  },
  'cluster.ha-off': {
    label: 'VMs start on another server by themselves',
    title: 'High availability is off',
    detail:
      'When a server fails, its VMs stand still until somebody starts them on another one by hand. The storage of this design would let them start there by themselves within minutes, except those with a disk in one server only: switch it on for the important ones, or accept this if somebody is always reachable.',
  },
  'windows.edition': {
    label: 'The edition of Windows Server fits the number of VMs',
    title: 'Windows Server Datacenter would be cheaper',
    detail: (perServer: number, standard: number, datacenter: number) =>
      `Standard covers two VMs per set of core licences. For up to ${perServer} on one server that makes ${standard} licences; Datacenter covers any number with ${datacenter}. By Microsoft’s list prices Datacenter is the cheaper one here. Ask your supplier for both before you order.`,
  },
  'windows.kms-count': {
    label: 'Enough Windows servers for KMS',
    title: (vms: number) =>
      `KMS does not activate with ${vms} Windows ${vms === 1 ? 'server' : 'servers'}`,
    detail: (min: number) =>
      `A KMS host activates servers only once ${min} of them have asked. Use activation through Active Directory, which has no such minimum, or a MAK. Accept this if an existing KMS host already serves enough.`,
  },
  'windows.after-failure': {
    label: 'Windows licences also fit after a server failure',
    title: 'Too few Windows licences when a server fails',
    detail: (perServer: number, vms: number, needed: number) =>
      `Each server is licensed for ${perServer} Windows VMs, but after a failure the others must run all ${vms}: at least ${needed} per server. Windows licences may not follow a VM for a short time.`,
  },
  'compute.ram-fit': {
    label: 'Planned guest RAM fits the servers',
    titleNoFit: (planned: string, available: string) =>
      `${planned} of guest RAM does not fit (${available} available)`,
    titleTight: (use: string) => `Guest RAM is ${use} full`,
    detail: (reserved: string) =>
      `Each server keeps about ${reserved} for Proxmox VE, the ZFS cache and Ceph; the rest is for guests. Plan more RAM or fewer guests. Ballooning and KSM only reclaim memory that guests do not actually use.`,
  },
  'compute.room-headroom': {
    label: 'The guests fit into one room',
    title: (letter: string) => `Without room ${letter} the guests do not fit`,
    detail: (share: string) =>
      `The servers in the other room would need ${share} of their RAM for all guests, so HA cannot start every one of them there. Plan more RAM, fewer guests, or say which of them may stay down.`,
  },
  'compute.ha-headroom': {
    label: 'Guests fit with one server down',
    titleNoFit: (use: string) => `With one server down, guests need ${use} of the remaining RAM`,
    detailNoFit:
      'HA restarts the failed server’s guests on the others. Without enough free RAM some of them cannot start. Add RAM or a server, or plan fewer guests.',
    titleTight: (use: string) => `Little RAM left with one server down (${use})`,
    detailTight:
      'After a failure the guests still fit, but with almost no room for peaks or growth. Plan about 10 % headroom.',
  },
  'compute.load-list': {
    label: 'The design counts with every VM of the list',
    ram: (list: string, own: string) =>
      `The VMs in the list need ${list} of RAM, the design counts with ${own}`,
    cpu: (list: number, own: number) =>
      `The VMs in the list have ${list} vCPUs, the design counts with ${own}`,
    detail: (n: number) =>
      `${n === 1 ? 'One VM is' : `${n} VMs are`} entered, and together they need more than the number that was given for all of them. Whether the servers are large enough is said with the smaller one.`,
  },
  'compute.guest-fit': {
    label: 'Every guest fits on a server',
    title: (n: number) =>
      n === 1 ? 'One guest is larger than any server' : `${n} guests are larger than any server`,
    titleHa: (n: number) =>
      n === 1
        ? 'One HA guest fits on a single server only'
        : `${n} HA guests fit on a single server only`,
    detail: (largest: string) =>
      `A guest runs on one server, never on several at once. The largest server has ${largest} of RAM for guests. Make the guest smaller or plan more RAM per server.`,
    detailHa:
      'If that server fails, HA cannot start the guest anywhere else. Make the guest smaller or plan a second server of this size.',
    memory: (gb: string) => `${gb} RAM`,
    cores: (cores: number, threads: number) => `${cores} cores, a server has ${threads} threads`,
  },
  'compute.vcpu-ratio': {
    label: 'vCPUs per physical core are moderate',
    title: (ratio: string) => `${ratio} vCPUs per physical core`,
    detail: (afterFailure: boolean) =>
      `${afterFailure ? 'With one server down, each' : 'Each'} physical core carries this many vCPUs. Up to about 4 : 1 is common for mixed workloads; CPU-heavy guests need less. Check the guests’ real CPU use.`,
  },
};

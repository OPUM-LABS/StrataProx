// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

const s = (n: number) => (n === 1 ? '' : 's');

/** What the cluster import took over, could not match, or cannot know (PLAN.md v1.29). */
export const clusterImport = {
  kinds: {
    ceph: 'Ceph',
    'shared-block': 'SAN',
    'shared-file': 'NAS',
    'local-zfs': 'local ZFS',
    'local-lvm': 'local LVM',
    'local-dir': 'local directory',
  },
  media: { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' },
  layouts: { mirror: 'mirrored', raidz1: 'RAID-Z1', raidz2: 'RAID-Z2' },
  roles: {
    management: 'Management',
    corosync0: 'Corosync link 0',
    corosync1: 'Corosync link 1',
    vm: 'Guests',
    storage: 'Storage',
    storage2: 'Storage, second path',
    cephPublic: 'Ceph public',
    cephCluster: 'Ceph cluster',
    migration: 'Migration',
    backup: 'Backup',
  },

  // Cluster and servers
  cluster: (name: string, n: number, hosts: string) =>
    `Cluster “${name}” with ${n} servers: ${hosts}`,
  standalone: (host: string) => `One server without a cluster: ${host}`,
  clusterName: (real: string, plan: string) =>
    `The cluster name “${real}” does not fit the rules for new clusters; the plan says “${plan}”.`,
  unread: (hosts: string) =>
    `Not in the file: ${hosts}. Name and address are known from the cluster, the hardware is taken to be the same. Run the script with --cluster, or load their files too.`,
  hostName: (real: string, plan: string) =>
    `The host name “${real}” cannot be used in the plan; the server is called “${plan}” there.`,
  qdevice: (ip: string) => `QDevice at ${ip}`,
  qdeviceName: (host: string) =>
    `There is a QDevice, but it is set by name (${host}). Enter its IP address.`,
  noQdevice: 'No QDevice',
  ha: (n: number) => `High availability for ${n} guest${s(n)}`,
  noHa: 'No guest uses high availability',
  compute: (text: string) => `Per server: ${text}`,
  hardware: (cores: number, ram: number) => `${cores} cores, ${ram} GB RAM`,
  version: (v: string) => `Proxmox VE ${v}`,
  versions: (v: string) =>
    `The servers run different versions (${v}). Bring them all to the same one.`,
  rooms: 'Which rooms the servers, switches and storage stand in. The plan assumes one room.',
  other: (what: string) => `Not read: ${what}.`,
  left: {
    admins: 'admin accounts',
    ssh: 'SSH settings',
    certificate: 'certificates',
    notifications: 'notifications',
    ups: 'UPS',
  },
  admins: (names: string, realm: string) => `Admin accounts in the realm ${realm}: ${names}`,
  noAdmins: 'Only root manages the cluster',
  fewerRights: (names: string) => `Accounts with fewer rights: ${names}`,
  otherAdmins: (names: string) =>
    `More accounts with every right, which the design has no place for: ${names}`,
  certificate: {
    'self-signed': 'Certificate of the web interface: Proxmox VE’s own',
    acme: 'Certificate of the web interface: from ACME (such as Let’s Encrypt)',
    custom: 'Certificate of the web interface: an uploaded one',
  },
  syslog: (ip: string) => `Logs are also sent to ${ip}`,
  syslogOther: (list: string) =>
    `Logs go to ${list}. The design holds one server, by its IP address.`,
  adminSources: (list: string) => `The servers may be managed from: ${list}`,
  manager: 'A token of the Proxmox Datacenter Manager: enter its address in the design',
  metrics: (kind: string, server: string) => `Figures are sent to ${kind} on ${server}`,
  osdEncryption: 'The Ceph disks are encrypted',
  passthrough: (n: number) =>
    `${n === 1 ? '1 guest has a card' : `${n} guests have a card`} of a server to itself`,
  size: (id: string, tb: number) => `${id} holds ${tb} TB`,
  notifications: (ways: string) => `Notifications: ${ways}`,
  notificationsNone: 'Notifications: only the built-in mail to root',
  byMail: (to: string, server: string) => `mail to ${to} over ${server}`,
  mailUser: (user: string) =>
    `Notifications go to the mail address of the user ${user}, which is not read. Enter it, so the design knows it.`,
  mailMore: (addresses: string) => `Notifications also go to ${addresses}`,
  noFailures: 'No notification rule tells about failed backups.',
  sendmail: (to: string) =>
    `The servers also send mail themselves, without a mail server, to ${to}. The design has no place for that, and such mail often ends up as spam.`,
  otherTargets: {
    second: (names: string) =>
      `More notification targets of a kind than the design has a place for: ${names}`,
    unused: (names: string) => `Notification targets that no rule sends anything to: ${names}`,
  },

  // Network
  ports: (text: string) => `Ports per server: ${text}`,
  network: (role: string, subnet: string, iface: string, vlan: number | null) =>
    `${role}: ${subnet} on ${iface}${vlan === null ? '' : `, VLAN ${vlan}`}`,
  notOnServer: (role: string, subnet: string, host: string) =>
    `${role}: ${subnet} is configured, but no port of ${host} has an address in it, as with a full mesh. Check how it is connected.`,
  noManagement: 'The management network: the server has no default route.',
  corosyncUnknown:
    'The network of Corosync was not found in the file. The plan puts it on the management network.',
  oneCorosync: 'Corosync has only one link, and so does the plan. A second link is worth adding.',
  moreCorosync: (n: number) => `Corosync has ${n} links; the plan shows the first two.`,
  noCephNetwork:
    'The networks of Ceph. This file comes from an older script; run the current one, or enter them.',
  time: (list: string) => `Time servers: ${list}`,
  dnsOwn: (dns: string, planned: string) =>
    `DNS server: the servers ask ${dns}, which the design cannot hold. ${planned} is only a suggestion: enter the one they get their names from`,
  timeDebian: 'The servers get the time from those of Debian, on the internet',
  timeDiffers: (list: string) =>
    `Not every server asks the same time servers. The plan has all of them: ${list}`,
  storageRouted: (ips: string) =>
    `The storage (${ips}) is in none of the servers’ networks, so it is reached through a router. The plan expects a storage network.`,
  migrationMoved:
    'Migrations run over the management network. The plan shows them on the storage network, which is usually faster.',
  migrationManagement:
    'Migrations have no network of their own; they run over the management network.',
  guestNetwork: (bridge: string, vlan: number | null) =>
    `Guests on ${bridge}${vlan === null ? ', untagged' : `, VLAN ${vlan}`}`,
  guestNetworkOld:
    'The network of the guests. This file comes from an older script; run the current one, or enter it.',
  guestSubnet: (plan: string) =>
    `The guests’ subnet: the servers do not know it. The plan shows ${plan} until you enter yours.`,
  guestVlans: (list: string, bridge: string) =>
    `Further networks for guests: VLAN ${list} on ${bridge}`,
  guestNetworks: (others: string, main: string) =>
    `Some guests are in networks the plan has no place for (${others}). It shows ${main} as the network of the guests; the others are marked in the list.`,
  bridge: (bridge: string) => `The guests’ bridge is called ${bridge}`,
  bridgeName: (bridge: string) =>
    `The guests’ bridge is ${bridge}, a name the plan cannot take; there it is called vmbr0. Change that name in commands you copy.`,
  untagged: (bridge: string) => `${bridge} untagged`,
  serverNets: (list: string) => `Further networks of the servers: ${list}`,
  moreBridges: (list: string) => `Further bridges for guests: ${list}`,
  otherBridges: (list: string) =>
    `Bridges on a VLAN interface, or with a name the plan cannot take: ${list}. They are not in it, and a port on them can look free there.`,
  bridgeAddresses: (list: string) =>
    `Addresses on further bridges that do not count up from server to server, so the plan does not hold them: ${list}`,
  sdn: (zone: string, type: string, vnets: string) =>
    `SDN zone “${zone}” (${type}) with the networks ${vnets}`,
  sdnLeft: (vnets: string) => `Not in the plan, which holds one SDN zone: ${vnets}`,
  sdnOther: (zones: string) =>
    `SDN is set up in a way the plan does not know, or without networks: ${zones}`,
  bonds: (list: string) => `Ports as they are used, with ${list}`,
  noBonds: 'Ports as they are used, without bonds',
  bondMode: (list: string) =>
    `The plan knows LACP and active-backup only; it shows active-backup for ${list}.`,
  noLayout: (bridge: string) =>
    `No port was found below the bridge ${bridge}, so the plan spreads the ports itself.`,
  openVSwitch:
    'The servers use Open vSwitch. The plan works with Linux bridges and spreads the ports itself.',
  twoStorageLinks: (a: string, b: string) =>
    `The shared storage (${a}) and Ceph (${b}) use different ports; the plan shows them on the same ones.`,
  /** `net`: the network of Ceph, or that of the NAS or SAN. */
  mtu: (net: string, mtu: number) => `${net} with MTU ${mtu}`,
  switches: (n: number) => `${n} switch${n === 1 ? '' : 'es'} seen over LLDP`,
  switchNames: (names: string) => `Switches: ${names}`,
  switchesMore: (names: string) =>
    `More switches were seen than the design shows: ${names}. Add them under Switches if servers are plugged into them.`,
  pluggedOther: (list: string) =>
    `Plugged in another way than the plan shows, so its switch failures can be wrong for them: ${list}`,
  bmc: (list: string, vlan: number | null, management: boolean) =>
    `Remote maintenance over the switches of the cluster${management ? ', in the network of the management' : vlan === null ? '' : `, VLAN ${vlan}`}: ${list}`,
  bmcWhere: (list: string) =>
    `Remote maintenance has a network of its own: ${list}. Say in the design whether it has its own switch or a VLAN on the cluster’s.`,
  bmcOther: (list: string) => `Controllers in another network than the others: ${list}`,
  bmcTool: (hosts: string) =>
    `Remote maintenance: ${hosts} ${hosts.includes(',') ? 'have' : 'has'} a controller, but not the program that asks it. Install it there (apt install ipmitool) and import again, or enter the network.`,
  upsLasts: (minutes: number, load: number | null) =>
    `The battery of the UPS lasts ${minutes} minutes${load === null ? ' at its present load' : ` at ${load} % load`}. With all servers under full load it is less.`,
  switchesUnknown:
    'How many switches there are, and whether bonds span both. Servers with lldpd installed can tell.',
  oob: 'Out-of-band management (iDRAC, iLO, IPMI), if there is any.',
  hostIds: (list: string) => `Addresses that do not count up from server to server: ${list}`,

  // Storage
  main: (kind: string, id: string) => `Main storage: ${kind}, called “${id}”`,
  otherPools: (list: string) =>
    `ZFS pools that are no storage in Proxmox VE: ${list}. They are not in the plan, and the backup jobs do not include what is on them.`,
  localSize: 'How much space the local storage has.',
  onlyOn: (id: string, hosts: string) => `“${id}” exists only on ${hosts}`,
  noMain: (list: string) =>
    `The guests’ storage (${list}) cannot be a main storage in the plan. It shows ZFS on the boot disks instead, which is not there.`,
  noStorage:
    'No storage for guests was found in the file. The plan shows ZFS on the boot disks instead.',
  san: (protocol: string) => `SAN over ${protocol}`,
  sanProtocol: 'The protocol of the SAN could not be told. The plan says iSCSI; check it.',
  sharedCapacity: 'The usable capacity of the SAN or NAS.',
  boot: (text: string) => `Boot disk: ${text}`,
  systemStorage: (id: string, n: number) =>
    `${n} guest${s(n)} on “${id}”, the installer’s own storage. The plan does not list it.`,
  secondCeph: (id: string) => `“${id}” is another Ceph pool; the plan holds one.`,
  otherStorage: (id: string, type: string) => `“${id}” (${type}) has no counterpart in the plan.`,
  extra: (list: string) => `More storages: ${list}`,
  addressByName: (id: string, host: string) =>
    `“${id}” is reached by name (${host}). Enter the IP address.`,
  noOsds: 'The Ceph disks (OSDs) were not found in the file. Enter them.',
  /** `per`: `3`, or `4/3/3` where the servers differ. */
  osds: (all: number, per: string, size: string, media: string) =>
    `${all} Ceph disks (OSDs), ${per} per server with ${size} TB ${media}`,
  mixedOsds: 'Ceph disks of different size or type in one server. The plan shows the usual one.',
  withoutOsds: (hosts: string) =>
    `No Ceph disks: ${hosts}. The plan gives every server some, so its capacity is too high.`,
  replicas: (pool: string, n: number) => `Pool “${pool}” keeps ${n} copies`,
  replicasOther: (pool: string, n: number) =>
    `The number of copies of pool “${pool}”: not told, or not 2 or 3. The plan says ${n}.`,
  stored: (tb: string) =>
    `${tb} TB of data in the pool today. Raise it in the plan if the data will grow.`,
  replicated: (n: number) =>
    n === 1
      ? 'Replication: 1 job copies a guest to another server'
      : `Replication: ${n} jobs copy guests to other servers`,
  notReplicated: 'No replication jobs: the guests’ disks are only on the server they run on',
  monitors: (hosts: string) => `Ceph monitors on: ${hosts}`,
  zfsSystem: 'ZFS on the boot disks',
  zfsPool: (name: string, n: number, size: string, layout: string) =>
    `ZFS pool “${name}” with ${n} disks of ${size} TB, ${layout}`,
  zfsUnclear: (name: string) =>
    `The disks of the ZFS pool “${name}” could not be matched. Enter their number, size and layout.`,

  // Backup
  repository: {
    enterprise: 'Enterprise package repository',
    'no-subscription': 'No-subscription package repository',
  },
  namespace: (name: string) => `The backups go to the namespace ${name}`,
  pbs: (server: string, encrypted: boolean) =>
    `Proxmox Backup Server at ${server}, ${encrypted ? 'encrypted' : 'without encryption'}`,
  pbsByName: (server: string) => `The backup server is set by name (${server}). Enter its IP.`,
  morePbs: (ids: string) => `Several backup storages (${ids}); the plan holds one backup server.`,
  pbsGuest: (guest: string) => `The backup server runs in this cluster, as the guest ${guest}.`,
  pbsMaybeGuest: (guest: string) =>
    `Going by its name, the guest ${guest} is the backup server, so the plan has it as a VM in this cluster. Change it if it runs elsewhere.`,
  pbsPlacement: 'Where the backup server runs: on its own hardware, as a VM or at another site.',
  vzdumpOnly: (ids: string) =>
    `Backups go to ${ids} without a backup server. The plan says “no backup” for that. If another product collects them there, add it as a target in the Backup step.`,
  noPbs:
    'No backup was found. If Veeam or another product does it, add it as a target in the Backup step.',
  jobsOld:
    'The backup job. This file comes from an older script; run the current one, or enter it.',
  noJob: 'No backup job is set up in Proxmox VE.',
  job: (when: string, what: string, storage: string) =>
    `Backup job at ${when}: ${what}${storage ? `, to “${storage}”` : ''}`,
  jobGuests: (n: number) => `${n} guest${s(n)}`,
  jobsLeft: (n: number) =>
    `${n} backup job${s(n)} with a schedule or name the plan cannot hold. Look at ${n === 1 ? 'it' : 'them'} in Proxmox VE.`,
  retention: (list: string) => `Backups kept: ${list}`,
  keep: {
    last: 'latest',
    daily: 'daily',
    weekly: 'weekly',
    monthly: 'monthly',
    yearly: 'yearly',
  },
  retentionUnknown: 'How many backups are kept. The backup server decides that, not the cluster.',

  sshKeys: 'SSH accepts keys only',
  sshPasswords: 'SSH accepts passwords',
  ups: (names: string) => `All servers shut down with the UPS: ${names}`,
  upsPartly: (names: string) =>
    `There is a UPS: ${names}. Not every server shuts down with it, so it is not in the plan yet. The design check says what is missing.`,
  upsServer: (first: string, real: string) =>
    `The UPS is plugged into ${real}. The plan always names the first server (${first}) for it, so read the steps on the UPS with that in mind.`,
  upsRuntime:
    'How long the battery of the UPS lasts, and which power supplies are plugged into it.',

  // Guests
  guests: (vms: number, cts: number) => `${vms} VM${s(vms)} and ${cts} container${s(cts)}`,
  load: (vcpu: number, ram: number) => `Running guests together: ${vcpu} vCPUs and ${ram} GB RAM`,
  guestsUnread: 'The guests: the file does not list them.',
  guestsOld:
    'Storage, network and start settings of the guests. This file comes from an older script; run the current one to get them.',
  guestChecksOld:
    'Snapshots, guest agent and CPU type of the guests. This file comes from an older script; run the current one to check them.',
  guestSystems: 'What each guest is for, and the addresses of VMs that get theirs by DHCP.',
  devicesLeft: (names: string) => `Only the first of several devices was taken over of: ${names}`,
  foldersLeft: (names: string) => `Not every mounted folder could be taken over of: ${names}`,
};

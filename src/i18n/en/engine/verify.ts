// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts produced by src/engine/verifyServers.ts. */
export const verify = {
  oldRead:
    'This read has no interface details (collector from before v1.5). Download the script again and read the servers once more.',
  version: (v: string) => `Proxmox VE ${v}`,
  versionWrong: (v: string, planned: string) => `Proxmox VE ${v}, planned ${planned}`,
  coresUnknown: 'CPU not read',
  cores: (n: number, planned: number) =>
    n === planned ? `${n} CPU cores` : `${n} CPU cores, more than the ${planned} planned`,
  coresFewer: (n: number, planned: number) => `${n} CPU cores, planned ${planned}`,
  ramUnknown: 'RAM not read',
  ram: (gb: number, planned: number) =>
    gb === planned ? `${gb} GB RAM` : `${gb} GB RAM, more than the ${planned} GB planned`,
  ramLess: (gb: number, planned: number) => `${gb} GB RAM, planned ${planned} GB`,
  boot: (what: string) => `Boot disks: ${what}`,
  bootWrong: (what: string, planned: string) => `Boot disks: ${what}, planned ${planned}`,
  addressAs: (roles: string, ip: string, iface: string, planned: string) =>
    `${roles}: ${ip} on ${iface}, planned as ${planned}`,
  otherVlan: (roles: string, iface: string, vlan: string, planned: string) =>
    `${roles}: ${iface} is in VLAN ${vlan}, planned ${planned}`,
  otherPorts: (roles: string, iface: string, ports: string, planned: string) =>
    `${roles}: ${iface} runs over ${ports}, planned over ${planned}`,
  bridge: (name: string) => `Bridge ${name} for the guests`,
  sshKeys: 'SSH lets in keys only',
  sshPasswords: 'SSH still lets in passwords, the design allows keys only',
  haMissing: (names: string) =>
    `High availability is on in the project and off on the servers for: ${names}`,
  lldp: 'The switches say who they are (LLDP)',
  lldpMissing: 'lldpd is not installed, so the cabling cannot be checked',
  lldpSilent: 'No switch says who it is. Is LLDP on there?',
  cabled: (n: number) => `${n === 1 ? '1 cable goes' : `${n} cables go`} to the planned switch`,
  plugged: (port: string, there: string, planned: string) =>
    `${port} is plugged into ${there}, planned is ${planned}`,
  oneSwitch: (link: string, name: string) =>
    `All ports of ${link} go to ${name}. If that switch fails, the whole link is gone`,
  ringsTogether: (name: string) =>
    `Both Corosync links go to ${name}. If that switch fails, the server loses the cluster`,
  jobs: {
    theJob: 'the backup job',
    same: 'The backup jobs are as planned',
    missing: (name: string) => `Backup job not there: ${name}`,
    apart: (name: string, what: string) => `Backup job ${name}: ${what}`,
    time: (real: string, planned: string) => `runs at ${real}, planned at ${planned}`,
    whom: 'saves other guests than planned',
    storage: (real: string, planned: string) => `goes to ${real || '–'}, planned to ${planned}`,
    keep: (real: string, planned: string) => `keeps ${real}, planned ${planned}`,
  },
  sizeApart: (id: string, real: string, design: string) =>
    `The servers say ${id} holds ${real}, the design works out ${design} from its disks. Find out which is right before you plan with it: “ceph df” on a server, and the disks under Design → Storage`,
  vnets: 'Every VNet is there',
  vnetsMore: (ids: string) =>
    `On the servers and not in the design: the VNet ${ids}. Take it out there (Datacenter → SDN → VNets, then “Apply”), or add it to the design`,
  vnetsMissing: (ids: string) =>
    `VNet not there: ${ids}. Create it, then press “Apply” (Datacenter → SDN), or its VMs have no network`,
  bridgeMissing: (name: string) => `There is no bridge ${name} for the guests`,
  serverNets: (names: string) => `Not in the design: the Linux VLANs ${names}`,
  moreBridges: (names: string) => `Not in the design: the bridges ${names}`,
  bridgeCalled: (there: string, planned: string) =>
    `The bridge for the guests is called ${there}, not ${planned}`,
  faster: (speed: string, planned: string) => `${speed}, faster than the ${planned} planned`,
  osdsUnknown: 'Ceph disks not read',
  osds: (n: number, planned: number) =>
    n === planned
      ? `${n} Ceph disks in use`
      : `${n} Ceph disks in use, more than the ${planned} planned`,
  osdsFewer: (n: number, planned: number) => `${n} Ceph disks in use, planned ${planned}`,
  onlineUnknown: 'Which servers are online was not read',
  notReadYet: (hosts: string) => `New since the last read, and not read yet: ${hosts}`,
  offline: (hosts: string) => `Not online: ${hosts}`,
  address: (roles: string, ip: string, iface: string) => `${roles}: ${ip} on ${iface}`,
  addressMissing: (roles: string, ip: string) => `${roles}: no interface has ${ip}`,
  addressWrong: (roles: string, iface: string, planned: string, found: string) =>
    `${roles}: ${iface} has ${found}, planned ${planned}`,
  none: 'none',
  ifaceDown: (iface: string) => `${iface} has its address but is down`,
  portCount: (has: string) => `Network ports: ${has}`,
  portCountOther: (has: string, wants: string) => `Network ports: ${has}, the design has ${wants}`,
  disksOther: (storage: string, has: string, wants: string) =>
    `Disks of ${storage}: ${has}, the design has ${wants}`,
  portsUnnamed:
    'The design has no port names, so ports and bonds are not checked. The names come with the next read of the servers: press “Read the servers again”, then take them over where it asks.',
  bondMissing: (bond: string) => `${bond} does not exist or is no bond`,
  portMissing: (port: string) => `${port} does not exist`,
  notInBond: (port: string, bond: string) => `${port} is not in ${bond}`,
  portDown: (port: string) => `${port} has no link`,
  noCable: (port: string) => `${port} has no cable, on purpose`,
  portSpeed: (port: string, actual: string, planned: string) =>
    `${port} runs at ${actual}, planned ${planned}`,
  bondUp: (bond: string, ports: string, speed: string | null) =>
    `${bond}: ${ports} up${speed ? ` at ${speed}` : ' (speed not reported)'}`,
  portUp: (ports: string, speed: string | null) =>
    `${ports} up${speed ? ` at ${speed}` : ' (speed not reported)'}`,
  mtu: (iface: string, mtu: number) => `${iface}: MTU ${mtu}`,
  mtuWrong: (iface: string, mtu: number, planned: number) =>
    `${iface}: MTU ${mtu}, planned ${planned}`,
  noPings:
    'No ping test in this read. Read the servers again from this page, so they ping each other.',
  pingFailed: (target: string, mtu: number) =>
    mtu > 1500
      ? `No answer from ${target} with ${mtu}-byte packets (check the MTU on the switch and on ${target})`
      : `No answer from ${target}`,
  pingsOk: (n: number) => (n === 1 ? '1 address answers' : `${n} addresses answer`),
  dnsUnknown: 'DNS server not read',
  dns: (ip: string) => `DNS server ${ip}`,
  dnsSelf: (ip: string) =>
    `DNS server: the server asks a service of its own (${ip}); which one that asks was not read`,
  dnsDiffers: (planned: string, found: string) =>
    `DNS server: planned ${planned}, the server uses ${found}`,
  dnsWrong: (planned: string, found: string) =>
    `DNS server: planned ${planned}, the server uses ${found}. The setup script changes it`,
  timeServers: (list: string) => `Time servers ${list}`,
  timeServersWrong: (list: string) =>
    `The server does not ask these time servers: ${list}. The setup script enters them`,
  timeUnknown: 'Time sync not read (chrony missing?)',
  timeOk: 'Time is in sync (chrony)',
  timeOff: 'Time is not in sync (chronyc tracking)',
  repository: (repo: string) => `Repository pve-${repo}`,
  repositoryWrong: (planned: string, found: string | null) =>
    `Repository: planned pve-${planned}, the server ${found ? `pve-${found}` : 'none'}`,
  storageUnknown: 'Storage status not read',
  poolMissing: (name: string) => `ZFS pool ${name} is missing`,
  poolHealthUnknown: (name: string) => `State of the ZFS pool ${name} not read`,
  pool: (name: string, health: string) => `ZFS pool ${name}: ${health}`,
  storageUnlisted: (id: string) =>
    `Storage ${id} is there, but the server does not say whether it is active`,
  storageMissing: (id: string) => `Storage ${id} is not set up`,
  storageActive: (id: string) => `Storage ${id} is available`,
  storageInactive: (id: string) => `Storage ${id} is not available`,
  pbsMissing: 'No Proxmox Backup Server storage is set up',
  pbsActive: (id: string) => `Backup storage ${id} is reachable`,
  pbsInactive: (id: string) => `Backup storage ${id} is not reachable`,
  notAllRead: (read: number, total: number) => `${read} of ${total} servers read`,
  notJoinedYet: (hosts: string, name: string) => `Not in the cluster ${name} yet: ${hosts}`,
  hearersOk: 'The messages about failures go to those of the design',
  hearersOther:
    'The messages about failures go to somebody else than the design says. Look under Datacenter → Notifications',
  hearersNone:
    'Nobody gets messages about failures: no rule under Datacenter → Notifications sends them',
  clusterWrong: (name: string, n: number, hosts: string) =>
    `Not in cluster ${name} with ${n} servers: ${hosts}`,
  clusterOk: (name: string, n: number) => `Cluster ${name} with ${n} servers`,
  quorumUnknown: 'Quorum not read',
  quorate: 'The cluster has quorum',
  notQuorate: 'The cluster has no quorum',
  serverOff:
    'It is off, or not in the cluster yet. What it said before is not compared until it is back',
  followsOff: (what: string) => `${what}. That follows from the server that is off`,
  cephNoout: 'Ceph leaves its data where it is (noout), as it was asked to',
  allOnline: (n: number) => `All ${n} servers online`,
  corosyncUnknown: 'Corosync links not read',
  corosyncOk: 'All Corosync links connected',
  corosyncDown: (n: number) =>
    n === 1 ? '1 Corosync link is not connected' : `${n} Corosync links are not connected`,
  cephUnknown: 'Ceph health not read',
  ceph: (health: string) => `Ceph: ${health}`,
};

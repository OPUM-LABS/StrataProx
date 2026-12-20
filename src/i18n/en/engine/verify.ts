/** Texts produced by src/engine/verifyServers.ts. */
export const verify = {
  oldRead:
    'This read has no interface details (collector from before v1.5). Download the script again and read the servers once more.',
  address: (roles: string, ip: string, iface: string) => `${roles}: ${ip} on ${iface}`,
  addressMissing: (roles: string, ip: string) => `${roles}: no interface has ${ip}`,
  ifaceMissing: (roles: string, iface: string) => `${roles}: interface ${iface} does not exist`,
  addressWrong: (roles: string, iface: string, planned: string, found: string) =>
    `${roles}: ${iface} has ${found}, the plan ${planned}`,
  none: 'none',
  ifaceDown: (iface: string) => `${iface} has its address but is down`,
  portsUnnamed:
    'The plan has no port names, so ports and bonds are not checked. Read the servers (“Read from servers…” in the wizard) to take the names over.',
  bondMissing: (bond: string) => `${bond} does not exist or is no bond`,
  portMissing: (port: string) => `${port} does not exist`,
  notInBond: (port: string, bond: string) => `${port} is not in ${bond}`,
  portDown: (port: string) => `${port} has no link`,
  portSpeed: (port: string, actual: string, planned: string) =>
    `${port} runs at ${actual}, the plan ${planned}`,
  bondUp: (bond: string, ports: string, speed: string | null) =>
    `${bond}: ${ports} up${speed ? ` at ${speed}` : ' (speed not reported)'}`,
  portUp: (ports: string, speed: string | null) =>
    `${ports} up${speed ? ` at ${speed}` : ' (speed not reported)'}`,
  mtu: (iface: string, mtu: number) => `${iface}: MTU ${mtu}`,
  mtuWrong: (iface: string, mtu: number, planned: number) =>
    `${iface}: MTU ${mtu}, the plan ${planned}`,
  noPings:
    'No ping test in this read. Run the command above (with --peers) so the servers ping each other.',
  pingFailed: (target: string, mtu: number) =>
    mtu > 1500
      ? `No answer from ${target} with ${mtu}-byte packets (check the MTU on the switch and on ${target})`
      : `No answer from ${target}`,
  pingsOk: (n: number) => (n === 1 ? '1 address answers' : `${n} addresses answer`),
  timeUnknown: 'Time sync not read (chrony missing?)',
  timeOk: 'Time is in sync (chrony)',
  timeOff: 'Time is not in sync (chronyc tracking)',
  repository: (repo: string) => `Repository pve-${repo}`,
  repositoryWrong: (planned: string, found: string | null) =>
    `Repository: the plan pve-${planned}, the server ${found ? `pve-${found}` : 'none'}`,
  storageUnknown: 'Storage status not read',
  poolMissing: (name: string) => `ZFS pool ${name} is missing`,
  poolHealthUnknown: (name: string) => `State of the ZFS pool ${name} not read`,
  pool: (name: string, health: string) => `ZFS pool ${name}: ${health}`,
  storageMissing: (id: string) => `Storage ${id} is not set up`,
  storageActive: (id: string) => `Storage ${id} is available`,
  storageInactive: (id: string) => `Storage ${id} is not available`,
  pbsMissing: 'No Proxmox Backup Server storage is set up',
  pbsActive: (id: string) => `Backup storage ${id} is reachable`,
  pbsInactive: (id: string) => `Backup storage ${id} is not reachable`,
  notAllRead: (read: number, total: number) => `${read} of ${total} servers read`,
  clusterWrong: (name: string, n: number, hosts: string) =>
    `Not in cluster ${name} with ${n} servers: ${hosts}`,
  clusterOk: (name: string, n: number) => `Cluster ${name} with ${n} servers`,
  quorumUnknown: 'Quorum not read',
  quorate: 'The cluster has quorum',
  notQuorate: 'The cluster has no quorum',
  allOnline: (n: number) => `All ${n} servers online`,
  someOffline: (online: number, n: number) => `Only ${online} of ${n} servers online`,
  corosyncUnknown: 'Corosync links not read',
  corosyncOk: 'All Corosync links connected',
  corosyncDown: (n: number) =>
    n === 1 ? '1 Corosync link is not connected' : `${n} Corosync links are not connected`,
  cephUnknown: 'Ceph health not read',
  ceph: (health: string) => `Ceph: ${health}`,
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts produced by src/engine/topology.ts (live topology diagram). Keep box labels short. */
export const topology = {
  /** Short role names in a node's NIC rows. */
  extraTitle: (kind: string, id: string) => `${kind} ${id}`,
  extraCephTitle: (id: string, nodes: number) => `Ceph ${id} – OSDs on all ${nodes} servers`,
  extraLocal: (id: string, kind: string, holds: string, hosts: string | null) =>
    `${id}: ${kind} on ${hosts ?? 'each server'} · ${holds}`,
  poolOn: (name: string, kind: string, hosts: string) => `${name}: ${kind} on ${hosts}`,
  poolKind: { zfs: 'ZFS pool', folder: 'folder', volume: 'volume group' },
  poolLayout: {
    stripe: 'striped',
    mirror: 'mirror',
    raidz1: 'RAIDZ1',
    raidz2: 'RAIDZ2',
    raidz3: 'RAIDZ3',
    other: 'several layouts',
  },
  purpose: {
    frontend: 'VMs',
    storage: 'storage',
    cephCluster: 'Ceph cluster',
    management: 'mgmt',
    corosync: 'Corosync',
    bridge: 'VMs',
    server: 'servers',
    unused: 'unused',
  },
  migration: 'migration',
  facts: {
    each: (what: string) => `${what} each`,
    cores: (n: number) => `${n} cores`,
    ram: (gb: string) => `${gb} GB RAM`,
    guests: (all: number, on: number) =>
      all === 0 ? 'no guests' : `${all} ${all === 1 ? 'guest' : 'guests'}, ${on} running`,
  },
  devices: (n: number) => (n === 1 ? '1 device' : `${n} devices`),
  corosyncLinks: (links: string) => `Corosync ${links}`,
  sdnVlans: (tags: string) => `SDN VLAN ${tags}`,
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
  otherBackup: { title: 'Backup solution', sub: 'not part of this plan' },
  noBackup: { title: 'No backup', sub: 'nothing protects the data' },
  offsite: 'Offsite copy',
  offsiteFrom: (storage: string) => `of ${storage}`,
  manager: {
    title: 'Datacenter Manager',
    sub: { own: 'one view of all clusters', vm: 'VM on this cluster', elsewhere: 'somewhere else' },
  },
  oob: { sub: (what: string) => `remote maintenance: own cables to ${what}` },
  switchCaps: {
    vlan: '802.1Q',
    noVlan: 'no VLANs',
    lacp: 'LACP',
    noLacp: 'no LACP',
  },
  switchTitle: 'Switch',
  assumed: 'assumed',
  switchTitleRedundant: (letter: string) => `Switch ${letter}`,
  switchSubRedundant: (caps: string) => `${caps} · MLAG`,
  serverGroup: (n: number) => `${n} servers`,
  ownPorts: 'own ports',
  osdSum: (n: number) => `${n} OSDs, not the same on every server`,
  osdCellLost: (host: string) => `${host}: 1 OSD lost`,
  meshLabel: (mode: string) => `Full mesh · ${mode} · direct cables, no switch`,
  replicationLabel: 'Local ZFS on every server · asynchronous replication between servers',
  osdCell: (host: string, osds: number, size: string) => `${host} · ${osds}× ${size}`,
  cephTitle: (nodeCount: number, mons: number) =>
    nodeCount === 1
      ? 'Ceph · MON/MGR/OSDs on the server'
      : mons < nodeCount
        ? `Ceph cluster · OSDs on all ${nodeCount} servers, monitors on ${mons}`
        : `Ceph cluster · MON/MGR/OSDs on all ${nodeCount} servers`,
  cephSub: (osds: number, usable: string, size: number, minSize: number) =>
    `${osds} OSDs · ${usable} usable · RBD pool size ${size} / min_size ${minSize}, failure domain host`,
  rooms: {
    c: 'Room C',
    building: 'Other room in the building',
    external: 'External',
  },
  ups: (n: number, va: string) => `${n === 1 ? 'UPS' : `${n} UPS`}${va && ` ${va} VA`}`,
  siteLabel: (letter: string, servers: number) =>
    `Room ${letter} · ${servers} server${servers === 1 ? '' : 's'}`,
  sanMetroTitle: (side: string) => `SAN ${side}`,
  sanMirror: 'mirror',
  sanWitness: 'Witness',
  sanWitnessSub: 'third room',
  sanSub: (protocol: string, paths: number) =>
    `${protocol} · ${paths} path${paths === 1 ? '' : 's'} · shared LVM`,
  nasSub: (protocol: string) => `${protocol} share`,
  localLabel: 'Local ZFS on the server · no replication target',
  legend: {
    vm: 'VMs',
    management: 'Management',
    corosync: 'Corosync',
    storage: 'Storage / migration',
    ceph: 'Ceph',
    backup: 'Backup',
    server: 'Other networks of the servers',
    witness: 'QDevice witness',
  },
  captionCluster: (nodes: number, votes: number, quorum: number, tolerated: number) =>
    `${nodes}-server cluster · ${votes} votes, quorum ${quorum}, tolerates ${tolerated} server failure${tolerated === 1 ? '' : 's'}`,
  captionStandalone: 'Single server',
  redundantSwitches: 'more than one switch',
  singleSwitch: 'single switch',
  manySwitches: (n: number) => `${n} switches`,
  front: {
    /** What stands beside the pointer. */
    reach: {
      disks: (n: number, hosts: string) => `${n === 1 ? '1 disk' : `${n} disks`} in ${hosts}`,
      boot: (n: number) => (n === 1 ? '1 boot disk' : `${n} boot disks`),
      over: (lanes: string) => `Goes over ${lanes}`,
      at: (switches: string) => `Plugged into ${switches}`,
      usedBy: (names: string) => `Used by ${names}`,
      cables: (n: number, name: string) => `${n === 1 ? '1 cable' : `${n} cables`} to ${name}`,
      ports: (used: number, free: number) =>
        `${used} ports in use${free > 0 ? `, ${free} free` : ''}`,
      peer: 'Between the switches',
    },
    freePort: 'free port',
    freeDisk: 'disk nobody uses',
    boot: 'boot disk',
    used: (percent: number) => `${percent} % used`,
    planned: (percent: number) => `${percent} % planned`,
    lights: {
      label: 'Lights',
      up: 'all up',
      partly: 'not all of it is up',
      down: 'down',
      unread: 'not read',
    },
  },
  live: {
    server: (host: string) => `${host} is down`,
    link: (host: string, link: string) => `${host}: ${link} is down`,
    ports: (host: string, link: string, up: number, all: number) =>
      `${host}: only ${up} of ${all} ports of ${link} are up`,
    storage: (id: string, hosts: string) => `${id} is not active on ${hosts}`,
    allUp: (at: string) => `As read on ${at}: every server and link is up.`,
    some: (at: string, what: string) => `As read on ${at}: ${what}.`,
    servers: (n: number) => `${n} ${n === 1 ? 'server' : 'servers'} down`,
    links: (n: number) => `${n} ${n === 1 ? 'link' : 'links'} not fully up`,
    storages: (n: number) => `${n} ${n === 1 ? 'storage' : 'storages'} not active everywhere`,
    unread: (hosts: string) => `Not read yet: ${hosts}.`,
    notThere: (what: string) => `In the design, but not on the servers: ${what}.`,
  },
  signs: {
    label: 'Signs',
    warning: 'warning',
    critical: 'critical',
    down: 'down when last read',
    noCable: 'no cable, on purpose',
    shown: (shown: number, total: number) =>
      shown === total
        ? 'All open warnings are marked.'
        : `${shown} of ${total} open warnings are marked; the others are about no single part.`,
    open: (part: string) => `${part}: open the setting`,
    openOrName: (part: string) => `${part}: name and setting`,
  },
  failure: {
    simulate: 'Simulate a failure',
    severity: { critical: 'Stops:', warning: 'Reduced:', info: 'Note:' },
    fails: (letter: string) => `Switch ${letter} fails`,
    failsSingle: 'The switch fails',
    failedSub: 'failed',
    unreachableSub: 'out of reach',
    syncStoppedSub: 'sync stopped',
    laneDown: 'down',
    laneDegraded: (left: number, total: number) => `${left} of ${total} ports left`,
    replace: 'Plan the replacement',
    verdict: {
      ok: 'Nothing stops: everything keeps running.',
      degraded: 'Everything keeps running, with less redundancy or headroom.',
      partly:
        'The guests keep running, but something is out of reach until the failed part is back.',
      restart: 'Short interruption: the guests of the failed servers start again on the others.',
      outage: 'Outage: some services stop until the failed part is back.',
    },
    verdictUnknown: 'Not known for all guests; the others keep running.',
    bridgeUnknown: (bridges: string, names: string) =>
      `Not known for ${names ? `${names}, planned on ${bridges}` : `the guests planned on ${bridges}`}: no server has that bridge. Planned as it is, they would have no network here. Look on the servers which bridge they use.`,
    verdictAll: 'Outage: the whole cluster stands still until the failed part is back.',
    noSpareCable: (host: string, link: string) =>
      `${host}: ${link} is down, as its other port has no cable.`,
    allOnIt: (host: string, link: string) =>
      `${host}: ${link} is down, as all of its cables go there.`,
    loses: (host: string, what: string) => `${host} loses: ${what}.`,
    haStays:
      'Its Corosync goes on, so HA takes the server for well and moves none of its VMs. They cannot be moved either, as it reaches nobody. Switch it off at its button, or at its remote maintenance if that still answers: then HA starts them on the others.',
    ringsOnIt: (host: string) =>
      `${host}: Corosync has no link left, as all of its cables go there. The server is on its own.`,
    noRingCable: (host: string) =>
      `${host}: Corosync has no link left, as the other port has no cable. The server is on its own.`,
    ringsApart: (hosts: string, ha: boolean) =>
      `Corosync: ${hosts} no longer reaches the other servers, as no cable is left between their switches${ha ? '. HA restarts it' : ''}.`,
    netApart: (hosts: string, net: string) =>
      `${net}: ${hosts} no longer reaches the others, as no cable is left between their switches.`,
    vmDown: (link: string) => `Without ${link}, the VMs lose their network.`,
    bridgeDown: (bridge: string, link: string) =>
      `Without ${link}, the only cable of ${bridge}, the VMs on ${bridge} lose their network.`,
    cephPublicDown: (link: string) =>
      `Without ${link}, Ceph's public network is gone and VM disks stall.`,
    /** Only these servers lose it. */
    cephCut: (hosts: string, mons: number, all: number) =>
      `Cut off from Ceph: ${hosts}. The Ceph disks in there are away for the others, and the VMs on Ceph that run there stand still. Ceph goes on with the copies elsewhere, and ${mons} of ${all} monitors are left.`,
    cephCutStops: (hosts: string) =>
      `Cut off from Ceph: ${hosts}. What is left is not enough: Ceph stops, and with it every VM on it. Put one of the Ceph cables from there into another switch.`,
    cephAllRestart:
      'Ceph stands still as well: its monitors restart with the servers, and every VM on it waits until enough of them are back.',
    /** Others restart at the same time, so what is left is counted over both. */
    cephWithRestart: (cut: string, restarts: string, mons: number, all: number, stops: boolean) =>
      `${cut ? `Cut off from Ceph: ${cut}. At the same time ` : 'Ceph: '}${restarts} restart${restarts.includes(',') ? '' : 's'}, so ${mons} of ${all} monitors ${mons === 1 ? 'is' : 'are'} left${stops ? '. That is not enough: Ceph stands still, and with it every VM on it' : ', and part of the data has too few copies: the VMs with it stand still'} until ${restarts} ${restarts.includes(',') ? 'are' : 'is'} back. Spread the cables of Corosync there over two switches.`,
    cephClusterDown: (link: string) =>
      `Without ${link}, Ceph's cluster network is gone: OSDs cannot replicate and I/O stops.`,
    storageDown: (link: string, ids: string) =>
      `Without ${link}, the storage network to ${ids} is gone and VM disks there stall.`,
    storageNetFiles: (link: string, ids: string) =>
      `Without ${link}, the storage network to ${ids} is gone: what lies there, such as ISO images or backups, is out of reach until it is back. The guests go on running.`,
    corosyncDown: (ha: boolean) =>
      `All Corosync links are down: the servers lose quorum${ha ? ' and HA fences (reboots) them' : ''}.`,
    haFences: 'High availability restarts it, and its guests under HA start on the other servers.',
    corosyncOneLeft: (links: string) => `Corosync keeps quorum over ${links}.`,
    managementDown: (link: string) => `Without ${link}, web UI, SSH and API are unreachable.`,
    migrationDown: (link: string) => `Without ${link}, live migration stops.`,
    backupNetworkDown: (link: string) => `Without ${link}, the backups to the backup server stop.`,
    qdeviceNoWay:
      'No server reaches the QDevice any more: its vote is missing until the switch is back.',
    upsUnheard: (names: string) =>
      `The servers no longer hear the UPS (${names}): if the power fails now, they stop hard.`,
    qdeviceDown: (letter: string) =>
      `The QDevice (connected to Switch ${letter}) is unreachable: no tie-break vote until it is back.`,
    storageHostDown: (ids: string, letter: string) =>
      `${ids} (connected to Switch ${letter}) is unreachable: VM disks there stall.`,
    storageOtherPath: (link: string, ids: string) =>
      `${link} is down: ${ids} keeps serving over its other path.`,
    storageFilesDown: (ids: string, letter: string) =>
      `${ids} (connected to Switch ${letter}) is unreachable, and with it what lies there, such as ISO images or backups, until it is back. The guests go on running.`,
    storageOtherSwitch: (ids: string, letter: string) =>
      `${ids} keeps serving over its ports on Switch ${letter}.`,
    oobLost: (ports: string) => `Out-of-band access is gone for: ${ports}.`,
    qdeviceOtherSwitch: (letter: string) =>
      `The QDevice keeps its vote over its NIC on Switch ${letter}.`,
    ownDown: (names: string, sw: string) =>
      `No connection, as they hang on Switch ${sw} only: ${names}.`,
    ownNameless: (n: number, sw: string) =>
      `${n} other ${n === 1 ? 'device' : 'devices'} on Switch ${sw} ${n === 1 ? 'loses its' : 'lose their'} connection.`,
    /** The cable between two switches (engine/peerFailure.ts). */
    peer: {
      label: (a: string, b: string) => `The cable between Switch ${a} and ${b} breaks`,
      another: (n: number) =>
        `${n === 1 ? 'Another cable connects' : `${n} more cables connect`} the two: nothing is out of reach, there is only less redundancy.`,
      otherWay: 'They still reach each other over another switch.',
      asOne: (a: string, b: string) =>
        `Switch ${a} and ${b} act as one and lose each other. Most of them then close the ports of one of the two, so the servers go on over the other: look it up for your model. A second cable prevents it.`,
      stays:
        'No cable of a server goes down. So no server changes over, and nothing reports a fault.',
      net: (hosts: string, net: string) =>
        `${net}: ${hosts} no longer reaches the others, as it uses the other switch for it.`,
      storage: (id: string, sw: string) =>
        `${id} is out of reach for the servers, which use Switch ${sw}: VM disks there stall.`,
      files: (id: string, sw: string) =>
        `${id} is out of reach for the servers, which use Switch ${sw}, and with it what lies there. The guests go on running.`,
      either: (id: string, sw: string, other: string, disks: boolean) =>
        `${id} has ports on both. If it is active on Switch ${other} at that moment, the servers, which use Switch ${sw}, no longer reach it${disks ? ', and VM disks there stall' : ''}. Set its preferred port to Switch ${sw}.`,
      backup: 'The backup server is out of reach: backups pause.',
      backupEither: (sw: string, other: string) =>
        `The backup server has ports on both. If it is active on Switch ${other} at that moment, the servers, which use Switch ${sw}, no longer reach it, and backups pause.`,
      qdeviceEither: (sw: string, other: string) =>
        `The QDevice has ports on both. If it is active on Switch ${other} at that moment, the servers, which use Switch ${sw}, no longer reach it, and its vote is missing.`,
      qdevice: 'The QDevice is out of reach: its vote is missing until the cable is back.',
      routerVms: (sw: string) =>
        `The router hangs on the other switch: the VMs, which use Switch ${sw}, lose the internet and the other networks.`,
      routerManagement: (sw: string, hosts: string) =>
        `The router hangs on the other switch: the web interface and SSH${hosts ? ` of ${hosts}` : ''} are reached only from devices at Switch ${sw}.`,
      others: (sw: string, list: string) =>
        `Also without the router, as it hangs on Switch ${sw}: ${list}.`,
      otherConsoles: (sw: string, hosts: string) =>
        `From a device at Switch ${sw}, the remote maintenance of ${hosts} is out of reach: it hangs on the other switch.`,
      maintenance: (hosts: string) => `the remote maintenance of ${hosts}`,
      nothing: 'Everything the servers need is on the switch they use: nothing stops.',
      second:
        'A second cable between the two switches, as one bundle (LAG), takes this failure away.',
    },
    /** The storage beside the servers, as a whole or one of its controllers. */
    central: {
      label: (id: string) => `${id} fails`,
      labelOne: (id: string) => `A controller of ${id} fails`,
      stops: (id: string) =>
        `The disks of all VMs on ${id} are gone: every VM there stands still until it is back.`,
      servers: 'The servers themselves go on, and HA cannot help: no server reaches the disks.',
      pathsLeft: (id: string) =>
        `The VM disks on ${id} go on over the paths to its other controller. Until multipath has changed over, for some seconds, they wait.`,
      takesOver: (id: string) =>
        `The other controller of ${id} takes over its address. Until then, for some seconds, the VM disks wait.`,
      hasPorts: 'In this plan it has cables of its own to the switches, so this works.',
      noPorts: (id: string) =>
        `The other controller of ${id} has no cable of its own in this plan: all its ports are in one bundle. So every VM there stands still. Give each controller ports of its own under Networking → Server ports.`,
      itsPorts:
        'It works only if the other controller has cables of its own to the switches the servers use.',
    },
    managerDown:
      'The Datacenter Manager is unreachable: the clusters run on, only the view of all of them is missing.',
    backupHostDown: (letter: string) =>
      `The backup server (connected to Switch ${letter}) is unreachable: backups pause.`,
    backupHostOtherSwitch: (letter: string) =>
      `The backup server keeps running over its NIC on Switch ${letter}.`,
    degraded: (link: string, left: number, total: number, together = true) =>
      `${link} runs on ${left} of ${total} ports: ${together ? 'less bandwidth, ' : ''}no further redundancy.`,
    meshUnaffected: 'The full mesh does not use the switches: Ceph keeps running.',
    failedNode: 'failed',
    redLegend:
      'Red, dashed: what this failure takes down. What single servers lose besides stands in the text.',
    cutOffNode: 'cut off',
    noQuorumNode: 'no quorum',
    server: {
      cephPartStops: (host: string, share: string, heals: boolean) =>
        `About ${share} of the data in Ceph has a copy on ${host} and one more: with one copy left its I/O stops${heals ? ', until Ceph has made the missing copies again (after ten minutes at the earliest)' : ` until ${host} is back`}.`,
      zfsUnknown: (host: string) =>
        `Whether ${host}'s guests are copied to another server is not known. With replication, HA starts them from the last copy; without it, they stay down until ${host} is back.`,
      label: (host: string) => `${host} fails`,
      standalone: 'The only server is down: all guests stop until it is back.',
      quorumHolds: (votes: number, total: number, quorum: number) =>
        `${votes} of ${total} votes remain (quorum needs ${quorum}): the cluster keeps its majority.`,
      quorumLost: (votes: number, quorum: number, ha: boolean) =>
        `Only ${votes} vote${votes === 1 ? '' : 's'} remain, quorum needs ${quorum}: the cluster loses quorum, guests cannot be started or changed${ha ? ' and HA fences the remaining servers' : ''}.`,
      haRestarts: (host: string, use: string) =>
        `HA restarts ${host}'s guests under HA on the others; their RAM is then ${use} used.`,
      haTight: (host: string, use: string) =>
        `HA restarts ${host}'s guests under HA on the others, which then run at ${use} RAM: little headroom left.`,
      haNoRoom: (host: string, use: string) =>
        `${host}'s guests do not fit on the others (${use} of their RAM): HA cannot restart all of them.`,
      haUnknown: (host: string, ram: boolean) =>
        `HA restarts ${host}'s guests under HA on the others. Whether they fit is unknown: give ${ram ? 'the planned load' : 'RAM and the planned load'} under “Hardware & licences”.`,
      vcpuHigh: (ratio: string) => `CPU overcommit rises to ${ratio} on the remaining servers.`,
      noHaLocal: (host: string, ids: string) =>
        `HA is off: ${host}'s guests stay down until somebody starts them on another server. Any with disks on ${ids} cannot start there: they come back with ${host} or, if there is one, from a backup.`,
      noHa: (host: string) =>
        `HA is off: ${host}'s guests stay down until somebody starts them on another server, or it is back.`,
      cephRecovers: (host: string) =>
        `Ceph re-creates ${host}'s copies on the others. Give the planned data under Storage to see how full they get.`,
      cephFill: (host: string, fill: string) =>
        `Ceph re-creates ${host}'s copies on the others, which then are ${fill} full (warning at 85 %, writes stop at 95 %).`,
      cephDegraded: (host: string, left: number, size: number) =>
        `Ceph keeps serving with ${left} of ${size} copies, but cannot re-create the missing one until ${host} is back.`,
      cephStops: (left: number, minSize: number) =>
        `Only ${left} cop${left === 1 ? 'y' : 'ies'} left, Ceph needs ${minSize}: I/O stops until the server is back.`,
      monsLeft: (left: number, total: number) =>
        `${left} of ${total} Ceph monitors remain: Ceph keeps its own quorum.`,
      zfsReplica: (host: string) =>
        `HA restarts ${host}'s guests from the last ZFS replica: changes since the last replication are lost.`,
      localDown: (host: string) =>
        `The disks of ${host}'s guests exist only on ${host}: its guests stay down until it is back, or are restored from a backup.`,
      localExtra: (ids: string, host: string) =>
        `Guests with disks on ${ids}, ${host}'s own disks, stay down until it is back: HA cannot start them elsewhere.`,
      meshCut: (host: string) =>
        `${host}'s mesh cables carry nothing; the others keep their direct cables.`,
    },
    site: {
      cephPartStops: (site: string, share: string, gone: string) =>
        `Ceph knows nothing of rooms: about ${share} of its data keeps fewer than two copies without ${site}, so its I/O stops${gone ? `, and ${gone} of it has no copy left at all until the room is back` : ''}.`,
      label: (letter: string) => `Room ${letter} fails`,
      name: (letter: string) => `Room ${letter}`,
      down: (site: string, hosts: string) => `${site} is down: ${hosts}.`,
      downNoServers: (site: string) => `${site} is down; no server stands in it.`,
      switchesDown: (site: string, other: string) =>
        `Every switch stands in room ${site}: the servers in room ${other} lose the network and each other, and the cluster stops.`,
      allSwitchesDown: (site: string) =>
        `Every switch stands in room ${site} too: nothing in the other rooms has a network.`,
      switchDown: (sw: string, site: string, other: string) =>
        `Switch ${sw} stands in room ${site} and goes down with it: the servers left run on Switch ${other} alone, without redundancy.`,
      qdeviceDown: (site: string) =>
        `The QDevice stands in room ${site} and goes down with it: its votes are lost too.`,
      backupDown: (site: string, only: boolean) =>
        `The backup server stands in room ${site}: no backups or restores until the room is back.${only ? ' No copy lies elsewhere: if the room burns, all backups are gone with it.' : ''}`,
      metroTakesOver: (other: string) =>
        `The array in room ${other} carries on alone: the witness gives it the go-ahead, and the paths to it take over.`,
      metroNoWitness: (other: string) =>
        `The array in room ${other} cannot tell a lost room from a lost mirror link: without a witness it stops (or carries on only if it was set to win).`,
      storageLost: (kind: string, site: string) =>
        `The ${kind} stands in room ${site}: every guest disk is gone until the room is back.`,
      extraLost: (id: string, site: string) =>
        `${id} stands in room ${site}: the guests with disks on it stop until the room is back.`,
      extraOutOfReach: (id: string, holds: string, site: string) =>
        `${id} stands in room ${site}: what it holds (${holds}) is out of reach until the room is back.`,
      localExtra: (ids: string, site: string) =>
        `Guests with disks on ${ids} at ${site} stay down until the room is back: local storage, HA cannot start them elsewhere.`,
      cephRebuilds: (site: string) =>
        `Ceph re-creates ${site}'s copies in the other room: a long recovery across the rooms, and Ceph across two rooms needs a stretch setup StrataProx does not plan.`,
      zfsNoRoom: (planned: string, left: string, other: string) =>
        `The copies of all guests do not fit in room ${other}: ${planned} of data, ${left} of disks there. Some guests have no copy and stay down until the room is back.`,
      zfsOtherRoom: (other: string) =>
        `The guests can only start from copies in room ${other}: each one has to be replicated to a server there. A copy on another server in the same room is lost with it.`,
      monsLost: (left: number, total: number) =>
        `Only ${left} of ${total} Ceph monitors remain: Ceph loses its own quorum and all I/O stops.`,
    },
    disk: {
      partStops:
        'With two copies in all, the data on this disk has one left: its I/O stops until Ceph has made the copies again.',
      labelOsd: (host: string) => `An OSD on ${host} fails`,
      labelBoot: (host: string) => `A boot disk on ${host} fails`,
      labelZfs: (host: string) => `A VM disk (ZFS) on ${host} fails`,
      zfsDown: (host: string, layout: 'mirror' | 'raidz1' | 'raidz2') =>
        `${host}'s ZFS pool keeps running on the other disks. ${
          layout === 'mirror'
            ? 'If the other disk of the same mirror fails too, the pool is lost'
            : layout === 'raidz1'
              ? 'If one more disk fails, the pool is lost'
              : 'One more disk may fail, a third one loses the pool'
        }: replace the disk soon.`,
      bootMirror: (host: string) =>
        `${host}'s boot mirror runs on one disk: replace it soon, the next failure stops the server.`,
      bootSingle: (host: string) => `${host} has a single boot disk: the server goes down with it.`,
      osdDown: (host: string, left: number, total: number) =>
        `${host} runs on ${left} of ${total} OSDs; the disk's copies are missing until Ceph recovers.`,
      recovers:
        'Ceph re-creates the copies on the other disks. Give the planned data under Storage to see how full they get.',
      fill: (fill: string) =>
        `Ceph re-creates the copies on the other disks, which then are ${fill} full (warning at 85 %, writes stop at 95 %).`,
      recoversHost: (host: string) =>
        `With as many servers as copies, the copies can only move to ${host}'s other disks. Give the planned data to see how full they get.`,
      fillHost: (host: string, fill: string) =>
        `With as many servers as copies, the copies move to ${host}'s other disks, which then are ${fill} full (warning at 85 %, writes stop at 95 %).`,
      noRoom: (host: string, left: number, size: number) =>
        `${host} has no other OSD: its data runs on ${left} of ${size} copies until the disk is replaced.`,
    },
    cable: {
      labelBond: (link: string, host: string) => `A ${link} cable on ${host} fails`,
      labelMesh: (a: string, b: string) => `The mesh cable ${a}–${b} fails`,
      bondDegraded: (host: string, link: string, left: number, total: number, together = true) =>
        `${host}'s ${link} runs on ${left} of ${total} ports: ${together ? 'less bandwidth, ' : ''}no further redundancy.`,
      lacp: 'LACP drops the port from the bond; traffic moves to the other port within seconds.',
      activeBackup: 'active-backup switches to the other port; nothing else changes.',
      changesOver: 'active-backup switches to the other port, and that one is at the other switch.',
      alone: (host: string, from: string, to: string) =>
        `If it was the cable to Switch ${from}: no cable leads from there to Switch ${to}, so ${host} reaches nothing that is used at Switch ${from}: the other servers, their VMs and a storage there.`,
      slowWay: (host: string, from: string, line: string) =>
        `If it was the cable to Switch ${from}: ${host} then reaches everything at Switch ${from} only over the cable between the switches, ${line}. A storage there gets slow for its VMs.`,
      meshRerouted: (a: string, b: string) =>
        `${a} and ${b} reach each other through another server: one more hop, and that server's cables carry both.`,
      meshCut: (a: string, b: string, pair: boolean) =>
        `${a} and ${b} lose each other on the mesh (${pair ? 'there is no other way round' : 'static routes and the broadcast bond do not reroute'}): replication and live migration between them stop until the cable is back. The guests keep running.`,
      meshCutCeph: (a: string, b: string, pair: boolean) =>
        `${a} and ${b} lose each other on the mesh (${pair ? 'there is no other way round' : 'static routes and the broadcast bond do not reroute'}): Ceph marks OSDs down and I/O stalls until the cable is back.`,
    },
  },
};

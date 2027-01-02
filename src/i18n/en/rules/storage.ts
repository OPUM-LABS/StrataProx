// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESH_MODE_LABEL } from '../../../model/labels.ts';
import type { MeshMode } from '../../../model/schema.ts';

/**
 * Texts of the rules in src/engine/rules/storage.rules.ts, keyed by rule id (see cluster.ts).
 * Sizes and percentages arrive pre-formatted (`15.4 TB`, `85 %`); host layouts come from
 * describeHosts() (`pve1–pve3: 4 × 3.84 TB NVMe`).
 */
export const storage = {
  // --- Ceph ----------------------------------------------------------------
  'ceph.min-nodes': {
    label: 'Ceph has enough servers',
    titleTooFew: (nodes: number) => `Ceph with ${nodes} server${nodes === 1 ? '' : 's'}`,
    detailTooFew:
      'Ceph needs at least 3 servers (3 MONs for quorum, size=3/min_size=2 pools with host failure domain). With fewer servers you must lower replication or failure domain, risking data loss and I/O freezes when a server is down. Use ZFS replication for 2 servers instead.',
    titleThree: '3-server Ceph cannot self-heal',
    detailThree:
      'Three servers run size=3/min_size=2 pools fine, but after a server failure Ceph has nowhere to re-create the third copy and stays degraded until the server returns. A 4th server allows automatic recovery.',
  },
  'ceph.network-speed': {
    label: 'Ceph network is fast enough',
    titleSlow: (gbps: number) => `Ceph on ${gbps} GbE`,
    detailSlow:
      'Every write is replicated to other servers over the network. Below 10 GbE, recovery after a disk or server failure takes hours and VM I/O suffers severely. Proxmox recommends at least 10 GbE for Ceph.',
    titleNvme: 'NVMe OSDs on 10 GbE',
    detailNvme:
      'A single NVMe drive can outrun a 10 GbE link, so the network caps write speed and makes recovery slow. Plan 25 GbE or faster for the Ceph network.',
    titleMinimum: '10 GbE is the Ceph minimum',
    detailMinimum:
      'Enough for HDD and SATA SSD OSDs. With NVMe OSDs a single 10 GbE link becomes the bottleneck; 25 GbE or faster is recommended.',
  },
  'ceph.dedicated-network': {
    label: 'Ceph traffic is separated',
    title: 'Ceph without a dedicated network',
    detail:
      'Ceph replication and recovery share links with other traffic, such as that of the VMs. While Ceph recovers, the VMs then get slow; where Corosync runs on the same links, the servers can lose each other. Use dedicated NICs for Ceph (optionally a separate cluster network for OSD replication).',
  },
  'ceph.replicas': {
    label: 'Ceph keeps three copies',
    title: 'Ceph pool with only 2 copies',
    detail:
      'With size=2 a single failed disk leaves one copy. With min_size=2 all I/O on the affected PGs then stops until recovery; lowering min_size to 1 keeps VMs running but risks permanent data loss if that last copy fails or is corrupt. Proxmox recommends size=3/min_size=2.',
  },
  'ceph.capacity': {
    label: 'Ceph has room for the planned data',
    titleNoFit: (planned: string) => `${planned} does not fit into Ceph`,
    titleFill: (planned: string, fill: string) => `${planned} fills Ceph to ${fill}`,
    detailFull: (
      usable: string,
      copies: number,
      nearfull: string,
      full: string,
      recommended: string,
    ) =>
      `The cluster holds at most ${usable} with ${copies} copies. Above ${nearfull} Ceph warns (nearfull) and at ${full} it blocks all writes. Add OSDs or larger disks; plan for at most ${recommended}.`,
    titleHeadroom: (planned: string) => `${planned} leaves too little Ceph headroom`,
    detailNodeLoss: (fill: string, usable: string, recommended: string) =>
      `It fits (${fill} of ${usable} usable), but after a server failure the recovered data would push the remaining servers past nearfull. Plan for at most ${recommended}.`,
    detailOsdLoss: (fill: string, usable: string, recommended: string) =>
      `It fits (${fill} of ${usable} usable), but after a disk failure the other disks in that server would run past nearfull. Plan for at most ${recommended}.`,
    detailFillTarget: (fill: string, usable: string, recommended: string) =>
      `It fits (${fill} of ${usable} usable), but there is no room left for growth, snapshots and rebalancing. Plan for at most ${recommended}.`,
  },
  'ceph.osd-count': {
    label: 'Ceph has several OSDs per server',
    titleAll: 'One OSD per server',
    titleSome: (hostnames: string) => `One OSD on ${hostnames}`,
    detail:
      'A single failed disk then takes out a whole server’s copy, and Ceph spreads load over very few drives. Use at least two, ideally four or more OSDs per server of the same size.',
  },
  'ceph.uneven': {
    label: 'Ceph servers are balanced',
    titleStranded: (stranded: string) => `${stranded} of Ceph raw capacity is unusable`,
    detailStranded: (copies: number, hosts: string) =>
      `Each server holds at most one copy of every object, so with ${copies} copies the larger servers cannot be filled beyond what the smaller ones can mirror (${hosts}). Even out the servers or add disks to the smaller ones.`,
    costs: (host: string, tb: string) =>
      `Without disks in ${host}, ${tb} more could be planned: room is kept for the loss of a larger server.`,
    titleUneven: 'Uneven Ceph servers',
    detailUneven: (hosts: string) =>
      `${hosts}. Ceph weights OSDs by size, so larger servers get more data and more I/O. Failure planning already accounts for losing the largest server.`,
    detailUnevenMixed: (hosts: string) =>
      `${hosts}. Ceph weights OSDs by size, so larger servers get more data and more I/O, and mixed disk types make the slowest OSDs set the pace — use device classes (pveceph pool create … --crush_rule) to keep pools on one type. Failure planning already accounts for losing the largest server.`,
  },
  'ceph.media': {
    label: 'Ceph OSD media suits VM disks',
    title: 'HDD OSDs are slow for VM disks',
    detail:
      'Spinning disks give few IOPS and long recovery times. Put each OSD’s DB/WAL on an enterprise SSD/NVMe, or use HDD pools only for bulk data and backups.',
  },
  'ceph.hardware': {
    label: 'Ceph hardware guidance',
    title: 'Ceph needs raw disks',
    detail:
      'Use an HBA (or RAID controller in IT/passthrough mode) — never hardware RAID volumes as OSDs. Prefer enterprise SSDs/NVMe with power-loss protection, and plan RAM: roughly 4–8 GiB per OSD plus MON/MGR.',
  },

  // --- ZFS replication -----------------------------------------------------
  'storage.sites-single-array': {
    label: 'The storage survives losing a room',
    title: (kind: string) => `One ${kind} for two rooms`,
    detail: (kind: string, site: string) =>
      `The ${kind} stands in one room (room ${site} in this plan): losing that room stops every guest in both rooms. ${kind === 'NAS' ? 'StrataProx plans no pair of NAS: for two rooms take ZFS on the servers with copies, or a mirrored pair of SANs.' : 'Plan a mirrored pair of arrays, one per room.'}`,
  },
  'storage.sites-sas': {
    label: 'SAS stays in one room',
    title: 'SAS cannot reach the second room',
    main: 'the SAN',
    detail: (ids: string, a: string, b: string) =>
      `SAS is cabled directly from each server to the array, and its cables reach a few metres (copper) or about 100 m (active optical): one rack or room. The servers in room ${b} cannot reach ${ids} in room ${a}. For two rooms, use Fibre Channel, iSCSI or NVMe/TCP, with a mirrored array pair.`,
  },
  'storage.sites-ceph': {
    label: 'Ceph stays in one room',
    title: 'Ceph across two rooms',
    detail:
      'Ceph spread over two rooms needs a stretch setup: four copies, two per room, and a tiebreaker monitor in a third room. StrataProx does not plan it: losing a room here can stop Ceph, and recovery crosses the rooms. Keep Ceph in one room. For two rooms, ZFS replication needs no extra hardware and loses at most a few minutes of data; a mirrored SAN pair loses none and costs more.',
  },
  'storage.extra-id': {
    label: 'Every storage has its own name',
    title: (ids: string) => `Storage ID taken: ${ids}`,
    detail:
      'Proxmox VE refuses a storage ID that already exists. Give each storage a name that neither the installer (local, local-lvm, local-zfs), the backup server nor another storage uses.',
  },
  'storage.extra-ceph': {
    label: 'At most one Ceph, on a cluster',
    title: 'Additional Ceph storage is not possible here',
    detail: {
      oneCeph:
        'A Proxmox cluster runs one Ceph cluster. Use a second pool of the same Ceph (with its own rule, e.g. for SSDs) instead of a second Ceph storage.',
      cephCluster: 'Ceph spreads copies over several servers; a single server cannot run it.',
    },
  },
  'storage.extra-local-ha': {
    label: 'HA guests have shared storage',
    title: (ids: string) => `Guests on ${ids} are not protected by HA`,
    detail: (zfs: boolean) =>
      `Local storage stays on its server: when the server fails, HA cannot start the guests whose disks are there on another one. Keep guests under HA on shared storage and use local storage for guests that can wait${zfs ? ', or replicate the ZFS pool to the other servers with replication jobs' : ''}.`,
  },
  'storage.shared-storage-link': {
    label: 'No link carries several storages',
    title: (links: string) => `Several storages share a link: ${links}`,
    detail:
      'Their traffic competes: a backup to a NAS or a Ceph recovery slows the VM disks of the other storage. Give each storage NICs of its own, or limit the bandwidth of backups and migrations.',
  },
  'storage.shared-single-uplink': {
    label: 'The shared storage itself has ports on both switches',
    title: (ids: string) => `${ids} hangs on one switch`,
    detailFiles:
      'If that switch fails, the files on it are out of reach until it is back: backups do not run, and ISO images are missing. The guests go on running. Cable the storage to both switches if that matters (Storage → “connected to”: pick both).',
    detail:
      'If that switch fails, the storage is cut off and every VM disk on it stalls, although the servers still run. Cable the storage to both switches (Storage → “connected to”: pick both).',
  },
  'storage.metro-witness': {
    label: 'The mirrored arrays have a witness',
    title: 'The mirrored arrays have no witness',
    detail: (witness: string | null) =>
      `When the mirror link between the arrays fails, each sees only itself. Without ${witness ?? 'a witness'} in a third room, they either both stop (the storage is down) or both carry on (the data diverges), depending on the setting. Plan the witness, or set in advance which array stops.`,
  },
  'storage.metro-paths': {
    label: 'Each array has two paths',
    title: 'One path to each mirrored array',
    detail:
      'With one path to each array, a failed cable or switch port sends the server’s I/O to the other array, across the rooms. Plan two paths to each array, one through each switch or fabric.',
  },
  'storage.nvme-speed': {
    label: 'NVMe over Ethernet has the bandwidth',
    title: (protocol: string, gbps: number) => `${protocol} on ${gbps} GbE`,
    detail:
      'NVMe namespaces deliver far more than a slow link carries: the link, not the array, sets the speed, and VMs wait on storage. Plan 25 GbE or faster for the storage link, or iSCSI if it has to stay slower.',
  },
  'storage.roce-shared-link': {
    label: 'RoCE has a link of its own',
    title: (links: string) => `NVMe/RoCE shares ${links} with other traffic`,
    detail:
      'RoCE needs a lossless traffic class: PFC pauses the whole class when the array is busy, and other traffic in it waits too. Give the storage network NICs of its own, or keep the lossless class strictly to the storage VLAN.',
  },
  'storage.roce-rdma': {
    label: 'NVMe/RoCE runs on RDMA NICs',
    title: (links: string) => `NVMe/RoCE on ${links} needs RDMA-capable NICs`,
    detail: (ports: string) =>
      `RoCE moves the NVMe traffic by RDMA; without it the namespaces never connect. Not marked RDMA: ${ports}. Mark their NIC row as RDMA (RoCE v2) if they support it, or choose NVMe/TCP.`,
  },
  'storage.zfs-replication-standalone': {
    label: 'Replication has a target',
    title: 'Replication needs a second server',
    detail:
      'Storage replication (pvesr) copies ZFS volumes between servers of the cluster. On a standalone host this is plain local ZFS — backups are the only copy.',
  },
  'storage.zfs-replication-rpo': {
    label: 'Replication data-loss window understood',
    title: 'HA with ZFS replication may lose recent writes',
    detail:
      'Replication is asynchronous (shortest interval 1 minute). When HA recovers a guest on another server it starts from the last replicated snapshot; changes since then are lost. Suitable where an RPO of minutes is acceptable.',
  },
  'storage.zfs-replication-scale': {
    label: 'Replication fits cluster size',
    title: (nodes: number) => `ZFS replication across ${nodes} servers`,
    detail:
      'Each replication job targets specific servers and each guest must be replicated to every server HA may move it to. This grows quickly and wastes capacity; for larger clusters Ceph or shared storage is a better fit.',
  },

  // --- Shared storage ------------------------------------------------------
  'ceph.consumer-ssd': {
    label: 'Ceph is on enterprise SSDs',
    title: 'Ceph on consumer SSDs',
    detail:
      'Ceph confirms a write only when it is safely on the disks of several servers. SSDs without power-loss protection become very slow at this, sometimes slower than a hard disk, and wear out quickly. Use enterprise SSDs with power-loss protection, also used ones. If that is not possible, ZFS with replication suits consumer SSDs better.',
  },
  'storage.zfs-hdd': {
    label: 'ZFS for the VMs is not on hard disks',
    title: 'VMs with ZFS on hard disks',
    detail:
      'Hard disks manage few accesses per second, and several VMs need many at once. A cache hides this only in part. Put the VMs on SSDs and keep the hard disks for large files and backups. If it has to be hard disks, use mirrors rather than RAIDZ; the section “ZFS cache” says which additions help.',
  },
  'storage.consumer-zfs': {
    label: 'ZFS for the VMs is on enterprise SSDs',
    title: 'VMs with ZFS on consumer SSDs',
    detail: (cluster: boolean) =>
      `ZFS writes synchronous data twice, first to its log and then to the pool, and an SSD without power-loss protection has to bring each of these writes to flash at once. That costs speed and wears it out. For a few quiet guests this is fine: turn on TRIM, keep free space${cluster ? ', replicate no more often than needed' : ''} and watch the wear. For databases and other guests that write a lot, use enterprise SSDs, also used ones.${cluster ? '' : ' On a single server, LVM-thin wears the SSDs less, but has no checksums against silent errors.'} Do not set sync=disabled: after a crash, the last seconds of data are lost.`,
  },
  'storage.consumer-boot': {
    label: 'Boot disks are enterprise SSDs',
    title: 'Consumer SSDs as boot disks',
    detail: (mirror: boolean) =>
      `Proxmox VE writes logs, statistics and the cluster configuration all the time. A consumer SSD takes that for years if no guests are on it, but look at its wear.${mirror ? ' Both disks of the mirror get the same writes: two different models do not reach their end together.' : ''}`,
  },
  'storage.zfs-hw-raid': {
    label: 'ZFS for the VMs is not on hardware RAID',
    title: 'ZFS for the VMs on hardware RAID',
    detail:
      'The VMs are to be stored with ZFS on the boot disks, but those are behind a hardware RAID controller. ZFS needs direct access to the disks. Give the VMs disks of their own, or set up the boot disks as a ZFS RAID1 mirror.',
  },
  'storage.local-ha': {
    label: 'HA can reach the guests’ disks',
    title: 'HA does not work with local disks',
    detail:
      'When a server fails, the disks of its guests are gone with it, so HA has nothing to start on another one. Choose ZFS with replication or a shared storage, or turn HA off.',
  },
  'storage.local-single': {
    label: 'The storage for new VMs is not the disks of one server',
    title: 'Each guest’s disks are on one server only',
    detail:
      'If a server fails, its guests stay off until it is back or they are restored from a backup. Moving a guest copies its disks, so it takes longer. That is fine for a small setup with good backups; for more, use ZFS with replication or a shared storage.',
  },
  'storage.local-zfs-boot': {
    label: 'The boot disks have the planned storage',
    title: 'No LVM-thin on ZFS boot disks',
    detail:
      'With a ZFS mirror on the boot disks, the installer creates local-zfs and no local-lvm. Choose ZFS instead, or give LVM-thin disks of its own.',
  },
  'storage.moves-room': {
    label: 'Room for the VMs that are still to move here',
    title: (vms: number) =>
      vms === 1
        ? 'The VM that is still to move here does not fit'
        : `The ${vms} VMs that are still to move here do not fit`,
    titleTight: (vms: number) =>
      `Too little room for ${vms === 1 ? 'the VM that is' : `the ${vms} VMs that are`} still to move here`,
    apart: (real: string, design: string) =>
      `The ${real} is what the servers say; the design works out ${design}. Find out first which is right, as “Servers vs. design” says: more disks in the design change nothing of what the servers say.`,
    detail: (need: string, own: string, good: string, all: string) =>
      `Their disks are ${need}, those of the guests that are there ${own}. The storage should hold ${good} at most, and has ${all}. Disks that are not full need less, but they can fill up. Put in more disks, leave some of the VMs out, or give them smaller disks.`,
  },
  'storage.guest-data': {
    label: 'The planned data follows the VMs',
    title: (need: string, planned: string) =>
      `The VMs bring ${need}, the design counts with ${planned}`,
    titleNone: (need: string) => `The VMs bring ${need}, and no data to store is entered`,
    detail:
      'The space, the backups, the time of a restore and the documents are reckoned with “Data to store”. Take over the disks of the guests there, with room to grow.',
  },
  'storage.capacity': {
    label: 'The storage has room for the planned data',
    titleNoFit: (planned: string) => `${planned} does not fit on the storage`,
    titleHeadroom: (planned: string) => `${planned} leaves too little reserve on the storage`,
    detailNoFit: (usable: string, recommended: string, replicated: boolean) =>
      `It holds at most ${usable}${replicated ? ' with one replica per VM' : ''}. Plan more or larger disks, or less data: at most ${recommended}.`,
    detailHeadroom: (usable: string, recommended: string, replicated: boolean) =>
      `It fits (${usable} usable${replicated ? ' with one replica per VM' : ''}), but there is too little room for growth and snapshots. Plan for at most ${recommended}.`,
  },
  'storage.multipath': {
    label: 'SAN has multiple paths',
    title: 'Single path to the SAN',
    detail:
      'One cable, HBA, switch or controller port failure makes every LUN disappear and freezes all guests. Configure at least two independent paths with multipath-tools.',
  },
  'storage.san-one-network': {
    label: 'Each path to a SAN has a network of its own',
    title: (ids: string) => `${ids}: both paths over one network`,
    detail:
      'Multipath is meant to survive a fault of the network, too. Proxmox recommends two ports, two networks and two switches for two paths, so that one address, one cable or one switch takes only one of them along. With one address on each side, iSCSI has only one path, whatever stands under “Paths”.',
  },
  'storage.paths-one-bond': {
    label: 'The two paths to a SAN have ports of their own',
    title: (ids: string) => `${ids}: both paths over one bond`,
    detail: (others: string) =>
      `${others ? `${others} uses the same ports and has no second path, so the two ports stay a bond, and both networks of the SAN run over it.` : 'Both networks of the SAN run over the same ports.'} It still survives one cable or one switch, but multipath has only one way to choose from. For two real paths, give the servers two more ports, or use one network.`,
  },
  'storage.shared-lvm': {
    label: 'Shared LVM limitations',
    title: 'Use thick LVM on shared LUNs',
    detailPve9:
      'Put a shared (thick) LVM volume group on the multipath device — LVM-thin is not cluster-safe. PVE 9 adds snapshots on shared LVM as a technology preview (volume chains); on older setups there are no VM snapshots on this storage.',
    detailPve8:
      'Put a shared (thick) LVM volume group on the multipath device — LVM-thin is not cluster-safe. Shared LVM on PVE 8 does not support VM snapshots.',
  },
  'spof.nas': {
    label: 'Shared storage is not a single point of failure',
    titleOther: (ids: string) => `${ids}: a single point of failure`,
    detailOther: (ids: string) =>
      `HA protects against server failures, but the guest disks on ${ids} live on one external system. Make sure it has redundant controllers, power and network paths — otherwise its outage stops all guests on it.`,
    titleNas: 'The NAS is a single point of failure',
    titleSan: 'The SAN is a single point of failure',
    detail:
      'HA protects against server failures, but every guest disk lives on one external system. Make sure it has redundant controllers, power and network paths — otherwise its outage stops the whole cluster.',
  },

  // --- Boot disk -----------------------------------------------------------
  'spof.boot-disk': {
    label: 'Boot disk is mirrored',
    title: 'Single boot disk',
    detailCluster:
      'A failed OS disk takes the server down and requires a reinstall and re-join. A ZFS RAID1 mirror (selectable in the installer) avoids this for the price of a second small SSD.',
    detailStandalone:
      'A failed OS disk takes down the only host and every guest on it. Use a ZFS RAID1 mirror (selectable in the installer).',
  },

  // --- Full mesh -----------------------------------------------------------
  'mesh.port-count': {
    label: 'Enough ports for the mesh',
    title: 'Not enough NICs for a full mesh',
    detail: (meshPorts: number, total: number, planned: number, host: string) =>
      `Each server needs ${meshPorts} ports for the mesh plus at least one for management/VM/Corosync traffic — ${total} in total, but ${host || 'they'} ${host ? 'has' : 'have'} only ${planned}.`,
  },
  'mesh.unlike-ports': {
    label: 'Both ends of a mesh cable fit',
    title: 'A cable of the mesh does not fit at both ends',
    detail: (cables: string) =>
      `The servers are connected directly, so both ports of a cable need the same plug. This does not work: ${cables}. Give these servers ports of the same kind, or connect the storage through switches.`,
  },
  'mesh.node-count': {
    label: 'Mesh size',
    title: (nodes: number) => `Full mesh with ${nodes} servers`,
    detail: (cables: number, ports: number) =>
      `A full mesh needs ${cables} direct cables and ${ports} ports per server. It is documented for 3 to 5 servers; each further one needs a cable to every other. With more servers use storage switches.`,
  },
  'mesh.routing-mode': {
    label: 'Mesh survives a cable failure',
    title: (mode: MeshMode) => `${MESH_MODE_LABEL[mode]} mesh`,
    detailRouted:
      'With static routes a broken cable cuts the two servers off from each other; traffic is not rerouted via the third server. FRR (OpenFabric or OSPF) reroutes automatically.',
    detailBroadcast:
      'A broadcast bond sends every packet on all mesh ports, halving usable bandwidth. FRR (OpenFabric or OSPF) uses each link point-to-point and reroutes on failure.',
  },

  'mesh.corosync': {
    label: 'Mesh operating notes',
    title: 'Full mesh: plan for growth and keep Corosync separate',
    detail:
      'Adding a server later means re-cabling to switches. Do not run Corosync only over the mesh — use it at most as an additional link besides a switched Corosync network.',
  },
};

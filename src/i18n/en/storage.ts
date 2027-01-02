// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "storage". Keys are referenced as t.storage.<key>. */
export const storage = {
  step: {
    suits: {
      'zfs-replication':
        'Suits 2 to 5 servers, small budgets, and VMs that may lose the last minutes when a server fails.',
      local: 'Suits a single server, or VMs that protect themselves.',
      ceph: 'Suits 3 servers and more with fast SSDs and ports from 10 GbE, better 25 GbE, when nothing may be lost.',
      'shared-block': 'Suits you when a SAN is there already, or somebody runs one for you.',
      'shared-file': 'Suits you when a good NAS is there already, and VMs that do not write much.',
    },
    twoRooms: {
      'zfs-replication': 'Your two rooms: works well, over ordinary lines.',
      local: 'Your two rooms: possible, but what stands in a lost room is gone with it.',
      ceph: 'Your two rooms: not planned here. Losing one can stop everything.',
      'shared-block': 'Your two rooms: only with a mirrored pair of arrays, one in each.',
      'shared-file': 'Your two rooms: the NAS stands in one of them, and everything stops with it.',
    },
    primaryDesc: {
      'zfs-replication':
        'Each server has its own ZFS pool; pvesr replicates guests asynchronously (≥ 1 min interval). Failover may lose recent writes.',
      local:
        'Each server keeps its VMs on its own disks (LVM-thin or a directory), without copies. Simple, but a failed server takes its VMs with it.',
      ceph: 'Distributed storage on the servers of the cluster themselves. Needs ≥ 3 servers, fast networking and HBA/IT-mode disks.',
      'shared-block':
        'LUNs over iSCSI, Fibre Channel or SAS, or NVMe over Fabrics, with multipath and shared LVM on top.',
      'shared-file':
        'NFS or SMB/CIFS export used by all servers. Simple, but the NAS must itself be highly available.',
    },
    extra: {
      title: 'Further storages',
      add: 'Add storage',
      remove: (id: string) => `Remove ${id}`,
      kinds: {
        'shared-file': 'NAS',
        'shared-block': 'SAN',
        ceph: 'Ceph',
        'local-zfs': 'Local ZFS',
        'local-lvm': 'Local LVM-thin',
        'local-dir': 'Local directory',
      },
      kindDesc: {
        'shared-file': 'An NFS or SMB share all servers mount',
        'shared-block': 'A further array: LUNs with shared LVM on them',
        ceph: 'Ceph on the servers’ own disks',
        'local-zfs': 'A ZFS pool on each server, not shared',
        'local-lvm': 'LVM-thin on each server’s disks, not shared',
        'local-dir': 'A folder on a disk of each server, not shared',
      },
      blocked: {
        oneCeph: 'One Ceph cluster per Proxmox cluster: the plan already has Ceph.',
        cephCluster: 'Ceph needs a cluster of servers.',
      },
      id: 'Storage ID',
      idFormat: 'a lowercase letter, then lowercase letters, digits and dashes (at most 32)',
      idProblem: {
        reserved: (id: string) => `${id} is already used by Proxmox VE or another storage.`,
        duplicate: (id: string) => `${id} is used twice.`,
      },
      content: 'Holds',
      servers: 'Exists on',
      contents: {
        images: 'VM disks',
        rootdir: 'Container disks',
        iso: 'ISO images',
        vztmpl: 'Container templates',
        backup: 'Backups',
        snippets: 'Snippets',
      },
    },
    metro: {
      arrays: 'Arrays',
      single: 'One array',
      metro: 'Mirrored pair (metro)',
      hint: 'Two arrays mirror every write synchronously and show the hosts one LUN or namespace, with paths to both. A failed array is taken over by the other without a restart.',
      vendor: 'Mirroring feature',
      other: 'Other (metro / active-active)',
      witness: (name: string) => `${name} in a third room`,
      witnessOther: 'Witness',
      witnessDesc:
        'Decides which array carries on when the two lose sight of each other. Without it, both stop or both carry on: data stops, or diverges.',
      pathsLabel: 'Paths to each array',
      pathsHint:
        'Every server reaches both arrays: this many paths to each, so twice as many in all.',
    },
    sanFamily: 'SAN protocol',
    sanFamilies: { scsi: 'SCSI', nvme: 'NVMe over Fabrics' },
    sanTransport: 'Transport',
    sanTransports: {
      iscsi: 'iSCSI',
      fc: 'Fibre Channel',
      sas: 'SAS',
      'nvme-tcp': 'TCP',
      'nvme-roce': 'RoCE (RDMA)',
      'nvme-fc': 'Fibre Channel',
    },
    sasTwoSites: 'SAS is not offered with two rooms: its cables reach only within one room.',
    roceHint:
      'Needs RDMA-capable NICs (RoCE v2) on the storage network and lossless switches (PFC and ECN on the storage VLAN).',
    sanSpeed: 'Speed of each HBA port',
    sanSpeedHint: {
      fc: 'Fibre Channel generation of the HBAs and the fabric; the slower side sets the speed.',
      sas: 'SAS-3 (12G) or SAS-4 (24G); each path is one HBA port cabled to one array controller.',
      'nvme-fc':
        'Fibre Channel generation of the HBAs and the fabric; NVMe/FC needs HBAs and an array that support FC-NVMe.',
    },
    multipathLabel: 'Paths to the SAN (multipath)',
    multipathHint:
      'Independent paths via separate NICs/HBAs and switches, fabrics or array controllers. Four paths over Fibre Channel are two ports per server, each reaching both controllers.',
    nasControllers: 'It has two controllers',
    nasControllersText:
      'If one fails, the other takes over its address after some seconds. Each gets ports of its own on both switches, as one bundle cannot go over two controllers: four cables.',
    fileProtocol: 'File protocol',
    zfsCache: {
      title: 'ZFS cache',
      description:
        'What makes ZFS faster, in the order to try it. This is advice for your plan; nothing here is ordered or set up by itself.',
      parts: {
        ram: 'RAM (ARC)',
        slog: 'SLOG (log device)',
        special: 'Special device (metadata)',
        l2arc: 'L2ARC (cache SSD)',
      },
      verdicts: {
        open: 'RAM not entered',
        ok: 'As planned',
        more: 'Give it more',
        maybe: 'Only in some cases',
        no: 'Not needed',
      },
      ram: {
        unknown:
          'ZFS keeps what is read often in RAM. This does more than any extra disk, so do it first. Enter the RAM per server under “Hardware & licences” to see whether it is enough.',
        enough: (planned: string, rule: string | null) =>
          `The plan keeps ${planned} per server for it${rule ? `; the rule of thumb asks for ${rule}` : ''}. If reading is slow later, add RAM before you buy a cache SSD.`,
        short: (planned: string, rule: string | null) =>
          `The plan keeps ${planned} per server for it, but the rule of thumb for this pool asks for ${rule}. It also works with less, only with more reading from the disks. Raise the limit when the guests leave room, or plan more RAM.`,
      },
      slog: {
        ssd: 'It takes the synchronous writes of databases and NFS. The pool is on SSDs already, so a separate log rarely speeds it up.',
        hdd: 'Speeds up synchronous writes, as databases and NFS make them, and nothing else. Use only SSDs with power-loss protection; a few GB are enough. A mirror keeps the speed, and the last writes safe, if one fails.',
      },
      slogWeak:
        'A small SSD with power-loss protection would take the synchronous writes off the consumer SSDs, which makes them faster and wears them less. Better data disks help more; a SLOG is for when you want to keep the ones you have. Never use a consumer SSD for it.',
      special: {
        ssd: 'It keeps metadata on faster disks. Here everything is on SSDs already.',
        hdd: 'Keeps metadata and, if set, small blocks on SSDs: good for many small files, of little use for VM disks. Always as a mirror: if it is lost, the whole pool is lost. Plan it as permanent, since it often cannot be removed.',
      },
      l2arc: {
        ssd: 'A cache SSD is no faster than the pool itself, takes RAM for its index and wears out.',
        hdd: 'Helps only when the server cannot take more RAM and the same data is read again and again. Its index takes RAM away from the faster cache. If it fails, nothing is lost.',
      },
    },
    ssdWear: {
      count: (n: number) => (n === 1 ? '1 disk' : `${n} disks`),
      title: 'Health of the disks',
      description:
        'What the disks report about themselves (S.M.A.R.T.), as of the last time you read the servers.',
      notRead:
        'Your servers were read before StrataProx could read the health of the disks. Download the script again, run it and load the new file.',
      disk: 'Disk',
      used: 'What it reports',
      life: (percent: string) => `${percent} % of its life used`,
      noBad: 'no bad sectors',
      pending: (n: string) =>
        n === '1' ? '1 sector cannot be read' : `${n} sectors cannot be read`,
      moved: (n: string) => (n === '1' ? '1 bad sector replaced' : `${n} bad sectors replaced`),
      unasked:
        'The hard disks were not asked yet: their servers were read with an older collector. Set them up again once, then read again.',
      written: (tb: string) => `${tb} TB written`,
      errors: (n: string) => `${n} read ${n === '1' ? 'error' : 'errors'}`,
      now: (gb: string) => `${gb} GB per day now`,
      average: (gb: string) => `${gb} GB per day on average`,
      nowAndAverage: (gb: string, average: string) => `${gb} GB per day now, ${average} on average`,
      on: (years: string) => `on for ${years} ${years === '1' ? 'year' : 'years'}`,
      state: 'Verdict',
      left: (n: string) => `about ${n} ${n === '1' ? 'year' : 'years'} left`,
      leftLong: 'more than 10 years left',
      states: {
        failing: 'Reports a problem',
        worn: 'Replace',
        soon: 'Plan a replacement',
        errors: 'Had read errors',
        watch: 'Keep an eye on it',
        ok: 'Good',
        asleep: 'Asleep, not woken up',
        unknown: 'Does not tell',
      },
      writers: {
        title: 'What writes to it',
        since: (days: string) =>
          `Share of all writes since the server started ${days} ${days === '1' ? 'day' : 'days'} ago, and GB per day.`,
        vm: (name: string) => `VM ${name}`,
        vms: 'all VMs together',
        container: (name: string) => `container ${name}`,
        service: (name: string) => `service ${name}`,
        backup: 'scheduled backups and replication',
        log: 'system log of the server',
        user: 'programs started by hand',
        other: 'everything else',
        rest: 'cannot be assigned',
        perDay: (gb: string) => `${gb} GB`,
        backupTip:
          'Backups normally only read. They write here when a container is on a storage without snapshots, as it is then copied whole first, or when the backups themselves are kept on this SSD.',
        logTip:
          'See which service logs so much: `journalctl --since "1 hour ago" -o short | awk \'{print $5}\' | sort | uniq -c | sort -rn | head`',
        restTip:
          '“Cannot be assigned” is what the kernel writes itself, for example for ZFS and the file system; it belongs to no service or guest.',
      },
      hint: 'The years left follow from what is written per day since the server last started, if that is at least a week ago; otherwise from the average over the life of the SSD. At 100 % an SSD has reached the life its maker rates it for; it may go on, but do not count on it. A hard disk is judged by its bad sectors. Disks behind a RAID controller, some behind a USB adapter and virtual ones do not tell.',
    },
    ssd: {
      description:
        'Enterprise SSDs finish writing when the power fails; the data sheet calls it power-loss protection (PLP). Consumer SSDs get slow under many small writes and wear out faster with ZFS and Ceph.',
      data: 'Kind of SSDs for the VMs',
      boot: 'Kind of boot SSDs',
      options: { consumer: 'Consumer', enterprise: 'Enterprise (with PLP)', unknown: 'Not known' },
      consumerHint:
        'The plan then checks the wear every month, and has a step for TRIM with ZFS. A used enterprise SSD often costs no more than a new consumer one; check its wear before you buy.',
    },
    bootSize: 'Size of one boot disk (GB)',
    bootSizeHint: 'Proxmox VE itself needs little; 480 GB leaves room for logs and ISO files.',
    bootLabel: 'Proxmox VE boot disk',
    bootMirror: 'ZFS RAID1 mirror',
    bootMirrorDesc: 'Two disks, selectable in the installer. Survives a disk failure.',
    bootSingle: 'Single disk',
    bootSingleDesc: 'ext4/xfs or ZFS on one disk. A disk failure takes the server down.',
    bootHwRaid: 'Hardware RAID 1 / boot kit',
    bootHwRaidDesc:
      'Mirrored boot device from the vendor (e.g. Dell BOSS, HPE NS204i). Install ext4/xfs on it — no ZFS on hardware RAID — and monitor the controller.',
    recommended: 'Recommended',
    networkTitle: 'Storage traffic',
    dedicatedLabel: 'Storage traffic gets ports of its own',
    dedicatedDesc: 'Replication, Ceph, iSCSI and NFS then do not slow down the VMs.',
    twoNetworks: 'Two networks for the SAN, one for each path',
    twoNetworksText:
      'Each path gets a port, a network and a switch of its own, as Proxmox recommends for multipath. These ports are then in no bond: moving VMs from server to server goes over one of them only.',
    dedicatedSame:
      'With these ports it makes no difference: they are arranged the same either way.',
    sharedDualLabel: (nas: boolean, san: boolean) =>
      `${nas && san ? 'NAS and SAN' : san ? 'SAN' : 'NAS'} connected to`,
    sharedDualDesc:
      'Both picked: every NAS and iSCSI or NVMe/TCP SAN has a port on each switch, so a switch failure does not cut it off.',
    topologyLabel: 'How do the servers reach each other for it?',
    switched: 'Through the switches',
    switchedDesc: 'Works with any number of servers.',
    fullMesh: 'Directly by cable (full mesh)',
    fullMeshDesc: (ports: number) =>
      `Each server is cabled to every other one, without a switch. It takes ${ports} port${ports === 1 ? '' : 's'} in each. Typical for Ceph with 3 servers.`,
    meshModeLabel: 'How do the packets find their way?',
    meshModeDesc: {
      'frr-openfabric':
        'A routing protocol made for small fabrics (IS-IS family, FRR fabricd). Each server announces one address; the cables need none. If a cable breaks, traffic goes through the third server within seconds.',
      'frr-ospf':
        'The routing protocol most network teams already run (FRR ospfd). Same result as OpenFabric, but each mesh port carries the server’s address too; IPv4 only.',
      'routed-simple': 'Static /32 routes per peer. No failover when a cable breaks.',
      'broadcast-bond':
        'bond-mode broadcast across mesh ports. Simple, but duplicates every packet.',
    },
    meshCompareTitle: 'OpenFabric or OSPF?',
    meshCompare:
      'Both route the mesh with FRR and behave the same for the storage and migration traffic on it: every server is reached at one address, and a broken cable is routed around through the third server. OpenFabric needs less configuration and is what the Proxmox guides use, so it is the default. Choose OSPF if your team knows it and wants its familiar tools, or the mesh must fit into an existing OSPF network. Static routes and the broadcast bond have no such failover. FRR for the VM networks towards the core is a separate thing: an EVPN zone (Networking → Networks for VMs).',
    pve9Before: 'Proxmox VE 9 can manage OpenFabric/OSPF meshes natively as an',
    pve9Fabric: 'SDN Fabric',
    pve9After:
      '(Datacenter → SDN → Fabrics); the plan will include both GUI steps and the equivalent FRR config.',
    pve8Install: 'On Proxmox VE 8 the mesh is configured manually: install',
    pve8Enable: ', enable the daemon in',
    pve8Deploy: 'and deploy a per-server',
    pve8After: '(generated in the plan).',
    corosyncOff: 'Keep Corosync off the mesh-only links.',
  },
  /** The storages as a list of equal ones (v2.2). */
  list: {
    kinds: {
      'local-zfs': 'ZFS in each server',
      'local-lvm': 'LVM-thin in each server',
      'local-dir': 'Directory in each server',
      ceph: 'Ceph across the servers',
      'shared-block': 'SAN',
      'shared-file': 'NAS',
    },
    kindQuestion: 'What kind of storage?',
    kindLine: {
      'local-zfs': 'Own disks, copied to another server',
      'local-lvm': 'Own disks, without copies',
      'local-dir': 'A folder on own disks, without copies',
      ceph: 'The disks of all servers as one',
      'shared-block': 'One array for all servers',
      'shared-file': 'Shared folders over the network',
    },
    changeKind: 'Change type',
    cancel: 'Cancel',
    newVms: 'New VMs go here',
    newVmsHint:
      'StrataProx suggests this storage for new VMs, and checks high availability by it. Proxmox VE itself knows no such mark: every VM can be on any storage.',
    makeMain: 'Use for new VMs',
    noMain: {
      metro: 'A mirrored pair of SANs has to stay the storage of new VMs.',
    },
    noRemove: {
      last: 'New VMs need a storage. Add another one for them first, or change the type of this one.',
      metro:
        'A mirrored pair of SANs has to stay the storage of new VMs. Set it to one array first.',
    },
    rename: (id: string) => `Rename ${id}`,
    nameDone: 'Done',
    nameSystem: 'The installer gives this name; it is the same on every server.',
    nameThere:
      'The storage is set up under this name, and Proxmox VE cannot rename one. Add a new one and move the VMs there if the name matters.',
    sizeOpen: 'Size not given',
    usable: (tb: string) => `${tb} usable`,
    planned: (data: string, tb: string, state: 'ok' | 'over' | 'full') =>
      `${data} of ${tb} planned${state === 'full' ? ': does not fit' : state === 'over' ? ': too little reserve' : ''}`,
    atMost: (tb: string) => `Plan for at most ${tb}`,
    max: (n: number) => `At most ${n} storages.`,
    staysLocal:
      'The VMs on it are only on the server they run on: if that fails, they stand still until it is back.',
    copies: 'Copy the VMs to another server',
    copiesHint:
      'ZFS replication, every 15 minutes: if a server fails, the VMs start on another one with the last copy.',
    arrayDisks: 'Disks in it (optional)',
    arrayDisksHint:
      'As a note for people. It stands in the picture, the order list and the documents. StrataProx works nothing out from it: only the device knows its usable space.',
    arrayDisksExample: 'e.g. 12 × 8 TB, RAID 6, 1 spare',
    cacheNotNeeded: 'No extra disk for a cache needed',
    address: 'Address',
    portal: (n: number) => `Address of path ${n}`,
    addressHint: 'The same as under Networking → Addresses.',
  },
  disks: {
    inServers: 'In the servers',
    beside: 'Beside them, for all servers',
    every: 'In each server',
    one: 'In the server',
    everyHint:
      'Counts for all servers. Where one has other disks, say so at that server, below under “Where the storages are”.',
    other: 'Differs from the others',
    edit: 'Change its disks',
    otherOn: (host: string) => `The disks of ${host} differ from the others`,
    close: 'Close',
    differs: 'differs from the others',
    same: (n: number) => `${n} servers alike:`,
    otherIn: 'A server differs …',
    except: (hosts: string, n: number) =>
      `Except ${hosts}: ${n === 1 ? 'it has' : 'they have'} other disks, see below.`,
    asOthers: 'As the others',
    system: 'System',
    systemIs: 'Proxmox VE itself',
    asSystem: 'The disks of “System”, below.',
    boot: { 'zfs-mirror': '2 disks, mirrored', 'hw-raid': 'Hardware RAID 1', single: '1 disk' },
    alsoHolds: (id: string) => `also holds ${id}`,
    sizeShared: (id: string) =>
      `The VMs on ${id} are on the same disks: the size counts for both. Proxmox VE itself needs some of it, too.`,
    media: { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' },
    grade: { enterprise: 'Enterprise', consumer: 'Consumer', unknown: 'Class open' },
    gradeAria: (id: string) => `Class of the SSDs: ${id}`,
    consumerNote: 'wears out faster',
    countAria: (id: string, where: string) => `Disks for ${id}, ${where}`,
    sizeAria: (id: string, where: string) => `Size of a disk for ${id} in TB, ${where}`,
    mediaAria: (id: string, where: string) => `Kind of disks for ${id}, ${where}`,
    enter: 'Enter the disks',
    notGiven: 'disks not given',
    group: (n: number, size: string, kind: string) => `${n} × ${size} ${kind}`,
  },
  /** What the last read found on the disks of a running cluster (engine/realStorage.ts). */
  real: {
    differs: 'The servers have other disks than the design says',
    difference: (host: string, real: string, design: string) =>
      `on ${host}: ${real}${design ? `, the design says ${design}` : ', not in the design yet'}`,
    take: 'Take over the real disks',
    kinds: { zfs: 'ZFS pool', folder: 'folder', volume: 'volume group' },
    layouts: {
      stripe: 'no redundancy',
      mirror: 'mirror',
      raidz1: 'RAIDZ1, one disk may fail',
      raidz2: 'RAIDZ2, two disks may fail',
      raidz3: 'RAIDZ3, three disks may fail',
      other: 'several layouts',
    },
    usb: '(USB)',
    disksOpen: 'Disks not known: read the servers again',
    spaceOpen: 'Space not known',
    used: (used: string, all: string, percent: number) => `${used} of ${all} · ${percent} %`,
    usedBy: (names: string) => `Used by ${names}.`,
    noBackupText:
      'The backup jobs of Proxmox VE leave these folders out: back them up another way.',
    unclearTitle: (n: number) =>
      n === 1
        ? 'What is on 1 disk, the read does not say'
        : `What is on ${n} disks, the read does not say`,
    unclear: 'Look before you use or remove them: `lsblk -f` on the server.',
    unclearDisk: (host: string, name: string, model: string, serial: string) =>
      `${host} ${[name, model, serial].filter(Boolean).join(', ')}`,
    unused: (disks: string) => `Not used, as far as the read tells: ${disks}`,
    readAgain:
      'Read the servers again: then each one is shown with its real disks and its ZFS pools.',
    proxmox: 'Proxmox VE itself',
    shared: 'for all servers',
    short: {
      stripe: 'striped',
      mirror: 'mirror',
      raidz1: 'RAIDZ1',
      raidz2: 'RAIDZ2',
      raidz3: 'RAIDZ3',
      other: 'several layouts',
    },
    looks: (n: number) => (n === 1 ? '1 thing to look at' : `${n} things to look at`),
    on: (what: string, host: string) => `${what} on ${host}`,
    oddCeph: (carry: number, used: number) =>
      `${carry} disks carry something of Ceph, and it uses ${used}: the rest is from another cluster. Look at it before anybody erases it`,
    isFull: (percent: number) => `${percent} % full`,
    poolBad: 'the pool reports errors or lacks a disk',
    look: 'needs a look',
    notHere: 'not on this server',
    unread: 'not read',
    fullest: (host: string) => `The fullest, ${host}:`,
    settings: 'Settings',
    settingsOf: (name: string) => `Settings of ${name}`,
    allDisks: 'All disks and their health',
    disksAre: (n: number, state: string) => `${n === 1 ? '1 disk' : `${n} disks`}: ${state}`,
  },
  /** Disks and space of a main storage other than Ceph. */
  capacity: {
    localTitle: 'Local disks & capacity',
    localType: 'Kind of storage',
    localTypes: { 'lvm-thin': 'LVM-thin', dir: 'Directory' },
    localPlaces: { own: 'on disks of its own', system: 'on the boot disks' },
    localTypeDesc: {
      'lvm-thin': 'Fast, with snapshots; holds only disks of VMs and containers.',
      dir: 'Files in a folder; also holds ISO images and backups. Snapshots need qcow2 disks.',
    },
    localSize: 'Usable space per server (TB, optional)',
    localSizeHint: 'What Proxmox VE shows as the size of the storage.',
    place: 'On which disks?',
    placeOwn: 'Disks of its own',
    placeOwnDesc: 'Separate from the system: easier to extend and to replace.',
    placeSystem: 'The boot disks',
    placeSystemDesc:
      'No extra disks. For small setups; the storage and the system share the space.',
    disks: 'Disks per server',
    oddDisks: 'Mirrors need pairs: one disk stays unused.',
    layout: 'Pool layout',
    layouts: { mirror: 'Mirror', raidz1: 'RAIDZ1', raidz2: 'RAIDZ2' },
    layoutDesc: {
      mirror: 'Pairs of disks. Fastest for VMs; one disk per pair may fail.',
      raidz1: 'From 3 disks. Slower for VMs; any one disk may fail.',
      raidz2: 'From 4 disks. Slower for VMs; any two disks may fail.',
    },
    systemDisk: 'Size of one boot disk (TB, optional)',
    sharedCapacity: 'Usable capacity (TB, optional)',
    sharedCapacityHint: 'After RAID, from the data sheet or the storage’s web interface.',
    sharedMetroHint: 'Of one array: both hold the same data.',
    rawSub: (servers: number, pool: string) =>
      servers === 1 ? `${pool} in the pool` : `${servers} servers, each pool ${pool}`,
    rawMixed: (servers: number) => `${servers} servers with different pools`,
    asRead: 'As the last read says: its size, and what is on it.',
    asReadOther:
      'Its size is that of the last read, grown or shrunk in the measure of the other disks you plan; what is on it is as read.',
    usableReplicated: 'with one replica per VM',
    usableTwoRooms: 'each room holds every VM',
    usableAlone: 'for VMs',
    noteTwoRooms:
      'The servers stand in two rooms. So that everything goes on when one is lost, each room must have space for all VMs: the smaller one sets the limit.',
    noteReplica:
      'Replication stores every VM a second time, on another server: that takes half of the space. Each further replica needs the same space again.',
    noteRaidz:
      'RAIDZ leaves VM disks at most two thirds of the space, however many disks there are: every 16K block gets its own parity.',
    noteSystem: 'Proxmox VE itself needs some of it, too.',
    noteReserve: 'The reserve is for growth and snapshots.',
    noteZfsFull: 'ZFS also gets slower the fuller it is.',
    onBootDisks: 'On the boot disks',
    pool: (n: number, size: string, media: string, layout: string, alone = false) =>
      `${n} × ${size} ${media}${alone ? '' : ' per server'} (${layout === 'Mirror' ? 'mirror' : layout})`,
  },
  ceph: {
    osdsPerNode: 'OSD disks per server',
    diskSize: 'Disk size (TB)',
    diskType: 'Disk type',
    replicas: 'Copies per object (pool size)',
    replicas3: '3 (size 3 / min 2)',
    replicas2: '2 (size 2 / min 2)',
    plannedLabel: 'Data to store (TB, optional)',
    plannedHint:
      'Total of all guest disks including expected growth. Leave empty to skip the check.',
    fromGuests: (size: string, gb: string) =>
      `Take over the disks of the guests: ${size} (${gb} GB as Proxmox VE counts)`,
    plannedPlaceholder: 'e.g. 8',
    raw: 'Raw',
    rawUniform: (osds: number, size: string) => `${osds} OSDs × ${size}`,
    rawMixed: (osds: number, nodes: number) => `${osds} OSDs on ${nodes} servers`,
    usable: 'Usable',
    usableSub: (copies: number, tib: string) => `÷ ${copies} copies · ${tib}`,
    planAtMost: 'Plan for at most',
    barScale: (safe: string, nearfull: string, full: string) =>
      `safe ${safe} · nearfull ${nearfull} · full ${full}`,
    noSelfHealing: (nodes: number, copies: number) =>
      `With ${nodes} servers and ${copies} copies a failed server cannot be re-created elsewhere; data stays degraded until it returns.`,
    stranded: (tb: string) =>
      `${tb} of raw capacity on the larger servers can never be used: each server holds at most one copy of every object.`,
    perNodeTitle: 'Servers with different disks',
  },
};

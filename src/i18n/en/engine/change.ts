// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { SpaceCheck, StorageChange, StorageClass } from '../../../engine/storageChange.ts';
import type { NetworkChange } from '../../../engine/networkChange.ts';
import { storage } from '../storage.ts';

/** Texts of the change plan for a running cluster (src/engine/changePlan.ts, v1.8 item 4). */
const ex = storage.step.extra;
const contentNames = (list: readonly (keyof typeof ex.contents)[]) =>
  list.map((c) => ex.contents[c]).join(', ');
const kindName = (kind: string, primary: Record<string, string>) =>
  (ex.kinds as Record<string, string>)[kind] ?? primary[kind] ?? kind;

export const change = {
  before: {
    backup: {
      title: 'Make sure every guest has a fresh backup',
      detail:
        'A change to a running cluster can go wrong. Check that no guest is left without a backup job, and run the backup job once now (Datacenter → Backup, button “Run now”), then check that it finished without errors.',
      notBackedUp: '# guests that no backup job covers: should be none',
    },
    health: {
      title: 'Check the cluster is healthy before you start',
      detail: (ceph: boolean, ha: boolean) =>
        `Start only from a healthy cluster: every server in the quorum${ceph ? ', Ceph without warnings' : ''}${ha ? ', no HA service in an error state' : ''}. Fix what is not, first.`,
      quorum: '# Quorate: Yes, and every server listed',
      ceph: '# HEALTH_OK',
      ha: '# no service in “error”',
      pool: '# on every server: all pools are healthy',
      poolIll: '# on every server: only the pool of the disk that is replaced may show up',
      poolKnown: (pools: string, ill: boolean) =>
        `# on every server: ${ill ? 'besides the one of the disk that is replaced ' : ''}only what is known already may show up: ${pools}`,
    },
    /** Something is broken already, so the cluster cannot be healthy. */
    failed: {
      whereNow: '# each on the server it runs on now:',
      backup: (server: boolean, unsaved = ''): string =>
        `Until the part is replaced, another failure costs more than usual. Check that no guest is left without a backup job, and that the last backup of each finished without errors.${server ? ' Of the failed server, those that run elsewhere by now can be backed up again; for the others the last backup counts.' : ''}${unsaved && ` These have none, or their last one failed: save them now: ${unsaved}.`}`,
      title: 'Check that nothing else is broken',
      detail:
        'The part to be replaced can show up here, and the cluster then does not count as healthy. Everything else must be. Fix anything else that is wrong first.',
      waits: (changes: string): string =>
        `Known, and to be repaired after this: what ${changes} is about. Go on here all the same.`,
      quorum: (host: string): string => `# Quorate: Yes, and every server but ${host} listed`,
      noMajority: '# Quorate: No is expected here: one of two servers has no majority',
      cephDisk: '# HEALTH_WARN is expected: only the disk that is replaced may be down',
      cephServer: (host: string): string =>
        `# HEALTH_WARN is expected: only the disks and the monitor of ${host} may be down`,
      ha: (host: string): string => `# only ${host} is missing; no service in “error”`,
    },
  },
  after: {
    health: {
      title: 'Check the cluster is healthy after the change',
      detail: (servers: number) =>
        `The same checks as before the change, now with ${servers === 1 ? 'one server' : `${servers} servers`}. Ceph may need a while to rebalance after disks or servers changed: wait for HEALTH_OK.`,
      nodes: '# every planned server, and only those',
    },
    verify: {
      title: 'Check the cluster against the plan',
      detail:
        'Read the servers again with “Let StrataProx check” above: it compares them with the target, link by link.',
    },
    finish: {
      title: 'Finish the change in StrataProx',
      detail:
        'Once the cluster runs as the target says, finish the change (button above): the target stays your project, and the project as it was before is kept as its own entry, to look back at or compare.',
    },
  },
  createCluster: {
    title: (cluster: string, host: string) => `Create the cluster ${cluster} on ${host}`,
    detail:
      'The single server becomes the first member of a cluster. Its guests stay where they are; the servers that join must have no guests.',
  },
  maintenance: {
    net: (subnet: string, vlan: number | null) =>
      `# the network: ${subnet}, ${vlan === null ? 'untagged' : `VLAN ${vlan}`}`,
    gateway: (ip: string) => `# the gateway: ${ip}`,
    noGateway: '# the gateway: none yet; nobody routes this network in the design',
    line: (device: string, from: string, to: string) => `# ${device}: ${from} → ${to}`,
    unknown: 'the address it has',
    open: 'a new one (enter it under Networking → Addresses)',
  },
  haGuests: {
    title: 'Change whom high availability watches',
    detail:
      'These guests come under HA or leave it; what runs goes on running. Run this on any one server.',
  },
  addServer: {
    secureTitle: (host: string) => `Secure ${host} like the other servers`,
    secureDetail:
      'The security settings the cluster already has, for the new server. Run every line on it; the SSH keys of the admins came with the cluster.',
    bridgesOnly: (bridges: string) =>
      `Its setup script sets up ${bridges}, which none of the running servers has. A VM on it could move to no other server: set it up on all of them, or take it out of the design first.`,
    portsOnly: (ports: string) =>
      `The running servers have other ports than the design says: ${ports}. Compare the new one with them before you plug it in.`,
    prepareTitle: (host: string) => `Prepare ${host}`,
    prepareDetail: (host: string) =>
      `1. Cable ${host} as below: its rows of the switch port plan.\n2. Install Proxmox VE at the server: from a USB stick with its ISO, over the screen or the remote maintenance. The same version, with the name and address of the plan. The answers for an automatic installation are below.\n3. Copy its setup script to it (also below), and run it once without and once with \`--apply\`.\n\nIt joins the cluster empty: no guests on it.`,
    portsTitle: (host: string) => `Switch ports for ${host}`,
    portsFree:
      'Nobody has entered which cable is in which port of the switch: take a free port of the right kind for each, note which one it is, and leave the cables that are there alone.',
    portsAbsent: (host: string, ports: string) =>
      `Planned, and not read on ${host}: ${ports}. What is planned only is not in the table. If the new server does not have them either, take them out of the design first, else its script stops at them; if it has them, plug them in as the design says.`,
    portsBack:
      'Nobody has entered which cable is in which port of the switch: plug each one back where it was, and look at the labels before you pull one out.',
    title: (host: string) => `Join ${host} to the cluster`,
    detail: (host: string, first: string) =>
      `Run the join on ${host}. It asks for the root password of ${first} and copies the cluster configuration over; afterwards ${host} shows up in the GUI of every server.`,
    join: (first: string) => `# on the new server; asks for the root password of ${first}`,
  },
  cephAdd: {
    mgr: '# a manager too, so another one can take over',
    title: (hosts: string) => `Add ${hosts} to Ceph, gently`,
    detail:
      'Create every new OSD first, with rebalancing paused, then let Ceph move data once. While it moves, the guests’ disk traffic comes first (mClock profile high_client_ops); afterwards the default comes back. Moving the data can take hours; the cluster stays usable all the while.',
    release: (name: string) =>
      `# must say ${name}; if not, put the release it names after --version below`,
    pause: '# no data moves yet: create every new OSD first',
    onHost: (host: string) => `# on ${host}:`,
    mon: '# a monitor too, as the cluster has fewer than three',
    osd: (count: number, size: string) => `# once per OSD disk: ${count} × ${size}`,
    anyFirst: '# on any server:',
    anyServer: '# then on any server:',
    clientsFirst: '# guests before recovery while data moves',
    resume: '# now Ceph moves data onto the new OSDs',
    watch: '# repeat until HEALTH_OK; ceph progress shows how far it is',
    reset: '# only when ceph -s says HEALTH_OK again: back to the default profile',
  },
  shared: {
    nextTo:
      'It goes in next to the old storage, under a name of its own: the guests keep running on the old one until they move.',
    newStorage: 'A new storage next to the one the guests use now: nothing moves yet.',
    checkTitle: (name: string) => `Check ${name} on every server`,
    checkDetail:
      'Every server must see the new storage as active before a guest moves to it; a server without it could not run those guests.',
    active: '# Status: active, with its size',
    onHost: (host: string) => `# on ${host}:`,
    pathsTitle: (from: number, to: number) => `SAN paths: ${from} → ${to}`,
    pathsDetail:
      'Connect or remove the paths at the SAN and the fabric first (cables, zoning, target portals); multipathd picks them up by itself. The guests keep running all the while.',
    paths: (n: number) => `# ${n} paths per LUN, each active ready running`,
  },
  extra: {
    room: (tb: string) => `# must have more free than ${tb}`,
    checkDetail:
      'Every server must see it as active before anything is put on it; a server without it could not run guests whose disks are there.',
    copiesOffTitle: 'Stop copying the VMs to another server',
    copiesOffDetail:
      'The replication jobs go, and with them the copies on the other servers. From then on the VMs are only on the server they run on: HA cannot start them elsewhere.',
    markTitle: (id: string) => `New VMs go on ${id} from now on`,
    markDetail: (from: string) =>
      `Nothing changes on the servers: both storages are there. StrataProx suggests this one for new VMs. The guests on ${from} stay where they are.`,
    contentTitle: (id: string) => `Change what ${id} holds`,
    contentDetail:
      'Nothing moves: Proxmox VE only offers the storage for other content from now on.',
    contentDetailDropped:
      'First make sure nothing of the content it gives up is left on it (move it, as for a storage taken away), then change the content types.',
    nothingLeft: '# nothing left',
    spreadTitle: (id: string, host: string) => `Set up ${id} on ${host}`,
    spreadDetail: (id: string, host: string) =>
      `The storage ${id} is there already on another server. ${host} gets disks of its own for it: nothing is copied by itself. Only name disks that are empty.`,
    spreadList: (id: string) => `# from now on Proxmox VE looks for ${id} on these servers`,
    spreadLook: '# “active” on this server too',
    growTitle: (pool: string, host: string) => `Put larger disks into ${pool} on ${host}`,
    growBroken:
      'The pool has lost a disk already. Begin with that one: until it is replaced, taking out another can cost everything on it.',
    growDetail: (disks: number) =>
      `The pool goes on running. All ${disks} disks are swapped, one at a time, and the next one only when the pool is healthy again; copying takes hours, often a day, per disk. The room grows with the last one. Have a fresh backup of everything on it before you begin.`,
    growLook: '# “ONLINE” everywhere, else first what is wrong',
    growLookSick: '# “ONLINE” everywhere but for the disk that is known to be broken',
    growAlready: 'larger already',
    growUnsaved: (guests: string) => `Without a usable backup on it: ${guests}.`,
    growExpand: '# it takes the new room by itself after the last disk',
    growNames: '# the names of the disks, with their serial numbers',
    growOutdated: (read: string, now: string) =>
      `The last read is of before the disks with ${now} came in, it still names those with ${read}: read the servers first, then their names and serial numbers stand here.`,
    growCount: (done: number, all: number) => `${done} of ${all} disks are swapped, as last read`,
    growEach: (disks: number) =>
      `the lines from here to “status” once for each of the ${disks} disks:`,
    growSwap: 'pull the old disk by its serial number, put the new one in, look up its name',
    growWait: '# wait for “resilvered … with 0 errors” and ONLINE before the next disk',
    growLast: 'after the last one:',
    growDone: '# SIZE has grown; if not: zpool online -e with the name of each disk',
    pathsTitle: (id: string, from: number, to: number) => `Paths to ${id}: ${from} → ${to}`,
    usesTitle: (id: string) => `Find what still uses ${id}`,
    usesDetail:
      'Before it goes: everything stored on it, the guests whose configuration names it (disks, an inserted ISO image) and the backup jobs writing to it. The next steps move each of them away.',
    everything: '# everything on it: disks, ISO images, templates, backups',
    guests: '# guests with a disk or an ISO image on it',
    jobs: '# backup jobs that write to it',
    filesTitle: (id: string) => `Move the ISO images and templates off ${id}`,
    filesDetail: (to: string | null) =>
      to
        ? `Copy what you still need to ${to} (into the path pvesm path shows) and eject the ISO images guests still have inserted from it.`
        : 'No other storage holds ISO images or templates: copy what you still need elsewhere first, and eject the ISO images guests still have inserted from it.',
    fileList: '# the files on it',
    eject: '# once per VM with an ISO image from it',
    target: '# where the copied file goes',
    noneLeft: '# no guest names it any more',
    backupsTitle: (id: string, to: string) => `Send the backups to ${to} instead of ${id}`,
    backupsDetail:
      'Point every backup job at the other storage and run one backup there before this one goes. The old backups go with it: keep it until they have expired, or copy those you must keep.',
    perJob: '# once per backup job',
    oldBackups: '# the old backups: kept or copied?',
    cephDf: (pool: string) => `# ${pool}: STORED 0`,
    cephStays: '# Ceph itself (OSDs, monitors) stays',
    unmap: '# then unmap the LUN on the array',
    saveTitle: (id: string) => `Save what else lies in ${id}`,
    saveDetail: (hosts: string) =>
      `Proxmox VE only lists its own disks and files. What somebody put beside them, such as a shared folder, is on ${hosts} and nowhere else, and the next step deletes it for good. Look, ask whom it belongs to, copy what is still needed to another storage and look at the copy. Tick it only when nobody needs any of it any more.`,
    unmounts: '# the files stay on the disk',
    freesDisks: '# frees its disks',
    stillUsed: 'STOP: disks of guests are still on it',
    removeDetail: {
      ceph: 'Only once nothing is left on it. The pool and its storage go; Ceph itself (OSDs, monitors) stays until you remove it on purpose.',
      local:
        'Only once nothing is left on it. The storage leaves Proxmox VE, then every server deletes its pool, which frees the disks.',
      shared:
        'Only once nothing is left on it. The storage leaves Proxmox VE; the data on the SAN or NAS stays until you delete it there.',
    },
    goneTitle: (id: string) => `Check that ${id} is gone everywhere`,
    goneDetail: 'No server lists it any more, so nothing can be put on it by mistake.',
    nothing: '# no output',
  },
  cephApart: {
    title: 'Take Ceph apart before its network goes',
    detail:
      'Nothing is on Ceph any more, but its monitors and OSDs still run, and the next steps take away the network they talk over. This erases the disks of Ceph. If Ceph is to stay for something else, stop here and keep its network in the design.',
    empty: '# STORED 0 in every pool; else stop here',
    monitors: '# then the monitors, one after the other, the last one too:',
    server: 'server',
    purge: '# on every server: its settings and keys',
  },
  retire: {
    newDisks:
      'On new disks only: never the disks the guests still run on, as zapping a disk destroys what is on it.',
    title: (from: string) => `Take ${from} out of use`,
    detail: {
      ceph: 'Only once no guest is left on it. The pool and its storage go; Ceph itself (OSDs, monitors) stays until you remove it on purpose (pveceph osd destroy, pveceph mon destroy, pveceph purge), which frees its disks.',
      zfs: 'Only once no guest is left on it. The storage is switched off, not deleted: its pool is the servers’ boot pool (rpool), which stays.',
      local:
        'Only once no guest is left on it. Proxmox VE stops using it for guests; the disks stay as they are, so nothing is deleted.',
      zfsOwn:
        'Only once no guest is left on it. The storage leaves Proxmox VE. The pool and its disks stay as they are; to reuse the disks, delete the pool on each server by hand (zpool destroy), which deletes everything on it.',
      shared:
        'Only once no guest is left on it. The storage leaves Proxmox VE; the data on the SAN or NAS stays until you delete it there.',
    },
    empty: '# nothing left',
    cephDf: (pool: string) => `# ${pool}: STORED 0`,
    noJobs: '# no replication job left',
    zfsOwnKeep: '# the pool on each server stays',
    zfsKeep: '# off for guests; the pool stays',
    vg: '# on one server: the LUN is free afterwards',
    lun: '# on every server: then unmap the LUN at the SAN, and remove its WWID (multipath -w <WWID>)',
    nvmeDisconnect:
      '# on every server; then delete its lines in /etc/nvme/discovery.conf (TCP, RoCE)',
    nvmeGone: '# the subsystem is gone; then unmap the namespace on the array',
    nas: '# the export on the NAS stays: delete it there when no longer needed',
  },
  moves: {
    listTitle: (from: string) => `List the guests on ${from}`,
    listDetail:
      'StrataProx does not know your guests by ID: these two lists show which guests have disks on the old storage, whether each is a VM or a container, and where it runs. Move them in the next step, one at a time.',
    listKnown:
      'As planned, these guests have disks on the old storage. The two lists show what is really there, whether each is a VM or a container, and where it runs. Move them in the next step, one at a time.',
    volumes: '# every disk on the old storage, with its VMID',
    which: '# qemu = VM, lxc = container, and the server each runs on',
    guestTitle: (from: string, to: string) => `Move each guest from ${from} to ${to}`,
    guestDetail:
      'One guest at a time, on the server it runs on: a VM moves while it runs, a container stops for its move. The old copy stays as an unused disk until the clean-up step, so a failed move costs nothing: the guest still runs from the old storage. Check each guest before the next.',
    jobs: '# the replication jobs: one per guest',
    jobDelete: '# before its disks leave ZFS; also removes its replica on the other server',
    vm: '# a VM:',
    disks: '# its disks on the old storage: scsi0, virtio1, efidisk0 …',
    perDisk: '# once per disk; the VM keeps running',
    check: '# every disk on the new storage, and the guest works',
    ct: '# a container:',
    perVolume: '# rootfs, mp0 …: once per volume',
    jobCreate: '# replication again, now from the new ZFS disks',
    cleanupTitle: (from: string) => `Free the old copies on ${from}`,
    cleanupDetail:
      'Only once every guest runs from the new storage and has been checked: the old copies are the way back until then. Each guest lists its old disks as unused0, unused1 …; removing them frees the space.',
    left: '# what is left on the old storage',
    unlink: '# once per unused disk: removes it from the old storage',
    empty: '# empty now',
  },
  replicas: {
    title: (from: number, to: number) => `Ceph: ${from} → ${to} copies of every object`,
    detail: (more: boolean): string =>
      more
        ? 'Ceph writes the extra copy of every object while the guests keep running, with their disk traffic first. It can take hours and needs the space the check above found; the cluster stays usable all the while.'
        : 'Ceph deletes one copy of every object: quick, and it frees space, but the pool then survives only one lost copy before it stops writing.',
    df: (to: number) =>
      `# MAX AVAIL of the pool must hold its STORED data ${to === 3 ? 'half again' : 'once more'}`,
    pools: '# every pool and its size; .mgr can stay as it is',
    otherPools: '# the same two lines for every other pool you created',
    check: (to: number) => `# size: ${to}`,
    tight:
      'The space check found the data above the recommended fill: Ceph may not heal fully after a failure until more disks are added.',
    refusedTitle: (to: number) => `Not possible yet: ${to} copies`,
    refused:
      'With this many copies the data would pass Ceph’s full ratio (95 %), and Ceph stops writing there. Add disks or servers to the target first, or keep the copies as they are.',
  },
  qdevice: {
    removeForNowTitle: 'Remove the QDevice for now',
    removeForNowDetail:
      'Servers join or leave the cluster. With a QDevice set up that is not supported: remove it first, and set it up again once the membership has changed (a step below).',
    removeTitle: 'Remove the QDevice',
    removeDetail: (odd: boolean): string =>
      `The target has no QDevice. ${odd ? 'With an odd number of servers the cluster keeps its quorum without it.' : 'With an even number of servers half of them can then fail no more: the design check says what that means.'} Shut down the witness host’s corosync-qnetd afterwards, or keep it for another cluster.`,
    byHand:
      'pvecm qdevice remove refuses while a server is off, so its entry is taken out of corosync.conf by hand. If the cluster has two servers, the one left has no majority from the moment the file is in place: run the next line at once.',
    byHandEdit: '# in quorum { }: delete the whole device { } block; raise config_version by one',
    byHandEvery: '# on every server that still runs:',
    byHandStatus: '# every link connected to the servers that still run',
    setupAgainTitle: 'Set the QDevice up again',
    setupTitle: 'Set up the QDevice',
    setupDetail: (witness: string) =>
      `The witness at ${witness} needs corosync-qnetd (see the QDevice guide). Every server, the new ones too, needs corosync-qdevice; then run the setup once, from any server.`,
    everyServer: '# on every server',
    once: '# once, on one server',
    statusComment: '# Votes and Qdevice as expected',
  },
  removeServer: {
    monsNow: '# which servers run a monitor: three have to stay, if as many servers have Ceph',
    monAdd: '# if fewer would stay: on a server that stays and has none, before anything else',
    monNew: '# a monitor in place of the one that leaves',
    localTitle: (host: string) => `Save what is only on ${host}`,
    localDetail: (host: string, what: string) =>
      `These lie on disks of ${host} and nowhere else: ${what}. When it leaves, they go with it, with or without a backup. Ask whom they belong to, copy what is still needed to another storage and look at the copy, before anything else is done here. Tick it only when nobody needs any of it any more.`,
    localPool: '# what is in the pool',
    localStorage: '# what is in this storage',
    guestsTitle: (host: string) => `Move every guest off ${host}`,
    guestsDetail: (host: string, ha: boolean, replication: boolean) =>
      `${ha ? `Maintenance mode moves the HA guests off ${host} and keeps new ones away; migrate any other guest by hand.` : `Migrate every guest off ${host}.`}${replication ? ` Replication jobs to or from ${host} have to go too: delete them, and create new ones to a server that stays.` : ''} Go on only when ${host} runs nothing.`,
    maintenance: '# HA guests move to the other servers',
    migrate: '# other guests: Bulk migrate in the GUI, or qm migrate <VMID> <target>',
    replication: (host: string) => `# jobs to or from ${host}: delete them`,
    onHost: (host: string) => `# on ${host}:`,
    empty: '# both empty',
    cephTitle: (hosts: string) => `Move the Ceph data off ${hosts}`,
    cephDetail:
      'Take its OSDs out and let Ceph copy their data to the servers that stay. Nothing is destroyed before Ceph is back to HEALTH_OK and confirms the OSDs are safe to destroy. The remaining OSDs fill up: check first that they stay well below 80 %.',
    fill: (factor: string) => `# %USE today × ${factor} is what stays; it must stay below 80 %`,
    osdList: '# its OSD IDs',
    osdOut: '# Ceph copies their data elsewhere',
    waitHealthy: '# wait for HEALTH_OK before going on',
    safeToDestroy: '# must say every OSD is safe to destroy',
    osdDestroy: '# for each of its OSDs, on that server',
    monDestroy: '# if it runs a monitor (ceph mon stat)',
    crushRemove: '# its empty entry in the CRUSH map',
    title: (host: string) => `Take ${host} out of the cluster`,
    detail: (host: string, stays: string) =>
      `Shut ${host} down for good, then remove it on a server that stays (${stays}). It must never come back online with its old configuration: reinstall it before it is used again.`,
    shutdown: (host: string, stays: string) => `# shut ${host} down, then on ${stays}:`,
    quorum: '# Quorate: Yes, without it',
    cleanupTitle: (host: string) => `Clear what is left of ${host}`,
    cleanupDetail: (host: string) =>
      `The cluster keeps a few traces of ${host}: its folder in /etc/pve/nodes, its SSH host key, and any storage, HA rule or key that still names it. Remove what the search lists, or limit those storages to the servers that stay.`,
    cleanup: '# its configuration folder',
    references: '# what still names it',
  },
  osd: {
    title: (host: string) => `Change the Ceph disks of ${host}`,
    more: (host: string, count: number, size: string) =>
      `${host} gets ${count} more OSD${count === 1 ? '' : 's'} (${size} each). Create them one at a time; Ceph moves data onto them in the background.`,
    fewer: (host: string, count: number) =>
      `${host} loses ${count} OSD${count === 1 ? '' : 's'}. Take each out, wait until Ceph has copied its data elsewhere (HEALTH_OK), then destroy it.`,
    replace: (host: string) =>
      `The disks of ${host} change size or type. Replace them one at a time: create the new OSD, take an old one out, wait for HEALTH_OK, destroy it.`,
    create: '# once per new disk',
  },
  /** Names from the servers as read (changeNames.ts). */
  names: {
    vm: (name: string): string => name,
    container: (name: string): string => `${name}, a container: restarts on the new server`,
    off: (name: string): string => `${name}, switched off`,
    template: (name: string): string => `${name}, a template`,
    copies: 'its disks are copied over the network, which takes hours for some TB',
    nowhere: (guest: string): string =>
      `# ${guest} has its disks on a storage that no other server has: move them to another storage first, or plan that storage on another server`,
    bound: (guest: string): string =>
      `# ${guest} uses hardware of this server: shut it down, take the hardware out, then migrate it`,
    onlyHere: (guest: string, storage: string): string =>
      `# ${guest} cannot move: its disks are on ${storage}, which only this server has. Shut it down while the server is away; if the server goes for good, move its disks first`,
    waits: (guests: string): string =>
      `these cannot move and stand still meanwhile, shut them down first: ${guests}`,
    lostHardware: (guest: string): string =>
      `${guest} used hardware of the dead server: take it out of its settings, then start it`,
    noOthers: (ha: boolean): string =>
      ha ? 'no guests besides those under HA, as read' : 'no guests on it, as read',
    running: (guests: string): string => `migrate its other running guests, as read: ${guests}`,
    disk: (what: string): string => `${what}: compare it with ls -l /dev/disk/by-id/`,
    osdDestroy: '# each of its OSDs, on that server',
  },
  /** What a read of the servers says (changeChecks.ts). */
  checks: {
    veeam: 'Veeam makes the backups: check in Veeam that every guest has a fresh one.',
    otherBackup: (name: string) =>
      `${name || 'Another backup solution'} makes the backups: check there that every guest has a fresh one.`,
    answersAgain: (host: string) =>
      `${host} answers again. Is it well, and nothing of it was taken out yet? Then cancel this change: there is nothing to replace.`,
    guestsUnknown: 'The guests could not be read.',
    noGuests: 'There are no guests to back up.',
    uncovered: (guests: string) => `No backup job covers: ${guests}`,
    uncoveredCount: (n: number) => `No backup job covers ${n} guests`,
    coverageUnknown: 'The backup jobs do not tell clearly whether they cover every guest.',
    covered: (n: number) => `A backup job covers every guest (${n}).`,
    hours: (n: number) => (n <= 1 ? 'within the last hour' : `${n} hours ago`),
    days: (n: number) => `${n} days ago`,
    on: (day: string) => `on ${day}`,
    backupsUnread: (host: string) =>
      `${host}: the last backups were not read. The server is not connected, or its key still uses an older script.`,
    noBackupYet: (host: string) => `${host}: no finished backup was found.`,
    /** `guests`: those without a backup of that run, '' = nobody tells. */
    backupFailed: (host: string, age: string, guests: string) =>
      `${host}: the last backup failed (${age})${guests && `; no new backup since: ${guests}`}.`,
    backupCaughtUp: (host: string, age: string) =>
      `${host}: the last run of the backup job failed (${age}), but every guest has a newer backup since.`,
    backupWarnings: (host: string, age: string) =>
      `${host}: the last backup ended with warnings (${age}).`,
    backupOk: (host: string, age: string) => `${host}: the last backup ended well (${age}).`,
    backupOld: (host: string, age: string) =>
      `${host}: the last backup ended well, but it is older (${age}).`,
    notRead: 'The servers have not been read yet.',
    serversUnread: (hosts: string) => `Not read: ${hosts}`,
    notQuorate: 'The cluster has no majority (not quorate).',
    quorumUnknown: 'The quorum could not be read.',
    quorate: 'The cluster has a majority (quorate).',
    notJoined: (hosts: string) => `Not in the cluster yet: ${hosts}`,
    offline: (hosts: string) => `Offline: ${hosts}`,
    guestGone: (guest: string) =>
      `${guest} is on no server any more, though it was there before the change.`,
    guestOff: (guest: string) => `${guest} is off. It ran before the failure.`,
    onlineLeft: (n: number, dead: string) =>
      n === 1
        ? `The server that is left is online; ${dead} is missing.`
        : `The ${n} servers that are left are online; ${dead} is missing.`,
    online: (n: number) => (n === 1 ? 'The server is online.' : `All ${n} servers are online.`),
    linksUnknown: 'The Corosync links could not be read.',
    linksFollow:
      'Corosync links are down, as those to the server that is off are. Look again once it is back.',
    linksDown: 'At least one Corosync link is down.',
    linksOk: 'Every Corosync link is connected.',
    cephUnknown: 'The state of Ceph could not be read.',
    cephOk: 'Ceph is healthy (HEALTH_OK).',
    cephNoout:
      'Ceph is healthy. It leaves its data where it is until this round is over (noout): StrataProx asked for that.',
    cephNooutLeft: 'Ceph is still told to leave its data where it is (noout).',
    cephExpected: (what: string) => `Ceph reports the failure. Is there anything else? ${what}`,
    cephDuring: (what: string) =>
      `Ceph is not healthy at the moment. That is normal while it moves data: ${what}`,
    cephWaits: (what: string, host: string) =>
      `Ceph has fewer copies than it should, and waiting does not bring them: they are made once the disks of ${host} are in Ceph again. Until then do not restart another server. ${what}`,
    cephBad: (what: string) => `Ceph is not healthy: ${what}`,
    outNow: (host: string) => `${host} is off, as it is out for the work on it.`,
    cephHeld:
      'Ceph moves no data for the moment (norebalance), as a step of the open change asked it to. The last lines of that step end it.',
    cephFollows: (what: string) =>
      `Ceph misses the disks of the server that is off: ${what}. It gets well once that one is back.`,
    cephFollowsNew: (what: string) =>
      `Ceph still misses the disks of the server that is replaced: ${what}. It gets well once the open change has put them in.`,
    stillOut: (host: string) =>
      `${host} is still out: its guests are elsewhere, and Ceph is asked to hold still. End its maintenance first.`,
    poolStillIll: (pool: string) => `the pool ${pool} still has a missing disk or errors`,
    byChange: (what: string, change: string) => `${what}: as the open change “${change}” wants it`,
    sameDisks: (host: string) =>
      `${host} still has the same disks as when this began, none of them is new`,
    readSays: (what: string) => `The last read of the servers says otherwise: ${what}.`,
    osdsNext: (host: string, has: number, want: number) =>
      `${has} of ${want} planned disks of ${host} are in Ceph: a step of this plan puts them in.`,
    osdsMissing: (host: string, has: number, want: number) =>
      `${host}: ${has} of ${want} planned disks are in Ceph`,
    haBad: (what: string) => `HA has problems: ${what}`,
    haOk: 'No HA service is in an error state.',
    storageOff: (host: string, ids: string) => `${host}: storage not active: ${ids}`,
  },
  /** One line for a finished change (changeLog.ts). */
  guestFacts: {
    gb: (n: string) => `${n} GB`,
    cores: 'vCPUs',
    ram: 'RAM',
    disk: 'disks',
    storage: 'storage',
    network: 'network',
    ha: 'high availability',
    onboot: 'start at boot',
  },
  disks: {
    use: (what: 'system' | 'ceph' | 'pool' | 'data' | 'unclear' | 'free', pool: string): string =>
      ({
        system: 'it carried the system',
        ceph: 'it is in Ceph',
        pool: `it is in the pool ${pool}`,
        data: 'it holds data',
        unclear: 'nobody knows what is on it',
        free: 'it was free',
      })[what],
    lost: (disk: string, host: string, use: string) =>
      `${disk} is no longer in ${host}, and it was not the one to replace (${use}): put it back`,
    missed: (ill: string, host: string, gone: string) =>
      `${ill} reports trouble and is still in ${host}; ${gone} went out instead`,
    empty: (disks: string, host: string) =>
      `the new disk in ${host} does not carry yet what the old one did: ${disks}`,
    swapNow: (host: string) =>
      `As read, no new disk is in ${host} yet. Once the old one is out of use, swap it, then read again.`,
    noDisk: (name: string, host: string) => `The last read found no disk ${name} in ${host}.`,
    partition: (name: string) =>
      `The name of the partition is meant, as “zpool status” shows it, such as ${/\d$/.test(name) ? `${name}p3` : `${name}3`}.`,
    isThat: (disk: string) => `That is ${disk}.`,
    onlyNumber: 'Only the number, such as 5',
    noOsd: (id: number) => `As last read, there is no osd.${id}.`,
    otherOsd: (id: number, host: string) => `osd.${id} is a disk of ${host}, and it works there.`,
    byId: 'Give its name from /dev/disk/by-id, with the serial number: a short name can be that of another disk after the next start.',
    carries: (disk: string, use: string) => `Not this one: ${disk}. As last read, ${use}.`,
    wasThere: (disk: string, use: string) =>
      `This one was in the server when the repair began, so it is not the new one: ${disk} (${use}).`,
    inOther: (serial: string, host: string) => `As last read, ${serial} is in ${host}.`,
    hasLeft: (disk: string, host: string) => `This one is no longer in ${host}: ${disk}.`,
    stillIn: (disk: string, gone: string) =>
      `This one works and is still in the server: ${disk}. The one that left is ${gone}.`,
    dropped: (disk: string, host: string) =>
      `${disk} is still in ${host}, but no longer part of the system's mirror: the system now lies on fewer disks. Look at “zpool status rpool” before anything else`,
    twice: 'The same disk stands in both fields: one of them works, the other one failed.',
    works: (disk: string, ill: string) =>
      `This one works: ${disk}. The pool lacks a disk already, and the one that reports trouble is ${ill}.`,
  },
  log: {
    added: (hosts: string) => `Added: ${hosts}`,
    removed: (hosts: string) => `Removed: ${hosts}`,
    replaced: (kind: 'osd' | 'boot-disk' | 'pool-disk' | 'server', host: string): string =>
      kind === 'server'
        ? `Replaced: ${host}`
        : kind === 'pool-disk'
          ? `Disk of a ZFS pool replaced on ${host}`
          : kind === 'osd'
            ? `Ceph disk replaced on ${host}`
            : `Boot disk replaced on ${host}`,
    failed: (from: string, until: string) => `It failed between ${from} and ${until}`,
    disks: (out: string, come: string) =>
      `Out: ${out || 'not read'}. In: ${come || 'none yet, as last read'}`,
    version: (from: number, to: number) => `Proxmox VE ${from} → ${to}`,
    also: (areas: string) => `Changed: ${areas}`,
    areas: {
      hardware: 'hardware',
      disks: 'Ceph disks',
      network: 'network',
      storage: 'storage',
      qdevice: 'QDevice',
      rooms: 'rooms',
      settings: 'settings',
    },
    left: (n: number, settled: boolean) =>
      n === 0
        ? 'Cancelled without a ticked step'
        : settled
          ? `Cancelled after ${n === 1 ? '1 step' : `${n} steps`}`
          : n === 1
            ? 'Cancelled after 1 step, which is still done on the servers'
            : `Cancelled after ${n} steps, which are still done on the servers`,
    leftOut: (host: string) =>
      `Cancelled without a ticked step, but a Ceph disk of ${host} is out of Ceph`,
    settled: (who: string, day: string) =>
      `Settled since${day ? `: noted on ${day}` : ''}${who ? `, seen to by ${who}` : ''}`,
    byHand: (steps: string) => `not in these commands, take it back yourself: ${steps}`,
    unseen: (steps: string) => `Ticked by hand, no read has shown it: ${steps}`,
    open: (n: number) => (n === 1 ? '1 step was not ticked' : `${n} steps were not ticked`),
  },
  firewall: {
    oldTitle: 'Take out the firewall rules nobody needs any more',
    title: 'Adjust the firewall rules',
    detail:
      'Only what changes is listed: never replace the whole file with one from a plan. If there is no such file, or the firewall is off, skip this step. With rules of your own, add or remove the same addresses wherever the other servers stand.',
    status: '# “disabled”: skip this step',
    now: '# what is there now',
    file: 'What changes in /etc/pve/firewall/cluster.fw',
  },
  hardware: {
    off: '# this server goes off',
    title: (host: string) => `Build the new parts into ${host}`,
    detail: (host: string, parts: string, cluster: boolean) =>
      `${parts}. ${host} is switched off for it${cluster ? ', so its guests move away first. One server at a time: start only once the one before is back and healthy.' : ', and its guests are down meanwhile.'}`,
    ram: (from: number, to: number) => `RAM: ${from} → ${to} GB`,
    cores: (from: number, to: number) => `CPU cores: ${from} → ${to}`,
    ports: (count: number, speed: string) => `New network ports: ${count}× ${speed}`,
    cardsDetail: (host: string) =>
      `Leave the old network card in until the new network runs (next step), if there is a free slot. Without one, ${host} starts without its network: have its console open (IPMI) and write the file of the next step from there.`,
    stopGuests: '# shut down every guest first',
    nothingRuns: '# nothing is “running” any more',
    noout: '# Ceph waits for the server instead of copying its data',
    unsetNoout: '# the server is back',
    shutdown: '# build the parts in and switch it on again, then:',
    ramCheck: (gb: number) => `# total: close to ${gb}`,
    coresCheck: (cores: number) => `# ${cores} cores in all sockets together`,
    cardsCheck: '# the new ports: their names must be those of the design (Networking step)',
  },
  blocked: {
    corosyncLinks: (links: number): string =>
      links > 1
        ? 'Every Corosync link gets other addresses at once. The servers would lose each other before they all know the new ones, and the change could not reach them any more.'
        : 'The only Corosync link gets other addresses. The servers would lose each other before they all know the new ones, and the change could not reach them any more.',
    keepNumbers:
      'Keep the address of the first server as it is: with another one, every address of every server changes at once, and StrataProx has no safe steps for that.',
    oneLink:
      'Change the network of one link now and leave the other as it is. Finish this change, then change the other one.',
    secondLink:
      'Add a second Corosync link first, as a change of its own. Then change the first one while the second holds the cluster together.',
    cephNetwork: (vlan: number | null, subnet: string) =>
      `Ceph would get another network. Now it is ${subnet}${vlan === null ? '' : ` in VLAN ${vlan}`}. The servers change one after the other, and those already changed no longer reach the rest: the monitors lose their majority, and every VM on Ceph stands still. StrataProx has no safe steps for that.`,
    keepCephNetwork:
      "Keep Ceph's network as it is, and change only the others. If storage traffic shares it, give that a network of its own first.",
    cephGuide:
      "Or move Ceph on its own, by the Ceph documentation, “Changing a Monitor's IP address”, with console access and all guests off.",
    networkOverlap: (hosts: string) =>
      `The new network takes ports that still carry the old storage or the cluster on ${hosts}. Both cannot be there at the same time, but the guests need the old one until they have moved.`,
    storageFirst:
      'Make two changes of it: first the storage or the servers, with the ports as they are; then the network.',
    ownPorts:
      'Or arrange the ports by hand in the design (Networking step), so that the old network keeps its ports.',
    title: 'This change cannot work',
    cephCopies: (hosts: string, stays: number, size: number) =>
      `Ceph keeps ${size} copies of everything, each on another server. Without ${hosts}, only ${stays === 1 ? 'one server with Ceph disks is' : `${stays} servers with Ceph disks are`} left. Ceph would never become healthy again, and nothing could fail any more without stopping the guests.`,
    cephMonitors: (host: string) =>
      `Of two servers with Ceph, ${host} is dead. The Ceph monitor that is left has no majority, so Ceph stands still and answers no command. StrataProx has no safe steps for that.`,
    wayOut: 'What you can do',
    addServer: 'Add another server first, as a change of its own.',
    fewerCopies: (stays: number, size: number) =>
      `Or lower the copies from ${size} to ${stays} in the design (Storage step). Not recommended: the storage then stops as soon as one server is down.`,
    repairHost: (host: string) =>
      `If the disks of ${host} are fine, repair it so that it starts again: then nothing has to be replaced.`,
    restoreMonitor:
      'Else restore the monitor as in the Ceph documentation, “Removing Monitors from an Unhealthy Cluster”.',
    newCluster: 'Or set up a new cluster and restore the guests from the backups.',
  },
  repair: {
    onHost: (host: string) => `# on ${host}:`,
    swapNow: '# now swap the disk, and run what comes next afterwards',
    swap: '# swap the disk, then:',
    osdOutTitle: (host: string) => `Take the disk on ${host} out of Ceph`,
    osdOutDetail:
      '“out” makes Ceph copy its data to the other disks. For a disk that has failed Ceph does that by itself after ten minutes. Go on only once Ceph is back to HEALTH_OK and says that it is safe; with large disks that takes hours.',
    osdDestroyTitle: 'Destroy its OSD',
    osdDestroyDetail:
      'This forgets the disk in Ceph and erases it. It stops by itself if Ceph still needs the data on it.',
    swapTitle: (host: string) => `Swap the disk in ${host}`,
    swapDetail:
      'Compare the serial number with the label before you pull it. In most servers that goes while it runs; if not, move its guests away first. Then read the servers again: StrataProx sees the new disk and fills it in below.',
    pullThis: (disk: string) => `Pull this one: ${disk}.`,
    pullOneOf:
      'The servers were not read since its OSD was destroyed: read them now, and StrataProx names the disk here.',
    pull: '# pull this one and no other (name, size, model, serial number):',
    pullList: '# it is one of these (name, size, model, serial number):',
    osdCreateTitle: 'Take the new disk into Ceph',
    osdCreateDetail: 'Ceph fills it in the background, and everything keeps running.',
    osdFind: '# one that has failed, with its ID; empty = all of them run',
    osdSerial:
      '# every disk with its serial number, as on the label, and its OSD: pull that one and no other',
    disksRead: (host: string) =>
      `# the disks of ${host} at the last read (name, size, model, serial number):`,
    osdOut: '# only if it is one of this server',
    osdRecovered:
      '# wait for HEALTH_OK: the copies are made again elsewhere; one that still runs helps with it',
    osdDestroy: '# if --cleanup fails on the dead disk: without it',
    newDisk:
      '# the new disk: no FSTYPE in its line nor in those below it, and its serial number is on the label',
    osdCreate: '# the new OSD',
    bootSwapTitle: (host: string) => `Swap the boot disk of ${host}`,
    bootSwapDetail: (host: string) =>
      `${host} keeps running on the other disk of its ZFS mirror. Type the name of the partition below, and StrataProx says which disk that is. Does the old disk still work? Then run “zpool offline” from the commands before you pull it. Compare the serial number with the label: after that the other disk is the only one left.`,
    bootNames: '# the names for <HEALTHY-DISK> and <NEW-DISK>: find them by their serial numbers',
    bootCopyTitle: 'Copy the system to the new disk',
    bootCopyDetail:
      'First the partition table of the healthy disk, then ZFS copies the data (resilver). As in the Proxmox VE guide, “Changing a failed bootable device”.',
    bootEspTitle: 'Make the new disk bootable',
    bootEspDetail: (host: string) =>
      `Without this, ${host} does not start any more if the other disk fails next. No read can see it: tick it once the last command lists both disks.`,
    bootStatus: '# both disks are listed',
    bootFind: '# the name of its partition; one that has failed says FAULTED, UNAVAIL or REMOVED',
    bootOffline: '# only if the old disk still works: before you pull it',
    bootSerial: '# its serial number, as on the label: pull this one and no other',
    bootOld: '# the part of the mirror that has failed: ZFS names it, nobody has to type it',
    bootNoOld:
      'rpool has no failed disk, or the new one is in it already: look at zpool status rpool',
    bootCopy: '# the partition table, from the healthy disk to the new one',
    bootGuids: '# new GUIDs for the new disk',
    bootReplace: '# ZFS copies the data to the new disk',
    bootResilver: '# wait until the resilver is done',
    bootEsp: '# its boot partition',
    bootInit: '# add “grub” when it boots with GRUB in legacy BIOS mode',
    bootClean: '# forget the boot partition of the old disk',
    aloneTitle: (host: string) => `Install ${host} again and restore its guests`,
    aloneDetail: (host: string) =>
      `${host} is the only server: its guests come back from the backups. Install Proxmox VE with its name and address from the plan and run its setup script (the plan's Prepare and Proxmox VE stages), add the backup storage again, then restore every guest.`,
    aloneInstall: '# install Proxmox VE, run its setup script',
    aloneStorage: '# the backup storage is there and active',
    aloneRestore: '# restore every guest: the backup storage → Backups → Restore',
    deadTitle: (host: string) => `See whether ${host} is really dead`,
    deadDetail: (host: string) =>
      `The next steps take ${host} out of the cluster for good. Look first:\n1. its screen or its remote maintenance\n2. power supplies and cables\n3. the network cables and the switch\n4. if it hangs: switch it off and on again once, and wait ten minutes\n\nIt is back? Stop here and cancel this change; its guests start by themselves or can be started as usual.`,
    deadPing: (host: string) => `# does ${host} answer?`,
    deadNodes: (host: string) =>
      `# on another server: ${host} is missing from the list while it is down`,
    offTitle: (host: string) => `Make sure ${host} stays off`,
    offDetail: (host: string, ha: boolean) =>
      `A server that comes back with its old configuration can damage the cluster. Switch ${host} off for good and take its power cables out. ${ha ? 'HA starts its HA guests on the other servers by itself, once it has fenced it.' : 'Its guests are down until the next step.'}`,
    offPower: (host: string) =>
      `# switch ${host} off (or through IPMI) and unplug it; then on any other server:`,
    quorum: '# Quorate: Yes, without it',
    haRecovered: '# its HA guests started elsewhere',
    expected: (host: string) =>
      `# two servers: one alone has no majority. Only while ${host} stays switched off`,
    osdDetailStuck: (host: string) =>
      `It is the only Ceph disk of ${host}, and every other server holds a copy already: Ceph cannot make the missing copies elsewhere, so do not wait for HEALTH_OK before the swap. The guests keep running on the other copies. Restart no other server until Ceph is healthy again.`,
    allActive: '# every PG “active”; “undersized” and “degraded” are expected',
    cephDetailStuck: (host: string, stays: number, copies: number) =>
      `Only ${stays} servers with Ceph disks are left for ${copies} copies: Ceph cannot make the missing ones until ${host} is back, so do not wait for HEALTH_OK here. The guests keep running on the other copies. Restart no other server until Ceph is healthy again: the next failure would stop the storage.`,
    stillWarn: (host: string) =>
      `# HEALTH_WARN is expected until the disks of the new ${host} are in`,
    guestsTitle: (host: string) => `Start the guests of ${host} elsewhere`,
    guestsDetail: (host: string, disks: 'shared' | 'replica' | 'local', ha: boolean) =>
      `${ha ? `HA guests are back already. ` : ''}${disks === 'shared' ? `The disks of ${host}'s guests are on shared storage: move their configuration to a server that stays and start them there.` : disks === 'local' ? `The disks of ${host}'s guests were only on ${host}: restore the guests from backups on a server that stays, instead of moving their configuration.` : `With ZFS replication, a guest's disks on another server are a replica: move its configuration to the server that has the replica and start it; what changed since the last replication is lost. Guests without a replica come back from backups.`}${ha ? ' Do not move a guest that HA already started.' : ''}`,
    /** Some of its guests were on its own disks. */
    someLost: (host: string) =>
      `Not all of them: what lay on the disks of ${host} itself is out of reach with it. Those named below come from a backup now, or with their disks once ${host} is installed again: a later step brings them back.`,
    restoreEach:
      'restore every guest you need now from a backup, on this server; the others come back with their disks in a later step',
    fromBackup: (guest: string, storage: string, size: string) =>
      `Guest ${guest} was on ${storage}, on its own disks: if you cannot wait, restore it from a backup under a new VM ID${size && `, where ${size} are free`}, and do not move its configuration`,
    noBackup: (guest: string, storage: string) =>
      `Guest ${guest} was on ${storage}, on its own disks, and no backup of it is known: its disks are all there is. Keep them, a later step brings it back`,
    wasOff: (guest: string) => `${guest} was off: leave it off`,
    ranUnknown: 'nobody read whether it ran before the failure: leave it out if it was off',
    guestsList: '# its guests',
    guestsMove: '# one per guest',
    guestsStart: (host: string) => `# on ${host}`,
    cephTitle: (host: string) => `Remove ${host}'s Ceph disks and monitor`,
    cephDetail:
      'Its OSDs are down; Ceph marks them out by itself and makes their copies again on the other servers. Purge them only once Ceph is back to HEALTH_OK. A monitor that ran on it is removed from the monitor map and from ceph.conf.',
    purge: '# for each of its OSDs: out of Ceph, keys and CRUSH map',
    osdOutStuck:
      '# they count no more; the missing copies are made once the new server has its disks',
    monRemove: '# its monitor, if it ran one (ceph mon stat)',
    monConf: (host: string) => `# remove the [mon.${host}] section and its address in mon_host`,
    leaveTitle: (host: string) => `Remove ${host} from the cluster`,
    leaveDetail: (host: string, stays: string) =>
      `On ${stays}: ${host} leaves the cluster while it is off. The configuration of the guests that are still in its folder is copied first, then the folder goes.`,
    keepConfig: '# the configuration of its guests, kept on this server',
    keepLook: (files: string) =>
      `# must show ${files}: if not, stop here. Other guests that are still there come back the same way`,
    keepLookAny: '# whoever is still in its folder is in the copy: compare them',
    quoted: (step: string) => `“${step}”`,
    touched: (change: string, host: string, steps: string) =>
      `“${change}” has already changed ${host}: ${steps}. Look there first, it may be the reason.`,
    asBefore: (change: string, host: string, steps: string) =>
      `“${change}” had already done this on ${host}: ${steps}. Here ${host} is set up as it was before that, so its cables and switch ports have to be as below again; once this repair is finished, those steps are open again.`,
    disksTitle: (host: string) => `Keep the data disks of ${host}`,
    disksDetail:
      'The installation erases the disks it is given, so take the disks below out before it starts and label them.',
    disksData: (storages: string) =>
      `The disks of ${storages}: note the slot of each one and put them back once Proxmox VE is installed.`,
    disksSystem: (storages: string) =>
      `The boot disks hold guests (${storages}): install on new ones, and put the old ones into free slots afterwards. Only if every guest on them is restored from a backup, and looked at, may they be erased.`,
    disksNotRead: 'which disks, nobody has read: look at the machine',
    disksUnknown:
      'Some disks are in use, and nothing that was read tells for what. Take them out as well, and look at them before anybody erases them.',
    disksUnknownList: 'in use, nobody knows for what:',
    disksGuests: (host: string) => `guests of ${host} may be on it`,
    disksNoGuests: 'no guest on it, as read',
    zapStop: 'STOP: this disk is to be kept',
    zapInUse: 'Left as it is: this Ceph uses it already',
    ofThis: 'this Ceph',
    ofOther: 'ANOTHER Ceph: keep it',
    disksForeign:
      'One of its Ceph disks belongs to another Ceph, and may be the only copy of something: keep all of those below until you know which one it is.',
    zapOther:
      'Left as it is: nothing on it belongs to this Ceph. Only go on with it when it is empty',
    zapOdd: (there: number, had: number) =>
      `LOOK FIRST: ${there} disks carry something of Ceph, but this Ceph had only ${had} here. One that is not its own may be the only copy of something: the list above names the “cluster fsid” of each, and ceph fsid that of this cluster`,
    oddNow:
      '# write this down now: a Ceph disk of the dead server that is missing in this list belongs to another Ceph. After the next lines nobody can tell any more',
    oneOdd:
      'one of these belongs to another Ceph; `ceph-volume lvm list` on the server tells which:',
    oddToo: (there: number, had: number, disks: string) =>
      `One more to keep until you know it: ${there} disks carry something of Ceph, and this Ceph had ${had} here. Use none of these for the system: ${disks}.`,
    zapList: '# the disks that still carry an old OSD: only these',
    zapGuess: 'by their size and number these were, compare them with the list:',
    newBoot: (size: string) =>
      `New disk for the system${size ? `, at least ${size}` : ''}: guests are on the old boot disks, and those are kept`,
    needsBoot: (n: number) =>
      `Have ${n === 1 ? 'a new disk' : `${n} new disks`} for the system ready before you begin: guests are on the old boot disks, and they are kept.`,
    bootWere: (host: string) => `The boot disks of ${host}, as last read; a new one has others:`,
    bootNew: (host: string) =>
      `New disks: what is on the old boot disks of ${host} is to be kept. Take the old ones out first.`,
    bootNot: 'NEVER these, what is on them would be gone:',
    zapNever: 'NEVER these, what is on them would be gone:',
    keptMaybe: 'boot disk, guests may be on it',
    notInUse:
      'Those that run in this Ceph by now are not meant, leave them in: the command below says for each one which Ceph it belongs to.',
    oneOf: (disks: string) => `and the one of another Ceph, one of ${disks}`,
    lastTitle: (host: string) => `Decide about the disks of ${host} that nobody knows`,
    lastDetail:
      'Before the old server was replaced they were in use, and no read told for what. Look at them on another computer before they are erased or used again: what is on them is there only once.',
    keptUnknown: 'in use, nobody knows for what',
    serial: (n: string) => `serial number ${n}`,
    bySerial: 'Go by the serial numbers, as the new disks can get the same short names',
    systemNew: (never: string) =>
      `The system goes onto new disks${never ? `, never onto one of these: ${never}` : ''}.`,
    systemAsBefore: (boot: string, never: string) =>
      `The system goes onto the boot disks as before${boot ? ` (${boot})` : ''}${never ? `, never onto one of these: ${never}` : ''}.`,
    zap: '# once for each of them: wipes it, the copies are on the other servers',
    backTitle: (host: string) => `Bring back what was only on ${host}`,
    backPools:
      'With the old disks in again: no guest was on them at the last read, so only the pools come back. If one cannot be imported, only what a backup holds is left.',
    backDetail:
      'With the old disks in again: the pools first, then the configuration of the guests that was kept, then the guests. Leave out whoever was restored from a backup meanwhile. If a pool cannot be imported, only the backup is left.',
    importList:
      '# this line alone first: it lists the pools on the disks that are in again, each with its number (id)',
    importPool: '# -f, as it was last used by the old installation',
    importOther: (storage: string) =>
      `# ${storage}: its disks are there again; LVM shows up by itself, a directory needs its mount point`,
    importSystem: '# the pool of the old boot disks, under another name',
    exportSystem:
      '# take the old boot disks out and keep them until every guest that was on them has a backup you have looked at',
    storageActive: '# must say active',
    homeWatched: 'under HA: only those that no rule has brought back by itself',
    homeTitle: (host: string) => `Move the guests back to ${host}`,
    homeDetail: (host: string) =>
      `Those that were started elsewhere, once ${host} is healthy again. HA moves its own guests by itself where a rule says so. A VM moves while it runs, a container restarts.`,
    delnode: '# it is off',
    leftovers: '# its folder; only with the copy above',
    updatecerts: '# the new host key of the reinstalled server, for every server',
  },
  upgrade: {
    meshTitle: 'Get the full mesh ready for Proxmox VE 9',
    meshDetail:
      'The mesh was set up by hand with FRR. Two things in it stop working with Proxmox VE 9: the first change to the SDN switches the routing off, and the old line that restarts FRR blocks the start of the server. Both are set right here, before the first server restarts.',
    meshDaemon: '# stays on, whatever the SDN writes',
    meshBoot: '# restarts FRR only while it runs',
    meshCheck: '# the changed line, if there was one, and the new file',
    linksBefore: '# names and MAC addresses of the network cards',
    linksAfter:
      '# only the state may differ: if a card has another name, put that into /etc/network/interfaces',
    console: '# with the console open (IPMI): a network card can get another name',
    cephNoout: '# only the warning about noout is left, until after the last server',
    readyTitle: 'Get every server ready for Proxmox VE 9',
    readyDetail:
      'Each server needs Proxmox VE 8.4.1 or later, room on its root disk and a clean report from the checker; with Ceph, Ceph 19 Squid. Work in tmux over SSH or on the console (IPMI), never in the shell of the web interface. Have a tested backup of every guest. Fix what the checker reports and run it again until it reports no failures.',
    everyServer: '# on every server:',
    minVersion: '# at least 8.4.1',
    cephVersion: '# 19.x (squid); 18 (reef): the next step first',
    space: '# at least 5 GB free, better 10 GB',
    check: '# until it reports no failures',
    cephTitle: 'Ceph on Squid before Proxmox VE 9',
    cephDetail:
      'Proxmox VE 9 needs Ceph 19 Squid. A cluster StrataProx planned runs Squid already; skip this step when ceph --version says 19. Otherwise upgrade Ceph first, by the guide “Ceph Reef to Squid”: all packages, then the monitors, the managers and the OSDs restarted in turn.',
    cephOnlyReef: '# only if ceph --version says 18 (reef)',
    once: '# once, on any server',
    monitors: '# monitors, one server after the other, until ceph -s is fine:',
    monRelease: '# min_mon_release 19 (squid)',
    managers: '# managers, on every server:',
    osds: '# OSDs, one server after the other, until ceph -s is fine:',
    requireRelease: '# once every OSD runs 19.2',
    cephfs: '# with CephFS: the guide’s steps for the metadata servers here',
    serverTitle: (host: string) => `Upgrade ${host} to Proxmox VE 9`,
    serverDetail: (host: string, cluster: boolean) =>
      `${cluster ? `One server at a time: start on ${host} only when the server before it is back, in the cluster and healthy. Its guests move to the others first; moving from 8 to 9 always works, back from 9 to 8 is not supported. ` : ''}Switch the repositories to Debian 13 (trixie) with the files below, upgrade and reboot. Answers to the questions apt asks: keep /etc/issue and /etc/default/grub when unsure; take the new lvm.conf, sshd_config and chrony.conf if you never changed them.`,
    maintenance: '# its HA guests move away',
    migrate: '# migrate its other guests: Bulk migrate in the GUI, or qm migrate <VMID> <target>',
    noout: '# once, before the first server: no rebalancing while servers reboot',
    writeFiles: '# write the repository files below, then:',
    oldLists: '# the Proxmox VE 8 repository files',
    policy: '# no errors, only trixie',
    grub: '# UEFI with GRUB only',
    prompts: '# answers: see above',
    recheck: '# again, after the upgrade',
    afterReboot: '# when it is back:',
    nine: '# 9.x',
    afterTitle: 'After the last server',
    afterDetail: (ceph: boolean, ha: boolean) =>
      `Every server runs Proxmox VE 9: run the checker once more on each.${ceph ? ' Let Ceph rebalance again. A HEALTH_ERR about insecure key types can appear after the first monitor restarted; the guide explains it and moving the keys once every server runs 9.' : ''}${ha ? ' HA groups become HA rules by themselves once every server runs 9; check they are there.' : ''} Reload the web interface without cache (Cmd+Alt+R or Ctrl+Shift+R).`,
    everyServerClean: '# on every server: no failures',
    unsetNoout: '# rebalancing allowed again',
    insecureKeys: '# HEALTH_OK (or the insecure keys warning, see above)',
    haRules: '# on the server running the HA manager: groups moved to rules, no errors',
    modernize: '# optional: the remaining .list files in the new format',
    pbsTitle: 'Upgrade Proxmox Backup Server 3 to 4',
    pbsDetail:
      'On the backup server, in its own maintenance window and by the guide “Upgrade from 3 to 4”: version 3.4.2 or later, a clean checker report, a copy of its configuration and 10 GB free. The datastore is read-only meanwhile, so backups pause.',
    pbsMin: '# at least 3.4.2',
    pbsConfig: '# a copy of its configuration',
    pbsSpace: '# at least 10 GB free',
    readOnly: '# backups pause, restores still work',
    writeFilesPbs: '# write the repository file below, remove the old PBS line (.list), then:',
    running: '# active (running)',
  },
  settings: {
    everyServer: {
      title: (title: string) => `${title} (every server)`,
      detail: (detail: string) => `On every server, one after the other. ${detail}`,
    },
    toEnterprise:
      'In the GUI under Server → Updates → Repositories, enable the enterprise repositories and disable the no-subscription ones, also for Ceph if it is used.',
    toNoSubscription:
      'In the GUI under Server → Updates → Repositories, check that only the no-subscription repositories are enabled.',
    onEvery: '# on every server',
    sshOff: {
      title: 'Allow SSH with passwords again',
      detail: 'The setting of Proxmox VE comes back: root can sign in over SSH with a password.',
    },
    syslogOff: {
      title: 'Stop sending the logs',
      detail: 'From now on the logs are only on the servers themselves.',
    },
    acmeOff: {
      title: 'Stop the Let’s Encrypt renewal',
      detail: 'Otherwise the next renewal would put the old certificate back.',
    },
    certificateOff: {
      title: 'Back to the certificate of Proxmox VE',
      detail: 'The web interface uses its own certificate again, and browsers warn about it.',
    },
    haOff: {
      title: 'Switch off high availability',
      detail:
        'The guests leave HA management and keep running; after a server failure nobody restarts them elsewhere. HA rules or groups that are left over can be deleted in the GUI (Datacenter → HA).',
      list: '# lists the guests under HA',
      remove: '# once per guest; it keeps running',
      policy: '# /etc/pve/datacenter.cfg: remove the line "ha: shutdown_policy=migrate"',
    },
    timeCheck: '# after a minute: the one with * is the one in use',
    timeOff: {
      pbs: 'The backup server keeps asking the old ones: take them out of /etc/chrony/sources.d there as well, and run chronyc reload sources.',
      title: 'Back to the time servers of Debian',
      detail:
        'The servers get the time from the internet again: UDP port 123 has to be open for them on the way out.',
    },
    lldpOff: {
      title: 'Remove lldpd',
      detail:
        'The servers no longer tell the switches who they are, and the cabling is not checked any more.',
    },
    gpuOff: {
      title: (hosts: string | null) =>
        hosts ? `Undo GPU passthrough on ${hosts}` : 'Undo GPU passthrough (every server)',
      detail:
        'First remove the passed-through devices from the guests (Hardware → PCI Device). Then one server at a time, with its guests moved away.',
      reboot: '# one server at a time, guests moved away first',
    },
    nestedOff: {
      title: 'Undo nested virtualization',
      detail:
        'Give the guests a general CPU type again instead of "host", so they can move between servers with different CPUs. It takes effect once the guest was shut down and started.',
      each: '# per guest that uses the type "host"',
    },
    managerOff: {
      title: 'Take the cluster out of the Datacenter Manager',
      detail:
        'First remove the cluster there under Remotes, so that it no longer asks. Then delete the token it made here: whoever has it could still manage the servers.',
      list: '# shows the tokens; the one of the Datacenter Manager is usually called pdm-…',
      token: '# with the name from the list',
    },
    monitoringOff: {
      title: 'Remove the old way of monitoring',
      detail:
        'Only once the new one shows figures, if there is one. The history on the monitoring server stays.',
    },
    upsRoomOff: {
      title: (hosts: string) => `Stop the shutdown by the UPS on ${hosts}`,
      detail: (hosts: string) =>
        `No UPS is planned there any more. Afterwards a longer power failure stops ${hosts} hard.`,
      on: (hosts: string) => `# on ${hosts}`,
    },
    upsOff: {
      title: 'Stop the shutdown by the UPS',
      detail: 'On every server. Afterwards a longer power failure stops the servers hard.',
    },
    alertsOff: {
      title: 'Remove the notification target',
      detail:
        'The rules go first, then the target they point to. Afterwards nobody hears about a failed backup or a fenced server unless the built-in mail target reaches someone.',
    },
    alertsFewer: {
      title: 'Remove a notification target',
      detail:
        'The rules go on to the targets that stay, then the one that is no longer planned is removed.',
    },
    maintenanceNet: {
      title: 'Move the remote maintenance, one device at a time',
      detail:
        'The servers and their VMs go on running through all of it. In this order nobody locks themselves out:\n1. The new VLAN is on the switches, and the router knows the network (the steps about the network, before this one).\n2. Sign in to the controller of one server at its old address, and look whether its console opens: then there is a way back.\n3. Enter its new address, netmask and gateway there, and save. The page no longer answers: that is right.\n4. On the switch, put the port of this controller into the new VLAN, untagged.\n5. Open the controller at its new address, and its console. Only then the next server.\n6. The switches come last, one by one, with somebody on site or a serial cable at hand: give the switch its new address beside the old one, sign in there, and only then take the old one away and save.',
    },
    cephAlertsOff: {
      title: 'Switch off the Ceph e-mail alerts',
      detail: "Ceph's own e-mails need the SMTP server, which the target no longer uses.",
    },
    pbsNamespace: {
      title: (space: string) => `Send the backups to the namespace ${space}`,
      titleOff: 'Send the backups to the datastore itself',
      detail:
        'The backups made so far stay where they are, and new ones go to the new place. The first one of each guest reads everything, but takes little more space, as the datastore keeps the same data only once. In the list of backups, Proxmox VE then only shows the new place: to restore an older one, look at it in the web interface of the backup server, or set the old place again for a moment. Once no old backup is needed any more, delete them there.',
      onPbs: '# on the backup server',
      onPve: '# on one server of the cluster',
      status: '# has to say “active”',
      runNow: '# then Datacenter → Backup → Run now, and look whether it ends well',
    },
    pbsOff: {
      title: 'Take the Proxmox Backup Server out of use',
      detail:
        'Only once the new backups work and were restored as a test. The job and the storage entry go; the backups stay on the backup server. Keep it until the last backup you may need has expired.',
      list: '# lists the jobs with their ID',
      storage: '# removes only the entry, not the backups',
    },
    storageJobsOff: {
      title: (ids: string) => `Stop the backups to ${ids}`,
      detail:
        'Only once the new backups work and were restored as a test. The jobs go; the backups on the storage stay until you delete them.',
    },
    veeamOff: {
      title: 'Take Veeam out of use',
      detail:
        'Only once the new backups work and were restored as a test. Disable the jobs in the Veeam console, remove the Proxmox VE servers and their workers there, and keep the repository until the last backup you may need has expired.',
    },
    otherBackupOff: {
      title: (name: string) => `Take ${name || 'the backup solution so far'} out of use`,
      detail:
        'Only once the new backups work and were restored as a test. Stop its jobs, remove its access to the servers and its agents in the guests, and keep its storage until the last backup you may need has expired.',
    },
    offsiteOff: {
      title: 'Stop the offsite copy',
      detail:
        'No new copies leave the building: a fire or ransomware then hits the only backups. The copies that exist stay until you delete them. With Veeam, disable the backup copy job in its console.',
      onOffsite: '# on the offsite backup server:',
      onPrimary: '# on the backup server here:',
    },
    encryptionOff: {
      title: 'Switch off backup encryption',
      detail:
        'New backups are written unencrypted, and the first one transfers everything again. Keep the key: without it the backups made so far cannot be restored.',
      copy: '# keep it outside the cluster too',
    },
  },
  update: {
    jobId: '# the ID of the job that is there',
    allGroups: '# replaces all groups of the user: name others they are in as well, with commas',
    userGone: '# no longer planned; without the account, nobody signs in with it any more',
    jobGone: '# no longer planned; its backups stay',
    whole: (detail: string) =>
      `Others have set this cluster up, and nobody has read whether it has this already. So the step is listed whole: it makes what is missing and can run again where it is there. The step as planned: ${detail}`,
    haPick:
      'nobody has chosen any: these run now and can move. Which ones HA watches you choose on the page of each VM: “Restart on another server if one fails (HA)”',
    messages:
      'Run this on any one server. It makes the target and the rules that are missing, sets those that are there to what you entered, and sends a test message. Put in the password or token yourself; it is kept on the servers only. Then look whether the message has arrived.',
    groupThere: '# says that it exists where it does: then go on',
    keepKey: '# only if the backups are encrypted: removing the entry deletes the key',
    storageStays: '# the address of an entry cannot be changed; the backups stay on the server',
    keyBack: '# only if the backups are encrypted',
    title: (title: string) => `Update: ${title}`,
    job: 'Change the backup job',
    detail: (detail: string) =>
      `This step is different in the target. Only the difference is listed: the lines to run now, and the lines no longer planned as comments; a file is shown whole. Objects that exist already are changed (pvesh set, or in the GUI), not created a second time. The step as planned: ${detail}`,
    removed: (line: string) => `# no longer planned: ${line}`,
  },
  interruption: {
    title: 'Interruption:',
    none: 'none. No guest stops or loses its network.',
    byHand:
      'not known. StrataProx does not plan a part of this change, see below: what stands still depends on how you do it.',
    guestNetwork:
      'each guest loses its network for a few seconds when it is moved to its new network, one at a time.',
    reload:
      'each server loses its network for a few seconds, one after the other. Guests stay where they are; plan it outside of working hours.',
    servers:
      'one server after the other is away, about 30 minutes each. VMs move to the others first and keep running; containers restart when they move. What only one server can run stands still meanwhile.',
    leaves:
      'the server that leaves is away for good, the others run on. VMs move to them first and keep running; containers restart when they move.',
    repair: 'only what is replaced is away. The steps below bring it back and touch nothing else.',
    repairMore:
      'what is replaced is away. This plan holds more than the repair: the design was edited meanwhile, and those steps touch other servers, too.',
    slower:
      'none, but no reason to be careless: guests run on more slowly while the data is copied to other disks, and until the last copy is made one more failure can cost data.',
    restarts: (n: number) =>
      n === 1
        ? '1 VM has to be shut down and started again.'
        : `${n} VMs have to be shut down and started again.`,
    slowerToo:
      'Guests also run on more slowly while the data is copied to other disks, and until the last copy is made one more failure can cost data.',
    guestEdits:
      'VMs were edited, too. Many a setting, such as cores, RAM or the kind of a disk, counts only once the VM was shut down and started again.',
    vms: (names: string) => `VMs it concerns: ${names}.`,
  },
  prune: {
    list: '# the rules of the backup server today, and what they are called',
    onlyMore: '# only if the rule there keeps no more than this: a shorter one deletes backups',
    onPurpose: '# only if you want to delete older backups for good:',
    unknown:
      'How long the backup server keeps backups today was not read. Look at its rule first: one that keeps less deletes backups the same night.',
    keepsAll: (host: string, wanted: string) =>
      `${host} deletes no backup today. The design keeps ${wanted}: with that rule, everything older is deleted. So the command is a comment; run it only if you want that.`,
    several: (host: string, n: number) =>
      `${host} has ${n} rules for this datastore, or one for a part of it. Change the right one, and none to less than it keeps now without meaning to: that deletes backups.`,
    today: (host: string, now: string, then: string) =>
      `Today ${host} keeps ${now}. Afterwards ${then}.`,
    less: (wanted: string) =>
      `The design keeps less in places (${wanted}). So that no backup is deleted unasked, the larger number stays; the shorter rule is there as a comment.`,
    jobsToo: (keep: string) =>
      `Proxmox VE deletes too: its backup jobs keep ${keep}, and what they delete is gone, whatever the backup server would keep. To go back further, change the retention of those jobs as well (Datacenter → Backup → Edit → Retention).`,
  },
  storage: {
    cls: {
      settings: 'Settings only',
      rewrite: 'Data rewritten',
      move: 'Data moved',
    } satisfies Record<StorageClass, string>,
    clsHint: {
      settings: 'Nothing moves: the guests keep running on the storage they use.',
      rewrite:
        'The data stays in its storage: Ceph adds, deletes or moves copies, or ZFS writes a new disk full. While it copies, the guests are slower.',
      move: 'Guest disks move to other storage, one guest at a time, the old copy kept until the guest is checked.',
    } satisfies Record<StorageClass, string>,
    planned: 'Planned below.',
    describe: (c: StorageChange, primary: Record<string, string>) => {
      const proto = {
        iscsi: 'iSCSI',
        fc: 'Fibre Channel',
        sas: 'SAS',
        'nvme-tcp': 'NVMe/TCP',
        'nvme-roce': 'NVMe/RoCE',
        'nvme-fc': 'NVMe/FC',
        nfs: 'NFS',
        smb: 'SMB',
      } as Record<string, string>;
      switch (c.area) {
        case 'primary':
          return `Storage of new VMs: ${primary[c.from]} → ${primary[c.to]}`;
        case 'blockProtocol':
        case 'fileProtocol':
          return `Protocol: ${proto[c.from]} → ${proto[c.to]}`;
        case 'multipath':
          return `Paths to the SAN: ${c.from} → ${c.to}`;
        case 'replicas':
          return `Ceph copies of every object: ${c.from} → ${c.to}`;
        case 'osds':
          return `OSDs on ${c.hosts.join(', ')}`;
        case 'mirror':
          return c.to === 'metro'
            ? 'SAN: one array → mirrored pair'
            : 'SAN: mirrored pair → one array';
        case 'extra':
          return `${c.op === 'add' ? 'Storage added' : 'Storage removed'}: ${c.id} (${kindName(c.kind, primary)})`;
        case 'extraContent':
          return `${c.id} holds: ${contentNames(c.from)} → ${contentNames(c.to)}`;
        case 'copies':
          return c.on
            ? 'ZFS: the VMs are copied to another server'
            : 'ZFS: the VMs are no longer copied to another server';
        case 'mark':
          return `New VMs go on: ${c.from} → ${c.to}`;
        case 'grow':
          return `Larger disks in ${c.id}: ${c.disks} × ${c.from} TB → ${c.disks} × ${c.to} TB`;
        case 'spread':
          return `${c.id} on ${c.hosts.join(', ')} as well`;
        case 'extraPaths':
          return `Paths to ${c.id}: ${c.from} → ${c.to}`;
      }
    },
    space: (s: SpaceCheck, tb: (n: number) => string) =>
      s.state === 'unknown'
        ? s.reason === 'noData'
          ? 'Space: unknown. Enter the data the guests hold (Storage step, planned data) to check it.'
          : 'Space: not checked. The capacity of the new storage is not in the plan; check that it holds the guests.'
        : s.state === 'ok'
          ? `Space: fits. ${tb(s.dataTb)} of data, up to ${tb(s.safeTb)} keeps enough reserve.`
          : `Space: does not fit. ${tb(s.dataTb)} of data, but only up to ${tb(s.safeTb)} keeps enough reserve${s.full ? ', and Ceph stops writing above 95 %' : ''}. Plan more space before you start.`,
  },
  mirror: {
    onHost: (host: string) => `# on ${host}, one server at a time:`,
    existing:
      'The LUN or namespace the guests use now becomes the mirrored one: the arrays copy it to the second array while the guests keep running. Wait until the first copy is complete before any server connects to the second array.',
    pathsTitle: 'Connect every server to the second array',
    pathsDetail:
      'One server at a time: its paths to the second array join the same device, so the guests notice nothing. Check the path count before the next server.',
    zoneFirst: 'First zone every server’s ports to the second array’s ports, on both fabrics.',
    rescan: '# finds the new paths',
    pathsBoth: (paths: number) => `# ${paths * 2} paths per LUN: ${paths} to each array`,
    pathsOne: (paths: number) => `# ${paths} paths per LUN, all to array A`,
    preferATitle: 'Move all I/O to array A',
    preferADetail:
      'On the arrays: set every server to prefer array A, so the paths to array B carry nothing. Check it on each server before any path is removed.',
    optimizedA: '# only the paths to array A “optimized”',
    activeA: '# the active group: the paths to array A',
    unpathsTitle: 'Remove the paths to array B',
    unpathsDetail:
      'First unmap the LUN or namespace from every server on array B. Then on each server remove the paths that are left over, so no dead paths remain.',
    failedPaths: '# the paths to array B now show as failed',
    perPath: '# once for each of them',
    arrayB: '# the controllers of array B',
    perController: '# once for each of them',
    discovery: '# its discovery entries (TCP, RoCE)',
    splitTitle: 'Split the mirror pair on the arrays',
    splitDetail:
      'On the arrays: end the mirror pair, so array A holds the LUN alone, and remove the witness for it. The copy on array B is no longer used; delete it once you no longer need it.',
  },
  sites: {
    moveTitle: (host: string, letter: string) => `Move ${host} to room ${letter}`,
    moveDetail: (ha: boolean) =>
      `One server at a time, and only while the cluster is healthy: its guests move away first, then it is shut down, moved, cabled to the same switch ports in its new room, and started. ${ha ? 'Maintenance mode lets HA move the guests and keeps them away until the server is back.' : 'Without HA, migrate its guests yourself.'} Wait for quorum before the next server.`,
    maintenance: '# its guests move to the others',
    empty: (host: string) => `# ${host} in maintenance, no guests left`,
    latencyFirst:
      'Corosync needs LAN latency on every link between the rooms: keep the round trip well below 5 ms, ideally under 2 ms, with no loss. Test it on every Corosync link before the first server moves.',
    latencyMoved: (host: string, more: boolean) =>
      `Corosync needs LAN latency on every link between the rooms: keep the round trip well below 5 ms, ideally under 2 ms, with no loss. ${host} is the first one there, so now it can be measured. If it is slower, bring ${host} back${more ? ' before the next server moves' : ''}.`,
    migrate: (host: string) =>
      `# move every guest off ${host}: qm migrate <VMID> <target> --online, containers with pct migrate <CTID> <target> --restart`,
    shutdown: (host: string, letter: string) =>
      `# on ${host}; then move it to room ${letter} and start it`,
    back: (host: string) => `# ${host} back, Quorate: Yes`,
  },
  addresses: {
    restart: '# the cluster names this server by its new address from now on',
    hosts: '# write the new /etc/hosts (below)',
    updatecerts: '# its certificate and host key for the new address, on every server',
    detail: (host: string) =>
      `The management address of ${host} changes: the SSH session ends at the reload, so continue on the console or connect to the new address. Every server needs the new /etc/hosts.`,
  },
  migrationNetwork: {
    title: 'Tell the cluster which network guests move over',
    newOne:
      'Only once every server has its address in the new network. Until then migration and ZFS replication still name the old one and can fail, so move no guest meanwhile.',
    management:
      'Before the first server loses its address in the old network. Without this entry, migration and ZFS replication use the management network.',
    check: '# no line “migration:” = the management network',
  },
  meshOff: {
    title: 'Switch off the routing of the full mesh',
    detailFabric:
      'Nothing uses the mesh between the servers any more. Its SDN fabric goes, once for the whole cluster; the cables can come out after the next steps.',
    detailFrr:
      'Nothing uses the mesh between the servers any more. FRR goes off on every server; the cables can come out after the next steps.',
    fabric: '# Datacenter → SDN → Fabrics: delete the fabric “mesh”, then SDN → Apply',
    everyServer: '# on every server',
  },
  corosync: {
    whyCorosync: 'The Corosync links change.',
    whyNetwork: 'Every server loads its network anew.',
    whyLonely:
      'With one of two servers off, the other one has no majority. HA would restart it, too, with every guest on it.',
    whileOff: (other: string, host: string) => `# on ${other}, as soon as ${host} is off:`,
    alone: (host: string) =>
      `# ${host} is off, and one of two has no majority; back to normal by itself once ${host} is back`,
    haOffTitle: 'Pause HA',
    haOffDetail:
      'A server that loses quorum while HA is active restarts itself (fencing) after about a minute. Stopping the HA services on every server disarms this; the guests keep running, but nothing is restarted elsewhere until HA runs again.',
    everyServerFirst: '# on every server first:',
    thenEveryServer: '# then on every server:',
    haOnTitle: 'Start HA again',
    haOnDetail: 'Once every link is connected and the cluster has its majority.',
    confTitle: 'Change the Corosync links in corosync.conf',
    confDetail:
      'The documented way: a copy is edited, its config_version raised by one, and moved into place in one go; Corosync takes the new file on every server. One link keeps its addresses throughout, so the cluster stays quorate.',
    edit: '# in the nodelist, per server:',
    nodeLine: (host: string, l0: string, l1: string | null) =>
      `#   ${host}: ring0_addr: ${l0}${l1 ? `, ring1_addr: ${l1}` : ''}`,
    addInterface: '#   totem: add interface { linknumber: 1 }',
    removeInterface: '#   totem: remove interface { linknumber: 1 }, and every ring1_addr',
    version: '#   totem: config_version one higher than now',
    links: '# on every server: each link connected to every other server',
  },
  ports: {
    together:
      '# the switch side, in the same window (console open: the server is cut off until both match):',
    line: (
      sw: string,
      port: string,
      lag: string | null,
      untagged: string | null,
      tagged: string,
      mtu: number,
    ) =>
      `#   switch ${sw}, ${port}: ${lag ? `in ${lag} (LACP)` : 'no LAG'}, ${untagged === null ? 'no untagged VLAN' : untagged === 'native' ? 'untagged, VLAN without a number' : `untagged VLAN ${untagged}`}${tagged ? `, tagged ${tagged}` : ''}${mtu !== 1500 ? `, MTU ${mtu}` : ''}`,
    unused: (sw: string, port: string) => `#   switch ${sw}, ${port}: no longer used`,
    bondCheck: (mode: string, members: number) =>
      `# Bonding Mode: ${mode}; ${members} members, each MII Status: up`,
    detail: (host: string) =>
      `Its ports change too: change the switch ports listed in the step right before ${host} reloads, since the two sides only work once they match. If the timer puts the old file back, put the switch ports back as well.`,
  },
  mtu: {
    switchTitle: 'Allow jumbo frames on the switch ports',
    switchDetail:
      'Before any server uses MTU 9000: set the MTU of these ports to the switch maximum (often 9216), on both switches; for an LACP bond on its port-channel. A switch port with a larger MTU than its server harms nothing.',
    switchLine: (sw: string, port: string, bond: string, host: string) =>
      `# switch ${sw}, ${port}${bond ? ` (${bond})` : ''} to ${host}: MTU 9216 (or the switch maximum)`,
    checkTitle: (mtu: number) => `Check MTU ${mtu} end to end`,
    checkDetail: (mtu: number, size: number) =>
      `Once every server has its new network: from each server, a ping of ${size} bytes (MTU ${mtu} less 28 bytes of headers) that must not be fragmented, to every other server on each network that changes. Every ping must answer.${mtu > 1500 ? ' “Message too long” or no answer means a server or switch port still has the old MTU.' : ''}`,
  },
  cables: {
    addTitle: 'New cables, and where each one goes',
    addDetail:
      'This is the list for the steps below: each cable goes in together with its device or network card, not before. Tick it once you have the cables at hand. The ports of a switch are only named where the design knows them.',
    access: (vlan: number, mtu: number) =>
      `untagged VLAN ${vlan}${mtu > 1500 ? `, MTU ${mtu}` : ''}`,
    trunk: (
      lag: string | null,
      untagged: number | 'native' | null,
      tagged: readonly number[],
      mtu: number,
    ) =>
      [
        lag && `LACP ${lag}`,
        typeof untagged === 'number' && `untagged VLAN ${untagged}`,
        untagged === 'native' && 'untagged, VLAN without a number',
        tagged.length > 0 && `tagged ${tagged.join(', ')}`,
        mtu > 1500 && `MTU ${mtu}`,
      ]
        .filter(Boolean)
        .join(', '),
    lagFirst:
      'Several cables between two switches need their LAG on both sides before the second one is plugged in: without it they are a loop.',
    moveTitle: 'Move cables to another port',
    moveDetail:
      'One at a time. Give the new port its VLANs first, as in the port plan; a server with a bond stays reachable over its other cable meanwhile.',
    moveLine: (sw: string, from: string, at: string, to: string) =>
      `# ${sw}: ${to} from port ${from} to port ${at}`,
    place: (device: string, port: string) => (port ? `${device}, port ${port}` : device),
    moveAway: (what: string, from: string, to: string) => `# ${what}: from ${from} to ${to}`,
    removeTitle: 'Pull the cables nothing uses any more',
    removeDetail:
      'Last, once the steps before are done. Look at both ends before you pull one: the label counts, not the colour.',
    neverThere: 'at the last read the server had no such port: then there is nothing to pull',
    oldCable: (speed: string) => `the old ${speed} cable; the name is that of before this change`,
    notThat: (port: string) => `leave the new cable in ${port} alone: that one is in use`,
    nowCalled: (port: string) => `this port is called ${port} by now`,
    line: (sw: string, port: string, to: string, old = false) =>
      port
        ? `# ${sw}, port ${port}: ${to}`
        : old
          ? `# ${sw}: ${to}`
          : `# ${sw}, a free port: ${to}`,
  },
  vlans: {
    guestAddTitle: (name: string) => `Use the new network ${name}`,
    guestAddDetail: (vlan: number, subnet: string) =>
      `Nothing changes on the servers: their bridge carries every VLAN already. First give VLAN ${vlan} its gateway on the router or firewall${subnet ? ` (${subnet})` : ''}, and DHCP if guests should get addresses. For a VM that is to move into it, choose the network on its page in StrataProx first: this plan then has the command for it, and the page does not call it different. By hand: Hardware → Network Device → VLAN Tag ${vlan}. Its network is gone for a moment.`,
    guestSet: '# or per guest, on its server:',
    guestCt: '# keep its other values: see pct config <CTID>',
    guestRemoveTitle: (name: string) => `Leave the network ${name}`,
    guestRemoveDetail: (vlan: number) =>
      `No guest may use VLAN ${vlan} any more. The search shows those that still do; give them another network first.`,
    guestFind: '# must print nothing',
    inDesign: (names: string) => `# in StrataProx these are: ${names}`,
    takenTitle: 'These VMs do not keep their network',
    takenDetail:
      'Nobody moves them, but what they are on changes. If that is not what you want, go back to the design. Otherwise tell the people who use them, and do it when they can do without.',
    takenLine: (guest: string, network: string, where: string) =>
      `# ${guest}, on ${network}: ${where} from then on`,
    switchedTitle: 'Put the VMs on the other network',
    switchedDetail:
      'Their bridge has another name now, or they are somewhere else in the design. Until this is done they have no network. The commands keep the MAC address and everything else of the card.',
    switchedWhere: '# on every server; where a VM is not, nothing happens',
    switchedLine: (names: string, from: string, to: string) => `# ${names}: ${from} → ${to}`,
    bridgesTitle: 'Move the guests from the SDN to the bridges',
    bridgesDetail:
      'The servers stay as they are: their bridges carry every VLAN already. Move the network device of each guest from its VNet to the bridge, one guest at a time; its network is gone for a moment. Then the VNets and the zone go.',
    onVnet: (id: string) => `# guests on VNet ${id}`,
    trunkLine: (sw: string, host: string, port: string, bond: string, vlans: string, at = '') =>
      `# switch ${sw}, ${at ? `port ${at}: ` : ''}${port}${bond ? ` (${bond})` : ''} to ${host}: VLAN ${vlans} tagged`,
    targetPorts: 'Port plan of the target',
    switchAddTitle: 'Add the new VLANs on the switch trunks',
    switchAddDetail:
      'Before any server or guest uses a new VLAN, allow it as tagged on every trunk to the servers and between the switches. For an LACP bond, on its port-channel, not on the member ports. The port plan of the target is below; the one under “Prepare” shows the state before this change.',
    switchAddRouter: (at: string) =>
      `The port to the router or firewall needs them as well, or nothing in them gets out of the building${at ? `: ${at}` : ''}. The router itself needs an address in each new network, the gateway of its VMs, and the rules for who may reach what.`,
    portsTitle: 'Set the VLANs of these switch ports',
    portsDetail:
      'As the design has them now. Beside the servers, only what is plugged in there notices it.',
    portLine: (sw: string, port: string, what: string, vlans: string) =>
      `# ${sw}${port ? `, port ${port}` : ''}${what ? ` (${what})` : ''}: ${vlans}`,
    portNone: 'no VLAN set any more',
    switchRemoveTitle: 'Remove the old VLANs from the switch trunks',
    switchRemoveWaits: (hosts: string) =>
      `Not yet: ${hosts} cannot get the new network, as the step for it says, and still uses the old VLANs. Once that step has a file, this one names the ports.`,
    switchRemoveDetail:
      'Last: once no server and no guest uses these VLANs any more, take them off the trunks to the servers.',
    sdnTitle: 'Create the SDN zone and its VNets',
    sdnDetail:
      'Once for the whole cluster, in the shell of any one server (in the web interface: click the server, then “Shell”): the zone, its VNets and subnets, then applied to every server. Then move the network device of each guest from the bridge to its VNet, one guest at a time; its network is gone for a moment.',
    moveGuests:
      '# then, per guest, its network device on the VNet (or in the GUI: Hardware → Network Device):',
    moveGuest: '# add all other options it has (MAC, firewall=1, rate): see qm config <VMID>',
    vnetsTitle: 'Create, change or remove the VNets',
    vnetsDetail:
      'Once for the whole cluster, in the shell of any one server (in the web interface: click the server, then “Shell”), and applied to every server at the end. A VNet is removed only once no guest uses it: the search before it must print nothing.',
    vnetAdd: (id: string) => `# new VNet ${id}:`,
    vnetChange: (id: string) => `# VNet ${id} changes:`,
    subnetChange: (id: string) =>
      `# its subnet or gateway changes too: Datacenter → SDN → VNets → ${id} → Subnets`,
    vnetRemove: (id: string) => `# VNet ${id} goes:`,
    unused: '# must print nothing: no guest uses it any more',
    apply: '# applies it to every server',
    guestsTitle: (tag: number) => `Move the guests off VLAN ${tag}`,
    guestsDetail: (tag: number, next: number | null) =>
      `VLAN ${tag} goes${next ? `; guests get VLAN ${next} instead` : ''}. Find every guest that still uses it and change its network device${next ? ' to the new tag' : ''}, one guest at a time.`,
    onTag: (tag: number) => `# guests on VLAN ${tag}`,
    fixedToo:
      '# a fixed address belongs to the old network: give it one of the new network, in the VM or with pct set <CTID> --net0',
    retag:
      '# per guest; add all other options it has (MAC, firewall=1, rate): see qm config <VMID>',
  },
  network: {
    stays: '# still in use: goes at the end of the change',
    staysDetail:
      'The file still has the old networks in it, as they are in use until later in this change; a step at the end takes them out.',
    lastTitle: (host: string) => `Take the old networks off ${host}`,
    lastDetail: 'Nothing uses the old networks any more, so this is the final file.',
    risk: {
      none: 'No interruption',
      server: 'One server at a time',
      cluster: 'The whole cluster',
    },
    riskHint: {
      none: 'Nothing loses its network.',
      server:
        'Each server loses its network for a moment: one after the other, with console access.',
      cluster: 'Every server takes part, and quorum is at stake: plan a maintenance window.',
    },
    pending:
      'StrataProx does not plan these steps yet (v1.9): do them by hand, one server at a time, with console access and a copy of /etc/network/interfaces.',
    planned: 'Planned below: one step per server, each with a safety net.',
    plannedOnce: 'Planned below, once for the whole cluster.',
    plannedNone: 'Planned below: the switch trunks first, then the guest networks.',
    plannedCluster:
      'Planned below: HA paused, each server behind a safety net, Corosync changed the documented way.',
    zonePending:
      'A change to the SDN zone itself is not planned yet: do it in the GUI (Datacenter → SDN → Zones).',
    stepTitle: (host: string) => `New network on ${host}`,
    stepDetail: (host: string, minutes: number) =>
      `Only once the server before it is back and healthy. Before ${host} reloads its network, a copy of the file is kept and a timer started: if ${host} loses its network, the timer puts the old file back after ${minutes} minutes and ${host} comes back by itself. Once every check passes, stop the timer to keep the new network. If a check fails, do nothing and wait, or put the old network back at once with systemctl start strataprox-netback.service.`,
    console: (host: string) =>
      `# have the console of ${host} open (IPMI), in case its network goes`,
    copy: '# the way back',
    timer: (minutes: number) => `# puts it back in ${minutes} minutes unless stopped`,
    writeFile: '# write the new /etc/network/interfaces (below), then:',
    gateway: '# the gateway answers',
    keep: '# only when every check above passed: keep the new network',
    vmsNow: '# then at once, the VMs of this server; where a VM is not, nothing happens',
    vmsDetail: (names: string) =>
      `Those of these VMs that run here are without a network from the reload until the last commands of this step: ${names}. Go through it without a break.`,
    cardsTitle: (host: string) => `Correct the names of the network cards of ${host}`,
    cards: (host: string, names: string) =>
      `As last read, ${host} has no ${names}: its cards have other names than the design. With this file it would lose its network, so StrataProx gives none. Enter the names it has under Networking → Names of the network ports, or read the servers again if the cards were renamed since.`,
    cardsFew: (host: string, names: string) =>
      `As last read, ${host} has fewer network ports than the design: ${names} is not in it. Order and fit the card first, then read the servers again. Or take these ports out of the design under Networking → Server ports. Until then StrataProx gives no file, as ${host} would lose its network with it.`,
    cardsList: '# the names the cards have',
    minutesLabel: 'Safety net: put the old network back after (minutes)',
    describe: (c: NetworkChange, role: string): string => {
      switch (c.area) {
        case 'vlan':
          return c.op === 'add'
            ? `New VLAN for ${role}`
            : c.op === 'remove'
              ? `VLAN for ${role} removed`
              : `VLAN for ${role}: other tag or subnet`;
        case 'vnet':
          return c.op === 'add'
            ? `New VNet ${c.id}`
            : c.op === 'remove'
              ? `VNet ${c.id} removed`
              : `VNet ${c.id} changed`;
        case 'zone':
          return 'The SDN zone (type, name or EVPN settings)';
        case 'stack':
          return c.to === 'sdn'
            ? 'From Linux bridges to Proxmox SDN'
            : 'From Proxmox SDN to Linux bridges';
        case 'mtu':
          return c.on
            ? 'Jumbo frames (MTU 9000) on the storage networks'
            : 'Back to MTU 1500 on the storage networks';
        case 'ports':
          return 'Network ports, bonds or bond modes';
        case 'bridges':
          return c.vlanAware
            ? 'VM bridges become VLAN-aware'
            : 'VM bridges are no longer VLAN-aware';
        case 'guestVlan':
          return `Network of the guests ${c.name ? `${c.name} (VLAN ${c.vlan})` : `VLAN ${c.vlan}`}: ${c.op === 'add' ? 'new' : c.op === 'remove' ? 'removed' : 'changed'}`;
        case 'portVlans':
          return 'VLANs of other cables or free switch ports';
        case 'serverNet':
          return `Network of the servers ${c.name ? `${c.name} (VLAN ${c.vlan})` : `VLAN ${c.vlan}`}: ${c.op === 'add' ? 'new' : c.op === 'remove' ? 'removed' : 'changed'}`;
        case 'moreBridges':
          return c.what ? `Bridges for VMs: ${c.what}` : 'Further bridges for VMs';
        case 'gateway':
          return 'Default gateway or DNS server';
        case 'addresses':
          return "The servers' management addresses or domain";
        case 'corosync':
          return 'The networks of the Corosync links';
      }
    },
  },
  unplanned: {
    osdEncryption:
      'The encryption of the Ceph disks: an OSD is encrypted when it is created. New OSDs follow the target; existing ones are replaced one at a time, with “Replace a failed disk”, waiting for HEALTH_OK in between.',
    ssdClass:
      'The kind of SSDs: replace the disks one at a time, with “Replace a failed disk”, and wait each time until the data is complete again.',
    bootDisk:
      'The boot disks of the servers: another layout means installing the server again. Do it one server at a time with “Replace a failed server”.',
    oob: 'Out-of-band management (how the BMCs are connected): it is cabling and settings on the BMCs. Change one server at a time, and test its remote console before the next.',
    pbsPlacement:
      'The place of the Proxmox Backup Server: set up the new one next to the old, let it take over the backups with a sync job, then point the storage entry to it.',
    hostUplinks:
      'The cables of the QDevice, the backup server or the storage to the switches: one port or one on each switch. Plug them in and set the bond on the device itself.',
    serverUplinks:
      'The cables of the servers go to other switches. Move one cable at a time and wait until its bond has both links again; set the VLANs on the new port first.',
    switchCount:
      'The number of switches: mount a new one, connect it with the others and give it its VLANs before the first cable moves. One that goes is pulled last.',
    storageAddress:
      'The address of the NAS or SAN: Proxmox VE keeps using the old one. Stop the guests on it, or move them, before its storage entry is created again with the new address.',
    rooms:
      'Switches, storage, the backup server or the QDevice move to another room. Move one device at a time, and only what has a redundant partner while guests run.',
    cephExtra:
      'The copies or disks of Ceph next to the storage of new VMs. StrataProx plans these only while new VMs go on Ceph; watch the free space before you lower or raise them.',
    cephNetwork:
      "The servers' addresses on Ceph's public or cluster network change (another subnet or first host ID): every monitor's address changes with them, which the Ceph documentation treats as a migration of the monitors. StrataProx does not plan it; keep the addresses, or follow the Ceph guide with console access.",
    rename:
      'The server names change: a server in a Proxmox VE cluster cannot be renamed. Keep the names, or replace servers one at a time (Replace a failed server) under the new name.',
    switchVlans:
      'The switches change between VLANs and no VLANs: every network of every server changes at once. Plan it as a new cluster, or keep the switch setting.',
    storageNetwork:
      'The storage network (a separate network, or the full mesh and its routing): it changes the cabling and moves the storage traffic. Not planned by StrataProx; with Ceph it moves the monitors too.',
    storageServers:
      'The servers a local or ZFS storage exists on. StrataProx does not plan it: set up the disks on the new server, add the server to the storage (Datacenter → Storage → Edit → Nodes), and move the guests away before you take one off.',
    extraReplaced:
      'An extra storage keeps its ID but changes its type or protocol: that is another storage under the old name. Remove the old one first (its guests and backups moved away), then add the new one under an ID of its own.',
    localDisks:
      'The local storage of the servers (LVM-thin or a directory, and the disks it is on). StrataProx does not plan rebuilding it: add a new storage, move the guests, then remove the old one.',
    storageRenamed:
      'The name of a storage: Proxmox VE cannot rename one. Add a new storage under the new name, move the guests, then remove the old one; or keep the name it has.',
    zfsDisks:
      'The ZFS pool of the servers (its disks, its layout or where the VMs are). StrataProx does not plan rebuilding a pool. A mirror can grow by further pairs; another layout means a new pool and moving the guests.',
    sanMirror:
      'The mirrored pair changes to another mirroring feature: that means other arrays. Plan it as a new SAN with its own protocol or name, and move the guests to it.',
    clusterName:
      'The cluster name: a Proxmox VE cluster cannot be renamed. Keep the old name, or build a new cluster and move the guests.',
    downgrade:
      'Going back to an older Proxmox VE version is not possible: reinstall the servers instead.',
  },
};

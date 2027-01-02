// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts of the rules in src/engine/rules/live.rules.ts: gaps on the running servers. */
const guests = (n: number) => (n === 1 ? '1 guest' : `${n} guests`);

export const live = {
  /** Note at a guest that does not run. */
  off: 'off',
  'live.guest-backup': {
    label: 'Every guest is in a backup job',
    title: (n: number) => `${guests(n)} without a backup job`,
    detail:
      'No active backup job of Proxmox VE includes them. If one is deleted, encrypted or damaged, only a backup made by hand brings it back, if there is one. Add them to a job, or accept this for guests you can do without.',
  },
  'live.guest-disks': {
    label: 'Backups include all disks',
    title: (n: number) => `Backups leave out disks of ${guests(n)}`,
    detail:
      'The disks listed here are not in the backup: a VM’s disk has its backup option off, and a container’s extra mount point is left out unless it is turned on there. Turn it on, or accept it if the data is kept elsewhere.',
  },
  'live.backup-copy': {
    label: 'Backups do not copy whole containers first',
    title: (n: number) => `Backups of ${guests(n)} copy everything first`,
    detail:
      'These containers are on a storage without container snapshots, such as a directory, a share or plain LVM. Each backup therefore first copies the whole container to /var/tmp on the server (if no other folder is set), which takes time and space and wears out its SSDs. Move the containers to ZFS, LVM-thin or Ceph, or put them into a backup job of their own with the mode “Stop”: it makes no copy, but they are off during their backup.',
  },
  'live.folder-optional': {
    label: 'Containers do not start without their folders',
    title: (n: number) => `${guests(n)} would start without ${n === 1 ? 'its' : 'their'} folders`,
    detail:
      'These folders of the server are mounted with the option “optional”. If one is missing at the start, for example because a pool or share is not mounted, the container starts anyway and writes to its own disk. The data then lies in two places and the disk can fill up. Remove “optional” from the line in the container’s configuration, so that it stays off instead.',
  },
  'live.folder-pool': {
    label: 'No container sees a whole ZFS pool',
    title: (n: number) => `${guests(n)} with a whole ZFS pool mounted`,
    detail:
      'A mistake or a break-in in the container reaches everything on the pool that its user may read or change, also the data of other guests. Mount only the folders it needs.',
  },
  'live.folder-backup': {
    label: 'No data outside the backups of Proxmox VE',
    title: 'Data without a known backup',
    folder: 'folder mounted in a container',
    poolWorn: (disks: string) =>
      `ZFS pool that is no storage in Proxmox VE, and it lies on disks that fail or are nearly worn out (${disks}): save this data first`,
    pool: 'ZFS pool that is no storage in Proxmox VE',
    detail:
      'The backup jobs leave these out. Copying them to another server protects against its failure, but a deleted or encrypted file is gone there too unless older snapshots are kept. Back them up separately: “zfs list -r” with the name of the pool tells what is in it, and “rsync -a” copies a folder to another server or NAS. If that happens already, accept this.',
  },
  'live.raid': {
    label: 'ZFS and Ceph get each disk itself',
    title: (n: number) =>
      n === 1
        ? 'A RAID controller stands between the disks and ZFS or Ceph'
        : `RAID controllers stand between the disks and ZFS or Ceph on ${n} servers`,
    detail:
      'These disks are bundles a RAID controller made of real ones. ZFS and Ceph need every disk itself: otherwise they do not see one that fails, and cannot repair what it got wrong. Switch the controller to HBA mode in the setup of the server (F2, F9 or Ctrl+R while it starts; also called IT mode, JBOD or non-RAID). That erases these disks. Then read the server again. If the controller has no such mode, it needs another card.',
  },
  'live.raidz1-large': {
    label: 'ZFS pools with large disks survive a second failure',
    title: 'RAIDZ1 with very large disks',
    detail:
      'One disk may fail. A new one of this size is only filled after a day or more, and all the others are read from end to end for it. If a second one fails in that time, the whole pool is lost. Keep a copy on another server and a spare disk at hand; RAIDZ2 is the better layout when you set the pool up again. An existing pool cannot be changed to it.',
  },
  'live.backup-server': {
    label: 'The backup server is not among the guests',
    title: 'The backup server runs in the cluster it backs up',
    maybe: 'Does the backup server run in the cluster it backs up?',
    is: (name: string) => `It is the guest ${name}.`,
    mayBe: (name: string) => `The name of ${name} suggests it.`,
    detail:
      'If the cluster or its storage is lost, the backups can go with it, and they cannot be restored before the backup server is back. Run it on separate hardware, or copy the backups to a second one elsewhere. In the Backup step you can enter where it runs.',
    itself: 'A backup job includes it too: it backs itself up, which is no help if it is lost.',
  },
  'live.old-copy': {
    label: 'No old copies of running guests',
    title: (n: number) =>
      `${guests(n)} ${n === 1 ? 'looks like an old copy' : 'look like old copies'}`,
    note: (id: number, starts: boolean) => `as ${id}${starts ? ', starts by itself' : ''}`,
    detail:
      'They are off, but have the same name or IP address as a running guest. If both run, they disturb each other in the network, and with shared folders both write to the same files. Turn off “Start at boot” for them, and delete them once you no longer need them.',
  },
  'live.snapshots': {
    label: 'No forgotten snapshots',
    title: (n: number) => `Old snapshots on ${guests(n)}`,
    detail:
      'These have snapshots older than 30 days. A snapshot is no backup: it lies on the same storage, keeps growing with every change and can fill it or slow the guest down. Delete those you no longer need.',
  },
  'live.corosync-link': {
    label: 'Both Corosync links are set up on the servers',
    title: 'Corosync has only one link',
    detail:
      'If that network fails or is overloaded, the servers lose each other: the cluster can no longer be changed, and with HA the servers restart. Add a second link on another network, best on ports and switches of its own.',
  },
  'live.single-port': {
    label: 'The servers have more than one network path',
    title: (n: number) => `All networks on one port (${n === 1 ? '1 server' : `${n} servers`})`,
    detail:
      'Management, cluster and guests share one port. If the port, its cable or the switch fails, the server is cut off and its guests with it; heavy traffic also disturbs Corosync. Bond a second port, or at least give Corosync a port of its own.',
  },
  'live.ram': {
    label: 'The running guests fit into the RAM',
    used: (used: string, has: string) => `${used} of ${has} GB`,
    title: (n: number) => `Little RAM left on ${n === 1 ? '1 server' : `${n} servers`}`,
    detail:
      'The list shows how much RAM the running guests may use. Proxmox VE and the ZFS cache need some too. When it runs out, the server stops a guest. Give guests less, or move one to another server.',
  },
  'live.killed': {
    label: 'No process was killed for lack of memory',
    title: (n: number) =>
      n === 0
        ? 'Processes were killed because memory ran out'
        : `Memory ran out: processes were killed in ${guests(n)}`,
    times: (n: number) =>
      n === 1 ? '1 process since it started' : `${n} processes since it started`,
    last: (process: string, time: string) => `last ${process} on ${time}`,
    inside: 'at a limit inside of it, such as that of a Docker container',
    elsewhere: (n: number) =>
      `${n === 1 ? '1 process' : `${n} processes`} on the server itself or in guests that were restarted since`,
    detail:
      'When memory runs out, Linux ends a process at once, often a service that then is simply gone. In a container it is its own limit: give it more RAM, or look for what fills it. On the server itself, RAM and swap were full: give guests less, or move one. The count of a container starts again at zero when it is restarted, that of a server when the server is.',
  },
  'live.swap': {
    label: 'The swap of the servers has room',
    title: (n: number) => `Swap nearly full on ${n === 1 ? '1 server' : `${n} servers`}`,
    wasTitle: (n: number) => `Swap was nearly full on ${n === 1 ? '1 server' : `${n} servers`}`,
    mixedTitle: (n: number) => `Swap is or was nearly full on ${n} servers`,
    was: (percent: number, time: string) => `${percent} % full on ${time}`,
    now: (used: string, total: string) => `${used} of ${total} GB when read`,
    used: (used: string, total: string) => `${used} of ${total} GB`,
    by: (name: string, used: string) => `${name} ${used} GB`,
    detail:
      'The list shows who uses most of it; containers and VMs all share the swap of their server. While RAM is free this only costs speed. When RAM gets short too, Linux kills processes, also in guests that did nothing wrong. A container can be kept out of it with a swap of 0 on its page, if it has enough RAM. What was moved to swap once stays there until it is used again, so a full swap can also come from an earlier peak. The times come from what Proxmox VE recorded in the last 30 days: look in its log and graphs what ran then.',
    eager: (good: number) =>
      `These servers also swap early: Linux makes room for cached files that way. Proxmox recommends a swappiness of ${good} for servers: \`sysctl -w vm.swappiness=${good}\`; the line \`vm.swappiness = ${good}\` in \`/etc/sysctl.d/99-swappiness.conf\` keeps it after a restart.`,
  },
  'live.nic-names': {
    label: 'The network cards have fixed names',
    title: (n: number) =>
      `The names of the network cards can change on ${n === 1 ? '1 server' : `${n} servers`}`,
    detail:
      'Such names come from the place of the card in the server. After an update of the kernel or a new card in another slot they can be others, and then the server has no network. Proxmox VE 9 pins names like nic0 to the card itself.',
  },
  'live.swap-limits': {
    label: 'The containers cannot fill the swap',
    title: (n: number) =>
      `The containers may use more swap than there is on ${n === 1 ? '1 server' : `${n} servers`}`,
    limits: (limits: string, total: string) => `limits of ${limits} GB, swap of ${total} GB`,
    noLimit: (total: string) => `one has no limit, swap of ${total} GB`,
    detail:
      'The swap of a container is no memory of its own, but a share of the server’s swap. Together the limits of the running containers are larger than that, and VMs and the server need some too. Lower the swap of the containers that use most, or set it to 0 for those with enough RAM.',
  },
  'live.swap-zfs': {
    label: 'The swap is not on ZFS',
    title: (n: number) => `Swap on ZFS on ${n === 1 ? '1 server' : `${n} servers`}`,
    detail:
      'ZFS needs memory itself to write. When memory runs short and the swap is on a ZFS volume, the server can block. Proxmox advises against it. Better a partition of its own on a disk, or no swap and enough RAM.',
  },
  'live.ssd-wear': {
    label: 'The disks are healthy',
    title: (n: number) => `Worn out or with a problem: ${n === 1 ? '1 disk' : `${n} disks`}`,
    failing: 'reports a problem',
    used: (percent: string) => `${percent} % of its life used`,
    errors: (n: number) => (n === 1 ? '1 read error' : `${n} read errors`),
    pending: (n: number) => (n === 1 ? '1 sector cannot be read' : `${n} sectors cannot be read`),
    moved: (n: number) => (n === 1 ? '1 bad sector replaced' : `${n} bad sectors replaced`),
    spinsDetail:
      'A hard disk whose bad sectors grow in number often fails soon. Keep a spare one of the same size ready.',
    errorsDetail:
      'An SSD with read errors could not give back data it had stored. Check the backups, update its firmware, and replace it if the count goes up.',
    writers: (list: string) => `mostly written by ${list}`,
    left: (years: string, gbPerDay: string) =>
      `about ${years} ${years === '1' ? 'year' : 'years'} left ${gbPerDay ? `at ${gbPerDay} GB per day as now` : 'if it goes on like this'}`,
    detail:
      'Order a replacement in time, and replace the disks of a mirror one after the other. StrataProx shows at each SSD under Storage what writes so much.',
  },
  'live.services': {
    label: 'No service keeps failing',
    title: (n: number) => (n === 1 ? '1 service keeps failing' : `${n} services keep failing`),
    failed: 'failed',
    driver: (ups: string) => `driver of the UPS “${ups}”`,
    restarts: (n: number) => (n === 1 ? 'restarted once' : `restarted ${n} times`),
    detail:
      'What such a service should do does not happen, often without anyone noticing. One that restarts over and over also fills the log and wears out the SSD. `systemctl status <name>` and `journalctl -u <name> -n 30` on the server say why. Turn off what is not needed with `systemctl disable --now <name>`; `systemctl reset-failed` clears old failures. Read the servers again afterwards.',
  },
  'live.ups': {
    label: 'The servers hear from their UPS',
    title: (n: number) => `UPS problem on ${n === 1 ? '1 server' : `${n} servers`}`,
    unwatched: (ups: string) =>
      `${ups} is plugged in by USB, but neither NUT nor apcupsd watches it`,
    off: (ups: string) =>
      `NUT is set up for ${ups}, but the service that shuts the server down is off`,
    silent: (ups: string) => `waits for ${ups}, which does not answer`,
    battery: (ups: string) => `${ups} asks for a new battery`,
    batteryDetail:
      'With an old battery the UPS may go off before the servers have shut down. Replace it, and test the shutdown afterwards.',
    detail:
      'In a long power failure such a server runs until the battery is empty and then goes off hard, with all its guests. `upsc <name>` shows what NUT knows of a UPS; “OL” means that it works and has mains power. Test the shutdown after the repair. Accept this if a VM or another program looks after the UPS, or if it is no longer in use.',
  },
  'live.ups-others': {
    label: 'All servers know of the UPS',
    title: (n: number) =>
      n === 1 ? '1 server knows nothing of a UPS' : `${n} servers know nothing of a UPS`,
    detail: (some: string) =>
      `There is a UPS on ${some}, but none is set up on these servers. If they get their power from the same one, they go off hard when the battery is empty: install NUT there too and let it ask the server with the UPS. Accept this if they have no UPS.`,
  },
  'live.pve-eol': {
    label: 'Proxmox VE is still supported',
    title: (n: number) =>
      n === 1
        ? '1 server runs Proxmox VE 8, which is out of support'
        : `${n} servers run Proxmox VE 8, which is out of support`,
    detail:
      'Proxmox VE 8 gets no more updates since August 2026, security fixes included. Upgrade to Proxmox VE 9: first to the latest 8.4, then follow the upgrade guide and run `pve8to9 --full` on every server.',
  },
  'live.unknown-disks': {
    label: 'Every disk in use has a known purpose',
    title: (n: number) =>
      n === 1 ? 'Nobody knows what is on 1 disk' : `Nobody knows what is on ${n} disks`,
    detail:
      'The servers say that these disks are in use, and not for what. What is on them may be there only once, and it is easily erased when a server is repaired or replaced. Look on that server with `lsblk -f`, for Ceph with `ceph-volume lvm list`. Free those nobody needs; for the others, accept this with a note of what they are for.',
    one: (host: string) => `One Ceph disk of ${host}`,
    otherCeph: (disks: string) =>
      `carries something of another Ceph; it is one of these: ${disks}. “ceph device ls-by-host” with its name, on any server, lists those this Ceph uses: the one missing there is it`,
    holds: (what: string) => `in use by nothing this cluster knows; on it lies ${what}`,
    systems: {
      ntfs: 'a Windows disk (NTFS)',
      zfs_member: 'a part of a ZFS pool',
      LVM2_member: 'a volume group (LVM)',
      ceph_bluestore: 'a disk of a Ceph',
      linux_raid_member: 'a part of a Linux RAID',
      crypto_LUKS: 'an encrypted disk (LUKS)',
      VMFS_volume_member: 'a VMware datastore (VMFS)',
    } as Record<string, string>,
    unknown: 'in use, for what was not read',
  },
  'live.versions': {
    label: 'All servers have the same version',
    title: 'The servers have different versions',
    detail:
      'This is fine during an update, but not for long: moving a guest to an older version can fail. Bring all servers to the same one.',
  },
  'live.ceph-copies': {
    label: 'Ceph keeps enough copies',
    titleSingle: 'A Ceph pool keeps a single copy',
    detailSingle:
      'When one disk fails, the data on it is lost, and the guests with it. Raise the pool to three copies: Ceph writes the others while everything runs, if there is room (Datacenter → Ceph → Pools).',
    titleMin: 'A Ceph pool goes on writing with a single copy',
    detailMin:
      'With min_size 1 Ceph still accepts writes when only one copy is left. If that disk fails too, the newest data is gone. Set min_size to 2.',
  },
  'live.ceph-monitors': {
    label: 'Ceph has three monitors',
    title: (n: number) => `Ceph has only ${n === 1 ? 'one monitor' : `${n} monitors`}`,
    detail: (n: number): string =>
      n === 1
        ? 'When its server is down, all of Ceph stops, whatever the disks do. Create monitors on two more servers: pveceph mon create.'
        : 'Both have to be there for a majority, so the failure of either one stops all of Ceph. Create one on a third server: pveceph mon create.',
  },
  'live.replication': {
    label: 'Guests under HA are copied to another server',
    title: (n: number) =>
      n === 1 ? '1 guest under HA is not replicated' : `${n} guests under HA are not replicated`,
    detail:
      'Its disks are only on the server it runs on. When that one fails, HA has nothing to start elsewhere. Create a replication job for it (the guest → Replication).',
  },
  'live.ceph-health': {
    label: 'Ceph is healthy',
    title: (status: string) => `Ceph reports ${status}`,
    detail:
      'Ceph was not healthy when the servers were read. `ceph health detail` on a server says why.',
  },
  'live.agent': {
    label: 'VMs use the guest agent',
    title: (n: number) => `Guest agent off on ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'With the agent, backups catch the file systems in a clean state, the VM shuts down properly and Proxmox VE shows its addresses. Install it in the VM and turn it on in its options.',
  },
  'live.agent-silent': {
    label: 'The guest agents answer',
    title: (n: number) => `Guest agent does not answer on ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'The agent is switched on in Proxmox VE, but gave no answer while the VM ran. So backups do not freeze its file systems, and shutting down can take longer. Install it inside the VM: `apt install qemu-guest-agent` on Debian, Ubuntu and Proxmox Backup Server, `virtio-win-guest-tools.exe` on Windows. If it still does not answer, shut the VM down completely and start it again. Without need for the agent, switch the option off.',
  },
  'live.guest-eol': {
    label: 'The systems in the guests get security updates',
    title: (n: number) => `No more free security updates for ${guests(n)}`,
    detail:
      'The makers of these systems have stopped the free security updates, so new holes stay open. Move each to a current version, best as a new guest beside the old one, and try it on a copy first. Accept this if you pay for longer support, such as Ubuntu Pro. Only guests that ran at the last read are checked, and VMs only with the guest agent.',
  },
  'live.firewall-together': {
    label: 'The two firewalls run on different servers',
    title: (host: string) => `Both firewalls run on ${host}`,
    detail:
      'When this server fails, both are gone, and with them the internet and the way between the networks. Move one to another server, and let an HA rule keep them apart (Datacenter → HA → Affinity Rules).',
    detailAlone:
      'With one server, the second firewall does not help when it fails: both are gone then. A small device of its own beside the server does.',
  },
  'live.firewall-start': {
    label: 'The firewall starts with its server',
    title: 'The firewall will stay off after a restart',
    detail:
      '“Start at boot” is off for it, and HA does not watch over it. After a power failure there is no internet and no way between the networks until someone starts it by hand. Switch it on, with start order 1, so that it comes before the other guests.',
  },
  'live.autostart': {
    label: 'Running guests start with the server',
    title: (n: number) => `${guests(n)} will stay off after a restart`,
    detail:
      'They run now, but “Start at boot” is off and HA does not watch over them. After a power failure someone has to start them by hand.',
  },
  'live.cpu-type': {
    label: 'VMs have a current CPU type',
    title: (n: number) => `Very old CPU type on ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'These show the VM a CPU without newer instructions such as AES, so encryption is slow and some current systems do not start. x86-64-v2-AES runs on nearly every server; it applies after the VM is stopped and started.',
  },
};

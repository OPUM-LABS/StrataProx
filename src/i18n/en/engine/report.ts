// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Helper, HelpPlace } from '../../../model/schema.ts';
import type { OrgTopic, SecurityTopic } from '../../../engine/securityConcept.ts';
import type { ReportChapter, ReportLevel, SecurityFramework } from '../../../model/schema.ts';

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * Texts of the documents (src/engine/report/build.ts). The overview is read by customers and
 * management: plain words, no product terms that are not explained, nobody addressed directly.
 */
export const report = {
  levels: {
    page: 'Summary on one page',
    overview: 'Overview',
    design: 'Technical design',
    full: 'Complete plan',
    emergency: 'Emergency sheet',
  } satisfies Record<ReportLevel, string>,
  chapters: {
    pageWhat: 'What it is',
    pageBrings: 'When something fails',
    pageMove: 'What the move means',
    pageCost: 'What it costs',
    pageNext: 'What comes next',
    summary: 'The solution at a glance',
    diagram: 'Architecture',
    failures: 'When something fails',
    capacity: 'Performance and storage',
    backup: 'Backup and recovery',
    security: 'Security concept',
    migration: 'Moving the existing VMs',
    windows: 'Windows Server licences',
    guests: 'Virtual machines and containers',
    services: 'Services',
    facts: 'Technical data',
    inventory: 'Inventory',
    network: 'Network',
    addresses: 'IP addresses',
    switchPorts: 'Switch ports',
    racks: 'Racks',
    review: 'Design review',
    risks: 'Accepted risks',
    parts: 'What is needed',
    costs: 'Licence costs',
    qdevice: 'QDevice guide',
    setup: 'Setup',
    operate: 'Operation',
    history: 'Changes',
    taskLog: 'Maintenance log',
    handover: 'Handover record',
    files: 'Files and scripts',
    emFirst: 'First: get an overview',
    emContacts: 'Who helps',
    emServices: 'Services and whom to call',
    emAddresses: 'Where to sign in',
    emCases: 'What to do when …',
    emOff: 'Switching everything off',
    emOn: 'Switching everything on',
  } satisfies Record<ReportChapter, string>,
  customer: 'For',
  company: 'Prepared by',
  date: 'Date',
  createdWith: (app: string) => `Created with ${app} by`,
  disclaimer: 'This plan comes without warranty.',
  /** Instead of it, once somebody stands for the plan. */
  approved: {
    /** The sum on that page is of the change. */
    without: (change: string) => `(the cluster as it runs, without the open change “${change}”)`,
    label: 'Checked and approved',
    not: 'not yet',
    unbuilt: 'Not built yet',
    unbuiltText: 'Planned only: nothing of this runs yet.',
    by: (who: string, on: string) => `Checked and approved by ${who}, on ${on}.`,
  },
  yes: 'Yes',
  no: 'No',

  state: {
    title: 'How it is today',
    asRead: (day: string) => `As last read, on ${day}`,
    fewerRead: 'as designed; fewer were read on the servers',
    without: (names: string) => `without ${names}, switched off`,
    withComing: (n: number) =>
      n === 1 ? 'with 1 guest that is still to come' : `with ${n} guests that are still to come`,
    anAddress: 'one of the planned addresses',
    dnsOther: 'DNS server: another one than planned',
    broken: 'Broken, or to be looked at soon',
    critical: 'Critical by the design: worked out, not seen on the servers',
    missing: 'In this document, but not on the servers',
    missingText:
      'The document describes the installation as it was designed. The last read of the servers found these differences:',
    more: (n: number) => `… and ${n} more, named in the complete documentation`,
    open: (change: string, day: string) =>
      `A change is under way since ${day}: **${change}**. This document shows the installation as it was before it; parts of it may be different by now.`,
    waits: (change: string, day: string) =>
      `Another change, begun on ${day}, waits meanwhile: **${change}**. Some of it may be on the servers already.`,
    readBefore: (change: string, day: string) =>
      `The servers were read on ${day}, before the change **${change}** was finished. What this document says of what was read is from before it.`,
    kept: (day: string) =>
      `This is an older state, kept from ${day}, before a change. It does not show the cluster as it is today: do not sign it, and do not work by it.`,
    leftOpen: (change: string, n: number, steps: string) =>
      `The change **${change}** was finished with ${n === 1 ? '1 step' : `${n} steps`} not ticked${steps ? `: ${steps}` : ''}.`,
    nobodyHears: 'Nobody is entered who gets the messages about failures.',
  },
  taskLog: {
    intro: 'What was done to look after the cluster, as recorded in StrataProx.',
    head: ['Day', 'Task', 'Done by', 'Result'],
    more: (n: number) => `The ${n} older entries are only in StrataProx.`,
  },
  history: {
    intro: 'What was changed on the cluster, as noted in StrataProx.',
    joined: 'Taken into the backup job by StrataProx',
    half: (name: string) => `${name} (first of two changes: the old server still had to leave)`,
    head: ['Ended', 'Change', 'What'],
  },

  services: {
    intro:
      'What belongs together and starts one after the other, from top to bottom. Within a service the VMs start from left to right.',
    head: ['', 'Service', 'VMs in the order they start', 'Needs first'],
    headPeople: ['', 'Service', 'VMs in the order they start', 'Needs first', 'Whom to call'],
  },
  emergency: {
    first: {
      intro:
        'Sign in to the web interface of any server that answers. The list on the left shows what is off. On that server, under “Shell”, these commands tell more:',
      introSingle: 'Sign in to the web interface. Under “Shell”, these commands tell more:',
      head: ['Command', 'Good is'],
      quorate: '“Quorate: Yes”: the cluster has a majority',
      ha: 'no line with “error” or “fence”',
      ceph: 'HEALTH_OK',
      zfs: '“all pools are healthy”',
      zfsSick: (pools: string) => `only what was known before: ${pools}`,
      storages: '“active” behind every storage',
      from: (nets: string) =>
        `The firewall lets nobody in to the web interface and SSH but those from: ${nets}. From anywhere else it looks as if the server did not answer.`,
      dontTitle: 'Watch out',
      servers: (n: number) =>
        n === 0
          ? 'Do not switch any server off: the cluster needs all of them.'
          : `Do not switch another server off or restart it while ${n === 1 ? 'one is' : `${n} are`} down: more than that the cluster cannot take.`,
      disks: 'Do not pull a disk before its serial number is clear.',
      disksCeph:
        'Do not pull a disk before its serial number is clear, and never a second one while Ceph is still repairing.',
      noBackups:
        'There are no backups yet: the backup server of the design is not set up. Whatever is deleted or overwritten is gone.',
      restore:
        'Do not delete backups, and do not restore over a guest that is still there: restore it under a new ID.',
    },
    contacts: {
      head: ['Who', 'Name', 'Phone'],
      people: {
        responsible: 'Responsible',
        deputy: 'Deputy',
        partner: 'Service partner',
        maker: 'Support of the server maker',
      } as Record<Helper, string>,
      placesHead: ['What', 'Where it is kept'],
      places: {
        passwords: 'Passwords (root, remote maintenance)',
        backupKey: 'Key of the encrypted backups: without it no backup can be restored',
        spare: 'Spare disks and parts',
        strataprox: 'StrataProx: its address, its backup and the passphrase of it',
      } as Record<HelpPlace, string>,
      strataproxLost:
        'Is StrataProx itself lost? The cluster runs on without it. Install an empty one, set up its login, and choose “Restore a backup” on its first page.',
    },
    addresses: {
      head: ['Server', 'Web interface', 'Remote maintenance', 'Serial number'],
      othersHead: ['Other device', 'Address'],
      login: 'Sign in as `root` with the realm “Linux PAM”; over SSH with `ssh root@<address>`.',
      loginKeys:
        'Sign in as `root` with the realm “Linux PAM”. SSH takes no password, only a key that is on the servers: without one, use “Shell” in the web interface, or the screen and keyboard of the server.',
    },
    cases: {
      smoke:
        'Smoke or a burnt smell: pull all its power cables and do not switch it on again. Without that:',
      lookScreen:
        'Look at its screen. No remote maintenance is entered for it: try whether it has one (iDRAC, iLO, IPMI), else somebody has to stand before it. If it hangs, switch it off and on again once.',
      look: 'Look at its screen or its remote maintenance. If it hangs, switch it off and on again once.',
      container: 'container',
      haMoves:
        'Wait: guests under high availability start on another server after about two minutes. `ha-manager status` shows where. Do not move them by hand.',
      byHand: {
        shared:
          'If it stays down, start its other guests elsewhere. First unplug it: a guest that runs twice destroys its disk. Then on another server, for each guest: `mv /etc/pve/nodes/<OLD>/qemu-server/<ID>.conf /etc/pve/nodes/<NEW>/qemu-server/` (containers: `lxc` instead of `qemu-server`), and start it (`qm start <ID>`, a container: `pct start <ID>`).',
        replica:
          'If it stays down, start its other guests from their last copy. First unplug it: a guest must never run twice. Then on the server with the copy, for each guest: `mv /etc/pve/nodes/<OLD>/qemu-server/<ID>.conf /etc/pve/nodes/<NEW>/qemu-server/` (containers: `lxc` instead of `qemu-server`), and start it (`qm start <ID>`, a container: `pct start <ID>`). Changes since the last copy are lost.',
        local: 'If it stays down, restore its guests from the backup on another server.',
        some: 'If it stays down, start the guests that another server reaches there. First unplug it: a guest that runs twice destroys its disk. Then on the other server, for each: `mv /etc/pve/nodes/<OLD>/qemu-server/<ID>.conf /etc/pve/nodes/<NEW>/qemu-server/` (containers: `lxc` instead of `qemu-server`), and start it (`qm start <ID>`, a container: `pct start <ID>`). Those with their disks in this server only come back with it, or from the backup.',
        unknown:
          'If it stays down: whether its guests are copied to another server is not known. `pvesr list` on a server that runs shows it. First unplug it: a guest must never run twice. With a copy, on the server that has it: `mv /etc/pve/nodes/<OLD>/qemu-server/<ID>.conf /etc/pve/nodes/<NEW>/qemu-server/` (containers: `lxc` instead of `qemu-server`), and start the guest (`qm start <ID>`, a container: `pct start <ID>`). Without one, restore it from the backup.',
      },
      unreadOne: (host: string) =>
        `${host}: which guests run on it is not known, as the servers were not read since it joined. Read them in StrataProx and print this sheet again.`,
      replaced: (host: string) =>
        `${host} is being replaced by the change that is open: leave it off and unplugged, whatever its screen says. With its old configuration it can damage the cluster. Go on with the steps in StrataProx under “Change”.`,
      spent: (hosts: string) =>
        `${hosts} ${hosts.includes(',') ? 'are' : 'is'} off: if another server fails now, the cluster has no majority. Then nothing starts by itself, high availability included. Restart no other server.`,
      another: (look: string) => `If another server does not answer: ${look}`,
      runElsewhere: (host: string, guests: string) =>
        `${host} is off, and these of it run already, as last read: ${guests}.`,
      cephBack: 'Once it is back, wait until `ceph -s` says HEALTH_OK before anything else.',
      broken: (ceph: boolean) =>
        `If it is broken for good, leave it off and unplugged, and replace it with the steps in StrataProx under “Change”. Without StrataProx, on a server that runs: ${ceph ? '`ceph osd ls-tree <OLD>` lists the numbers of its disks, `ceph osd purge <ID> --yes-i-really-mean-it` for each of them, `ceph mon remove <OLD>`, then ' : ''}\`pvecm delnode <OLD>\`. On the new one, with the same version: \`pvecm add <ADDRESS OF A SERVER THAT RUNS>\`${ceph ? ', `pveceph install`, then `pveceph osd create /dev/<DISK>` for each of its disks for Ceph' : ''}.`,
      reinstall: 'If it is broken for good: repair it, or install Proxmox VE again.',
      restoreAll: 'Add the backup storage again and restore the guests from it.',
      osdFind:
        'Find the disk: `ceph osd tree down` shows its OSD and the server, `ceph osd metadata <ID>` the serial number (device_ids). Without an answer: compare the label with the technical documentation, “Inventory”.',
      osdWait: 'Wait until `ceph -s` says HEALTH_OK: the copies are then complete again.',
      oneOsd:
        'One disk at a time, with the steps in StrataProx under “Change”. Without it: `ceph osd out <ID>`, wait for HEALTH_OK, then on its server `ceph osd safe-to-destroy <ID> && pveceph stop --service osd.<ID> && pveceph osd destroy <ID> --cleanup`, swap the disk, and `pveceph osd create /dev/<NEW-DISK>`.',
      restoreHow: (storage: string) =>
        `To restore: the storage ${storage || 'with the backups'} → Backups → Restore, with a free VM ID.`,
      oneDisk: 'Replace one disk at a time, with the steps in StrataProx under “Change”.',
      poolBeside: (pools: string) =>
        `Is it a disk of a ZFS pool (${pools})? \`zpool status -v\` names it. Swap it, and ZFS copies the data over by itself: \`zpool replace <POOL> <OLD-DISK> <NEW-DISK>\`. The steps with all names are in StrataProx under “Change”.`,
      zfsFind:
        'Find the disk: `zpool status` names it, `ls -l /dev/disk/by-id/` shows its serial number.',
      zfsReplace:
        'Swap it, and ZFS copies the data over by itself: `zpool replace <POOL> <OLD-DISK> <NEW-DISK>`. Wait until `zpool status` shows no “resilver” any more.',
      bootFind:
        'Find the disk: `zpool status rpool` names it, the inventory has its serial number.',
      bootReplace:
        'Replace it with the steps in StrataProx under “Change”: the new disk also has to be made bootable. Without StrataProx, with the names from /dev/disk/by-id/: `sgdisk <GOOD-DISK> -R <NEW-DISK>`, `sgdisk -G <NEW-DISK>`, `zpool replace -f rpool <OLD-PARTITION> <NEW-DISK>-part3` (the old one is never ONLINE). Once `zpool status rpool` says it is through: `proxmox-boot-tool format <NEW-DISK>-part2`, `proxmox-boot-tool init <NEW-DISK>-part2`.',
      peerFind:
        'Nothing reports it. Some servers or the storage do not answer, though every switch and every server is on: look whether the port between the switches is lit at both ends.',
      peerSwap: 'Plug in another cable, into the same ports.',
      routerLook:
        'Check its power supply and lights, and restart it once. Ask the provider whether the line is down.',
      routerSwap:
        'If it is broken, replace it and load its saved configuration. The VMs run on meanwhile.',
      storageController:
        'It has two controllers: if only one has failed, the other takes over after some seconds, and the repair can wait until evening.',
      switchPower: 'Check its power supply and lights, and switch it off and on again once.',
      switchCables: 'Check the cables between the switches and to the servers.',
      switchSwap: 'If it is broken, replace it and load its saved configuration.',
      storageLook: 'Check its power supply, its network ports and its own web interface.',
      storageGuests:
        'Once it is back, look at every guest: some have to be restarted, as their disk was away.',
      slow: 'Everything is slow',
      slowWho:
        'Is it only one guest? Then look at that one. Is it all on one server, or on every one? That says where to look.',
      slowTasks: (cluster: boolean) =>
        `Does something big run just now: a backup, a restore, a move? \`pvenode task list --source active\`${cluster ? ' on every server' : ''} shows it. It ends by itself.`,
      slowBackups: (times: string) => `The backups start at: ${times}.`,
      slowServer: (cluster: boolean) =>
        `Is ${cluster ? 'a' : 'the'} server short of CPU or RAM? \`vmstat 2 5\`; the first line does not count. Good is: \`id\` (idle) above 20, \`si\` and \`so\` (swap) at 0. Leave \`wa\` aside: Proxmox VE can show it far too high while the disks do nothing.`,
      slowCeph:
        'Look at Ceph: `ceph -s` says HEALTH_OK, without “recovery” or “slow ops”. While it repairs, all is slower until it is done. In `ceph osd perf` all are about the same: one OSD with many times the milliseconds of the others is often a dying disk.',
      slowZfs:
        'Look at ZFS: `zpool status` shows no errors, and no “scrub” or “resilver” in progress.',
      slowCentral:
        'Look at the central storage in its own web interface: a failed disk, a full pool, one path instead of two.',
      slowFull: 'Is a storage almost full? `pvesm status`: good is below 85 %.',
      slowHangs:
        "Does something wait for a disk? `ps -eo state,pid,comm | grep '^D'`, a few times. Good is: nothing, or something else each time. What stays there hangs on its storage.",
      slowLog:
        'Did a disk or a network card report errors? `journalctl -k -p warning --since "2 hours ago"`. Good is: nothing about disks, and no “Link is Down”.',
      slowGuest:
        'Does one guest take everything? `pvesh get /cluster/resources --type vm` shows the CPU of each. Ask whoever looks after it before you stop it.',
      stuckReplaced: (host: string, guests: string) =>
        `${host} is being replaced, and the disks or devices of these were in it: ${guests}. They come back with the steps of the change, or from a backup on another server, under a new VM ID.`,
      stuckWith: (host: string, guests: string) =>
        `Without ${host}, these do not come back, as their disks or devices are in it: ${guests}. Bring ${host} back; if nobody can wait, restore them from a backup on another server, under a new VM ID.`,
      noRoom: (guests: string, most: string) =>
        `The other servers have no room for: ${guests}. The most that is free there is ${most}.`,
      stuckBare: (host: string, guests: string) =>
        `Without ${host}, these do not come back, and there is no backup of them: ${guests}. The disks in ${host} are all there is: keep them.`,
      movedSince: (names: string) =>
        `Moved here since the servers were read, and not named below: ${names}.`,
      againWith: (host: string, guests: string) =>
        `Without ${host}, HA starts these on the others: ${guests}.`,
      poolWith: (host: string, pools: string) =>
        `Away as long as ${host} is off: the pool ${pools}.`,
      offWith: (host: string, guests: string) =>
        `On ${host}, and switched off when it was read: ${guests}.`,
      startWithout: (host: string, guests: string) =>
        `Without ${host}, somebody has to start these on another server: ${guests}.`,
      slowNot: (ceph: boolean) =>
        `Do not restart servers in the hope that it helps${ceph ? ': Ceph would then have to repair, and all gets slower still' : ': first find out what it is'}.`,
      slowWeak: (names: string) => `Known weak points of this cluster: ${names}.`,
      majority: 'The cluster has no majority',
      majorityText: (need: number, all: number) =>
        `Fewer than ${need} of ${all} votes are there. Nothing can be started or changed until the majority is back.`,
      majorityBack: 'Bring the missing servers back: that solves it by itself.',
      majorityNetwork: 'If they run, the network between them is the problem: check the switches.',
      majorityForce:
        'Do not force a majority while a missing server could still be running: both halves would write to the same disks.',
      powerUps: 'The servers shut down by themselves before the battery is empty. Let them.',
      powerUnsure:
        'There is a battery (UPS), but no passed test shows that the servers shut down by themselves. While it lasts, shut down the guests and then the servers by hand.',
      powerOff:
        'Without a UPS, all servers go off at once. Leave them off until the power is stable, or switch them off at the power strip.',
      powerBack: (title: string) => `Then follow “${title}”.`,
      isolate:
        'Cut the affected guests off the network: Hardware → Network Device → tick “Disconnect”.',
      keepBackups:
        'Keep the backups: switch off the backup jobs (Datacenter → Backup), so no good backup makes room for a bad one.',
      restoreNew: 'Restore a backup from before under a new ID, without network, and check it.',
      passwords: 'After an attack, change every password before the guests go back to the network.',
    },
    off: {
      services: (names: string) =>
        `Shut down the services first, one after the other, each from its last VM to its first: ${names}. The table of the services has the VMs.`,
      intro: 'For works on the power supply or a move. Take the time: 20 to 30 minutes.',
      guests: (ha: boolean, backup: boolean) =>
        `Shut down all guests: for each server, Bulk Actions → Bulk Shutdown.${backup ? ' The backup server last, as it is one of them.' : ''}${ha ? ' High availability then leaves them off.' : ''}`,
      check: 'Wait until no guest runs any more: `qm list` and `pct list` on every server.',
      cephFlag:
        'Tell Ceph that the servers go off on purpose: `ceph osd set noout`. It then does not start to repair.',
      server: 'Shut down the server: `shutdown -h now`.',
      servers: 'Shut down the servers, one after the other: `shutdown -h now`.',
      serversMonitor:
        'Shut down the servers: first those without a Ceph monitor (Ceph → Monitor shows them), then the others: `shutdown -h now`.',
      serversLast: (names: string) =>
        `Shut down the servers: first those without a Ceph monitor (${names}), then the others: \`shutdown -h now\`.`,
      storage: 'Then the central storage, in its own web interface.',
      rest: (devices: string, ups: boolean) =>
        `Last ${devices && `${devices}, `}the switches${ups ? ' and the UPS' : ''}.`,
    },
    on: {
      services: (names: string) =>
        `Then the services, one after the other: ${names}. The table of the services has the VMs in their order. Go on once the login shows; what is there already needs nothing.`,
      title: 'Switching everything on',
      network: (ups: boolean) =>
        `Switch on ${ups ? 'the UPS and ' : ''}the switches, and wait a few minutes.`,
      networkStorage: (ups: boolean) =>
        `Switch on ${ups ? 'the UPS, ' : ''}the switches and the central storage, and wait until the storage answers.`,
      router: {
        router: 'Switch on the internet router.',
        firewall: 'Switch on the firewall, and wait until it answers.',
      },
      firewallVm:
        'Start the VM of the firewall before all others: until it runs, there is no internet and no way between the networks. Sit in the network of the servers for this.',
      others: (devices: string) => `Switch on: ${devices}.`,
      server: 'Switch on the server.',
      servers: 'Switch on all servers.',
      serversMonitor: 'Switch on the servers: first those with a Ceph monitor, then the others.',
      majority: (need: number, all: number) =>
        `Wait for the majority: \`pvecm status\` says “Quorate: Yes” once ${need} of ${all} votes are there.`,
      ceph: 'Wait for Ceph: `ceph -s` may only complain about the flag “noout”.',
      cephFlag: 'If it is set, take the flag away: `ceph osd unset noout`.',
      guests:
        'Guests with “Start at boot” come up by themselves. Start the others by hand, after a planned shutdown those with high availability too.',
      auto: (names: string) => `These come up by themselves: ${names}.`,
      hand: (names: string) => `Start these by hand: ${names}.`,
      ha: (names: string) =>
        `Under high availability: ${names}. After a power failure they start by themselves; if they were shut down before, start them by hand.`,
      check: (backups: boolean) =>
        `Check that ${backups ? 'backups and ' : ''}the most important services work again.`,
    },
  },

  inventory: {
    intro:
      'What was read on the servers, to find a part, to order one or for the support of the maker.',
    missing: (hosts: string) => `Not read: ${hosts}.`,
    servers: 'Servers',
    serversHead: ['Server', 'Model', 'Serial number', 'CPU', 'RAM', 'BIOS', 'Proxmox VE', 'Read'],
    disks: 'Disks',
    disksHead: ['Server', 'Disk', 'Model', 'Serial number', 'Size', 'Kind', 'Used for'],
    worn: 'Worn',
    health: 'Health',
    nvme: 'NVMe SSD',
    hdd: 'Hard disk',
    inUse: 'in use, for what was not read',
    cephLike: 'Ceph (told by its size)',
    cephOdd: 'Ceph; one of these belongs to another Ceph',
    free: 'free',
    ports: 'Network ports',
    portsHead: ['Server', 'Port', 'MAC address', 'Speed', 'Driver, firmware'],
    cards: 'Cards',
    cardsHead: ['Server', 'Card', 'Slot'],
  },

  /** The picture of the overview: no term that is not explained. */
  picture: {
    title: 'Overview',
    network: 'Network',
    switches: 'Two switches: if one fails, the other takes over',
    switchesPart: 'Two switches, but not everything carries on without one of them',
    oneSwitch: 'One switch connects everything',
    switchesUnknown: 'Whether a second switch takes over is not confirmed',
    room: (letter: string) => `Room ${letter}`,
    servers: (n: number) => (n === 1 ? '1 server' : `${n} servers`),
    guests: (n: number): string =>
      n === 1 ? 'Runs the virtual machines' : 'Run the virtual machines',
    cephTitle: 'Shared storage across all servers',
    ceph: (copies: number) => `Everything is stored ${copies} times, on different servers`,
    exceptOnOne: (n: number) =>
      n === 1
        ? 'Except for 1, which is on one server only'
        : `Except for ${n}, which are on one server only`,
    ownTitle: 'Storage in every server',
    replication: 'Every server regularly copies its data to another one',
    own: 'Every server keeps the data of its own virtual machines',
    singleTitle: 'Storage in the server',
    single: 'All data is on its own disks',
    central: 'Central storage',
    nas: 'Central file storage (NAS)',
    centralText: 'All servers use it together',
    centralFirst: 'Central storage 1',
    centralSecond: 'Central storage 2',
    mirror: 'mirrored',
    backup: 'Backups',
    placeOwn: 'On a device of its own',
    placeStorage: (ids: string) => `On the storage ${ids}`,
    placeVm: 'On the same servers',
    placeRemote: 'In another place',
    placeUnknown: 'Place not confirmed',
    placeOther: (name: string) => (name ? `With ${name}` : 'With a separate backup solution'),
    reach: (span: string) => `Going back ${span}`,
    offsite: 'Second copy',
    offsiteText: { external: 'In another building', building: 'In the same building' },
    offsiteUnknown: 'Not confirmed whether there is one',
    noBackup: 'No backups',
    noBackupText: 'Lost data cannot be restored',
    ups: 'Battery (UPS)',
    upsText: 'In a power failure the servers shut down cleanly',
  },

  /** Of a cluster that runs already: what exists, not what is planned. */
  running: {
    chapters: {
      summary: 'The installation at a glance',
      parts: 'Hardware and subscriptions',
      review: 'Review',
    },
    levels: { design: 'Technical documentation', full: 'Complete documentation' },
    disclaimer: 'This document comes without warranty.',
    readAt: 'Servers read on',
    notRead: (date: string, hosts: string) => `${date} (not read: ${hosts})`,
    noBackup: 'No backups were found on the servers.',
    noBackupText:
      'No backups were found on the servers. Deleted or damaged data cannot be restored.',
    dataNotYet:
      'The data is lost today: the backups are planned, but at the last read no server had the storage for them.',
    dataLost: 'The data is lost, because no backups were found.',
    haSome: (on: number, all: number) =>
      `If a server fails, those of its virtual machines and containers that are under high availability (${on} of ${all}) restart on the other servers on their own. The others stand still until somebody acts.`,
    failures: 'What happens in the most common failures, worked out from the design:',
    switchUnknown: 'It is not confirmed that a second switch takes over.',
    bootDiskUnknown: 'It is not confirmed whether a second, mirrored disk takes over.',
    upsUnknown: 'It is not confirmed that a UPS lets the servers shut down cleanly.',
    /** The size of the disks, not what is written on them. */
    stored: 'Size of the guests’ disks',
    load: 'Guests',
    diagram: (what: string) => `Drawn as assumed, but not confirmed: ${what}.`,
    switchPorts:
      'Worked out from the network cards of the servers, not read from the switches. To be checked there before use.',
    parts:
      'Counted from the design, which was taken from the servers. What was read on them last stands in the inventory. Switches, cables and other machines are assumptions.',
    setup:
      'For installing a server again or adding one. The servers of this cluster are set up already.',
    security: (date: string) =>
      `This chapter sums up what the installation does for information security. It holds what was read on the servers${date && ` on ${date}`} and what was confirmed by hand. What nobody confirmed has a column of its own.`,
    securityBuilt:
      'This chapter sums up what the installation does for information security and which points are still open. It was set up from its design; the checks in the handover record show that it works.',
    securityTitle: 'In this installation',
    securityHead: ['Topic', 'In place', 'Still open', 'Not confirmed'],
    handover:
      'This record is filled in and signed when the installation is handed over. The checks fit this installation.',
    noOpen: 'There are no open warnings and no accepted risks.',
    docs: 'Documentation: technical and complete documentation',
    guestTag: (tag: string) =>
      `Guests created with StrataProx carry the tag \`${tag}\` in Proxmox VE.`,
  },

  summary: {
    cluster: (servers: number) =>
      `${servers} servers work together as one system (a cluster) and run all virtual machines.`,
    single: 'One server runs all virtual machines.',
    platform: (version: number) =>
      `They run on Proxmox VE ${version}, an open-source platform for virtual machines and containers.`,
    platformSingle: (version: number) =>
      `It runs Proxmox VE ${version}, an open-source platform for virtual machines and containers.`,
    rooms: (a: string, b: string) => `The servers stand in two separate rooms: ${a} and ${b}.`,
    ha: 'If a server fails, its virtual machines restart on the other servers on their own.',
    noHa: 'If a server fails, its virtual machines are started on another server by hand.',
    apart: (names: string) =>
      `The networks are kept apart, and only the firewall connects them: ${names}.`,
    onOne: (guests: string) =>
      `Not so for these: they lie on the disks of one server only, and stand still or are lost if it fails: ${guests}.`,
    reached: (ids: string) => `Not so for those on ${ids}: every server reaches them there.`,
    storage: {
      zfsUnknown:
        'Each server stores the data on its own disks. Whether it is copied to another server is not known.',
      ceph: (copies: number) =>
        `The data is stored ${copies} times, on different servers, without a separate storage system.`,
      zfsCluster:
        'Each server stores the data on its own disks and regularly copies it to another server.',
      localCluster: 'Each server stores the data of its virtual machines on its own disks only.',
      zfsSingle: 'The data is stored on the server’s own disks.',
      san: 'The data is stored on a central storage system (SAN) that all servers use.',
      nas: 'The data is stored on a central file storage (NAS) that all servers use.',
      metro:
        'The data is stored on two central storage systems that mirror each other at all times.',
    },
    cephLess: (hosts: string) =>
      `Just now it is one copy less, as ${hosts} is away: until it is back, no other server may fail.`,
    backup: 'Backups are set up to run regularly.',
    backups: {
      planned: 'Backups are planned, to run regularly.',
      notYet:
        'Backups are planned, and none are made yet: at the last read no server had the storage for them.',
      unknown: 'There are backup jobs. How the backups are, no read tells.',
      read: (well: number, all: number) =>
        well === all
          ? `Every VM and container has a recent backup (${all}).`
          : `${well} of ${all} VMs and containers have a recent backup that is not known to be damaged.`,
    },
    restore: {
      tested: (day: string, note: string) =>
        note
          ? `A backup was last restored as a test on ${day}. Noted about it: “${note}”.`
          : `A backup was last restored as a test on ${day}, and it worked.`,
      testedByHand: (note: string) =>
        `Whether data can be restored from them: somebody has tried it and says that it works${note ? ` (${note})` : ''}.`,
      untested: 'Whether data can be restored from them: no test is on record yet.',
      planned: {
        month: 'Every month a test shows that data can be restored from them.',
        quarter: 'Every quarter a test shows that data can be restored from them.',
        year: 'Once a year a test shows that data can be restored from them.',
      },
    },
    noBackup: 'Backups are not part of this plan.',
  },

  /** The one page for whoever decides. */
  page: {
    brings: 'If one of these fails, this happens:',
    groups: {
      servers: 'Servers and their disks',
      network: 'Network and cables',
      rack: 'Rack and power',
      other: 'Backup, storage and other devices',
      own: 'Own lines, such as warranty or installation',
      licences: 'Licences paid once',
    },
    ofChange: (name: string) =>
      `For the change “${name}”, by the prices entered on the order list. The cluster that runs is not in it.`,
    once: 'Paid once',
    soFar: 'Paid once, as far as known',
    perYear: 'Per year: subscriptions',
    perYearList: 'Per year: subscriptions, list price',
    noPrices:
      'What it costs to buy is not known yet: no prices have been entered on the order list.',
    missing: (n: number, all: number) =>
      `${n} of ${all} items have no price yet, so the sum will be higher.`,
    vat: {
      without: 'All prices are without VAT.',
      with: 'All prices are with VAT.',
      open: 'Whether these prices have the VAT in them: nobody has said.',
    },
    netList: 'The subscriptions stand there at the list price of Proxmox, without VAT.',
    whole: 'The price of a server counts for everything in it.',
    double:
      'The servers have a price and some of their parts as well. If the first is for the complete server, the parts are in this sum twice.',
    notIncluded: (
      windows: boolean,
      offsite: boolean,
      rack: boolean,
      ups: boolean,
      installation: boolean,
    ) =>
      `Not included: power, ${rack ? 'rails, power cables and power strips (nobody has said whether there is a rack), ' : ''}${ups ? 'a UPS (none is planned), ' : ''}${installation ? 'installation by others, ' : ''}${windows ? 'Windows licences that have no price yet, ' : ''}${offsite ? 'the subscription of the second backup server, ' : ''}and software that runs on it.`,
    today: (from: string) => `For comparison, per year today: ${from}`,
    moving: {
      so: (over: number, all: number) =>
        `${over} of ${all} ${all === 1 ? 'VM has' : 'VMs have'} moved here from the old platform.`,
      stands: (names: string) =>
        `Stands still at the moment, off there and not running here yet: ${names}.`,
      back1: (n: number) => `${n === 1 ? 'One went' : `${n} went`} back to the old platform.`,
      time: (from: number, to: number, line: string) =>
        `Copying takes about ${from} to ${to} hours in all, spread over several evenings. This reckons with a line of ${line} to the old servers.`,
      timeOpen: 'How long it takes is known once the amount of data is.',
      down: 'Each system stands still while it moves, at an agreed time. One that nobody misses goes first, as a test.',
      back: 'Until the old environment is dismantled, every system can go back. What was changed since would then be lost.',
      risk: 'What can go wrong: a system does not start at once, a licence is bound to the old hardware, or the people who know it are away. That is why somebody confirms each one.',
    },
    accepted: (titles: string) => `Known and accepted: ${titles}.`,
    onePlace:
      'Decide whether a second copy of the backups goes to another place. Until then all of them are where the cluster is: a fire, a theft or malware with the rights of an administrator can take both.',
    untried: (n: number, all: number) =>
      `${n} of ${all} tests have not been done: what then happens is known from the design, not from a try. The handover record names them.`,
    findings: (n: number) =>
      n === 1
        ? 'Decide on 1 open point of the design.'
        : `Decide on ${n} open points of the design.`,
    open: (n: number) =>
      n === 1 ? 'Settle 1 open item of the order.' : `Settle ${n} open items of the order.`,
    order: 'Order the parts.',
    orderBy: (day: string) => `Order the parts, for delivery by ${day}.`,
    build: 'Set it up, test each failure listed above and restore a backup.',
    licencesLater: (what: string) =>
      `Do not buy these licences yet, as the design still changes: ${what}.`,
    licencesCheaper:
      'Windows Server Datacenter would cost less for this number of VMs: decide on that first.',
    licences: (what: string) =>
      `Buy these licences, or say in the project that you own them: ${what}.`,
    move: (vms: number, from: string) =>
      `Move ${vms > 1 ? `the ${vms} VMs` : vms === 1 ? 'the VM' : 'the VMs'} from ${from}, a few at a time. The old system stays until everything runs.`,
    handOver: 'Hand it over with its documentation.',
  },

  failures: {
    power: 'A longer power failure',
    powerHard: (hosts: string) => `These hang on no battery and stop hard at once: ${hosts}.`,
    powerUntested:
      'There is a battery (UPS). Nobody has tested whether the servers shut down cleanly before it is empty. All systems stop until the power is back.',
    powerFailed:
      'There is a battery (UPS), but in the last test the servers did not shut down as they should: they can stop hard when it is empty, and data can be damaged. All systems stop until the power is back.',
    powerText:
      'The battery (UPS) lets the servers shut down cleanly, so no data is damaged. All systems stop until the power is back.',
    intro: 'What the planned design does in the most common failures:',
    head: ['What fails', 'Effect', 'What happens'],
    effect: {
      none: 'Keeps running',
      short: 'Short interruption',
      part: 'Partly out of reach',
      /** The others go on; only the guests of that server stand still. */
      some: 'Some of its guests stop',
      its: 'Its guests stop',
      stop: 'Outage',
      unknown: 'Not confirmed',
      restore: 'Restore from backup',
    },
    server: 'One server',
    theServer: 'The server',
    serverSingle: 'All systems stop until the server is repaired or replaced.',
    serverHa:
      'The virtual machines of this server restart on the other servers, usually within a few minutes.',
    roomUnknown: 'This needs enough free memory on the other servers.',
    serverManual:
      'The virtual machines of this server stop. They are started on another server by hand.',
    serverLocal:
      'The virtual machines of this server stop until it is repaired, or are restored from the backup on another server.',
    serverUnknown:
      'The virtual machines of this server stop. Whether another server has a copy of them is not known: without one they stand still until it is repaired, or are restored from the backup.',
    serverStop:
      'The systems on this server stop, until it is repaired or somebody starts them elsewhere.',
    planned: (what: string) =>
      `This is worked out from the design. The last read found differences: ${what}. What is not there cannot fail either.`,
    replicaLoss: 'Changes made since the last copy, usually a few minutes, are lost.',
    ifAsOne: 'assumed that the two switches act as one, which nobody has confirmed',
    switchAsOne:
      'That takes two switches that can act as one (stacking or MLAG): nobody has said yet whether these do.',
    localDisks: (names: string) =>
      `Virtual machines on the server’s own extra storage (${names}) stay off until it is back.`,
    failedOne: 'the failed server',
    /** Once the name of the server is replaced by the words above. */
    inWords: (text: string) => text,
    dataDisk: 'One data disk',
    dataDiskLocal:
      'The virtual machines on this disk stop. The disk is replaced and they are restored from the backup; changes since then are lost. A hardware RAID avoids this.',
    dataDiskPool:
      'No data is lost, because the other disks of the server hold it as well. The disk is replaced while everything keeps running.',
    dataDiskCeph: (pools: string) =>
      `A disk of Ceph: no data is lost, because more copies exist, and it is replaced while everything keeps running. The pools beside it (${pools}) have only what is on their own server.`,
    dataDiskSick: (pool: string, spare: number) =>
      `At the last read a disk was missing or had errors in ${pool}: ${spare > 0 ? `${spare === 1 ? 'one more may fail there; if two more fail,' : `${spare} more may fail there; with one beyond that`} everything on it is lost` : 'one more there can cost everything on it'}.`,
    dataDiskText:
      'No data is lost, because more copies exist. The disk is replaced while everything keeps running.',
    systemDisk: 'One boot disk',
    systemDiskMirror: 'The second, mirrored disk takes over. The failed one is replaced.',
    systemDiskSingle: 'The whole server fails, with the effects described above.',
    peer: 'The cable between the two switches',
    switch: 'One network switch',
    onlySwitch: 'The network switch',
    switchPart:
      'The virtual machines run on over the second switch. What else is missing until the repair depends on which one fails.',
    switchNone: 'The second switch takes over. Until the repair, speed and protection are reduced.',
    switchOwn: (names: string) =>
      `Connected to one switch only, so without a network if that one fails: ${names}.`,
    wayOut: { router: 'The internet router', firewall: 'The firewall' },
    wayOutText:
      'There is no internet, and nothing passes from one network to another, until it is replaced. The virtual machines themselves run on.',
    wayOutPair: 'The second one takes over.',
    wayOutDevices: (names: string) =>
      `Also out of reach, as the way there leads through it: ${names}. What needs them, such as backups to there, stands still until then.`,
    wayOutOpen: 'The way to the internet',
    wayOutOpenText:
      'Nobody has said yet what leads to the internet and from one network to another. If it fails, the virtual machines run on, but nobody reaches them from outside.',
    switchIf: (name: string, what: string) => `${name}: ${what}`,
    switchNothing: 'nothing else.',
    switchWorkedOut:
      'Which cable goes to which switch is worked out from the design, not read: compare it with the cables.',
    switchNowhere: (bridge: string, names: string) =>
      `Whichever it is, nobody can say what becomes of ${names}: the bridge planned for them, ${bridge}, is on no server. Look there which bridge they use.`,
    switchVms: (bridge: string, names: string) =>
      `On ${bridge}, so without a network if its switch fails: ${names}.`,
    switchStop: 'Connections are lost: some or all systems cannot be reached until it is replaced.',
    storage: 'The central storage',
    storageStop: 'All virtual machines on it stop until it is repaired or restored elsewhere.',
    storageMetro: 'The second, mirrored storage system takes over.',
    storageMetroManual:
      'The mirrored data is safe, but the second storage system does not take over on its own.',
    room: 'A whole room',
    roomHa: 'The virtual machines of this room restart in the other room.',
    roomManual:
      'The systems in the other room keep running. Those of the failed room are started there by hand.',
    roomStop: 'Some or all systems stop until the room is back.',
    data: 'Data is deleted or encrypted by malware',
    dataRestore: 'The affected systems are restored from a backup.',
    dataExcept: (names: string) =>
      `Not these: they have no backup that could be restored, and would be lost: ${names}.`,
    dataReach: (span: string) =>
      `By the rules for keeping them, the oldest backups go back ${span}.`,
    dataLost: 'The data is lost, because backups are not part of this plan.',
  },

  capacity: {
    disksIn: (id: string) => `Disks in ${id}`,
    servers: 'Servers',
    perServer: 'Each server',
    hardware: (cores: number, ram: string) =>
      [cores ? n(cores, 'processor core') : '', ram ? `${ram} memory` : '']
        .filter(Boolean)
        .join(', '),
    network: 'Network ports per server',
    room: 'Room for virtual machines',
    roomText: (ram: string, vcpus: number | null) =>
      [ram ? `${ram} memory` : '', vcpus ? n(vcpus, 'virtual processor') : '']
        .filter(Boolean)
        .join(', '),
    roomHa: 'One failed server is already allowed for.',
    storage: 'Usable storage',
    storageText: (tb: string) => `${tb} recommended at most, so that a failure can be absorbed`,
    storageReserve: (tb: string) => `${tb} recommended at most, so that there is room for growth`,
    planned: 'Planned data',
  },

  backup: {
    none: 'Backups are not part of this plan. Deleted or damaged data cannot be restored.',
    software: 'Software',
    schedule: 'When',
    jobs: 'Backup jobs',
    jobsHead: ['When', 'What', 'To', 'Kept by the job'],
    apart: (what: string) => `The servers do it differently from what stands here. ${what}.`,
    daily: (time: string) => `Every day at ${time}`,
    keep: 'Kept',
    last: (c: number) => `the last ${c}`,
    levels: {
      daily: (c: number) => `${c} daily`,
      weekly: (c: number) => `${c} weekly`,
      monthly: (c: number) => `${c} monthly`,
      yearly: (c: number) => `${c} yearly`,
    },
    keepAll: 'All backups',
    reach: 'Goes back',
    days: (d: number) => `at least ${n(d, 'day')}`,
    months: (m: number) => `at least ${n(m, 'month')}`,
    years: (y: number) => `at least ${n(y, 'year')}`,
    young: (names: string, day: string) => `${names}: only one backup so far, from ${day}`,
    place: 'Stored on',
    places: {
      dedicated: 'A separate backup server',
      vm: 'A virtual machine on the same servers',
      remote: 'A backup server at another site',
    },
    offsite: 'Second copy',
    onlyAway: 'None: the only backups are in another building',
    offsitePlace: { external: 'In another building', building: 'In the same building' },
    encrypted: 'Encrypted',
    direct: 'Straight to a storage',
    offsiteSize: 'Size of the second copy',
    space: 'Space on the backup server',
    inUse: (used: string, all: string, at: string) => `${used} of ${all} in use on ${at}`,
    dedup: (factor: string) => `deduplication ${factor} ×`,
    test: 'Restore is tested',
    testedOn: (day: string, guest: string, note: string) =>
      `Last on ${day}${guest ? `, with ${guest}` : ''}; ${note ? `noted: “${note}”` : 'it worked'}`,
    every: { month: 'Every month', quarter: 'Every quarter', year: 'Every year' },
  },

  security: {
    intro:
      'This chapter sums up what the plan does for information security and which points are still open. It describes the plan, not the finished installation.',
    frameworkIntro: {
      iso27001:
        'The references point to ISO/IEC 27001:2022: numbers with an A to Annex A, the others to the chapters of the standard.',
      grundschutz:
        'The references point to the building blocks of the BSI IT-Grundschutz Compendium, Edition 2023, and to the BSI standards 200-2 and 200-3.',
      nis2: 'The references point to the NIS2 Directive, (EU) 2022/2555. Whether it applies depends on the country, the sector and the size of the organisation.',
      dsv: 'The references point to the articles of the Swiss Data Protection Act (DSG, SR 235.1) and its Ordinance (DSV, SR 235.11, as at 1 December 2025). They concern personal data.',
    } satisfies Record<SecurityFramework, string>,
    reference: 'Reference',
    nothing: '—',
    accepted: (title: string) => `${title} (accepted risk).`,
    planTitle: 'In the plan',
    planHead: ['Topic', 'Planned', 'Still open'],
    topics: {
      access: 'Access',
      network: 'Network protection',
      encryption: 'Encryption',
      backup: 'Backups',
      availability: 'Availability',
      logging: 'Logs and alerts',
      updates: 'Updates',
    } satisfies Record<SecurityTopic, string>,
    every: {
      week: 'every week',
      month: 'every month',
      quarter: 'every quarter',
      year: 'every year',
    },
    planned: {
      admins: 'Every administrator has an account of their own.',
      fewerRights: 'Whoever only looks after VMs, or only looks, has no more rights than that.',
      adminsDirectory:
        'Every administrator has an account of their own, from the directory of the organisation.',
      secondFactor: 'Administrators sign in with a second factor.',
      sshKeys: 'Remote access to the servers (SSH) works only with keys, not with passwords.',
      vlans: 'The kinds of network traffic are separated from each other.',
      firewall: (from: string) =>
        `A firewall lets only these addresses reach the administration: ${from}.`,
      firewallOn: 'A firewall limits who reaches the administration.',
      oob: 'The remote maintenance of the servers has a network of its own.',
      backupsEncrypted: 'Backups are encrypted before they leave the servers.',
      disksEncrypted: 'The Ceph data disks are encrypted.',
      dataDisksEncrypted: 'The data disks in the servers are encrypted.',
      certificate: 'The web interface has a trusted certificate.',
      backup: 'Backups are set up to run regularly.',
      backupSome: (without: string) =>
        `Backups are set up to run regularly, but not for all: these have none that brings them back: ${without}.`,
      offsite: 'A second copy is kept in another building.',
      remote: 'The backups are kept in another place.',
      backupRights: 'The servers can write backups, but not delete them.',
      backupVerified: 'Stored backups are checked for damage.',
      restoreTest: (every: string) => `Restoring is to be tested ${every}.`,
      restoreTestedOnly: (last: string) => `Restoring was tested (${last}).`,
      updated: (day: string) => `Updates were last installed on ${day}.`,
      restoreTested: (last: string, every: string) =>
        `Restoring was tested (${last}), and is to be tested ${every}.`,
      serverHa: 'If a server fails, its virtual machines restart on the others.',
      serverHaSome:
        'If a server fails, those of its virtual machines that are under high availability restart on the others. The rest is started by hand.',
      serverManual: 'If a server fails, its virtual machines are started on another one by hand.',
      switches: 'One network switch can fail.',
      switchesPart: 'One network switch can fail, and the virtual machines run on.',
      bootDisks: 'The system disks of the servers are mirrored.',
      copies: 'Ceph stores the data several times, on different servers.',
      mirrored: 'Two central storage systems mirror each other.',
      rooms: (a: string, b: string) => `One of the two rooms (${a}, ${b}) can fail.`,
      ups: 'A UPS lets the servers shut down cleanly in a power failure.',
      monitoring: 'A monitoring system records and watches the servers.',
      taskLog: 'Changes to the platform are logged with the name of the administrator.',
      syslog: (server: string) => `The logs are also kept on a separate server (${server}).`,
      alerts: 'Failures are reported automatically.',
      updates: (every: string, cluster: boolean) =>
        `Updates are installed ${every}${cluster ? ', one server at a time' : ''}.`,
      enterpriseOnly: 'Updates come from the tested enterprise source, with a subscription.',
      enterprise: 'They come from the tested enterprise source, with a subscription.',
      lifecycle: 'The end of support of the platform is checked regularly.',
    },
    open: {
      centralEncryption: 'The encryption of the central storage is set on the storage itself.',
      disksPlain: 'The data disks in the servers are not encrypted.',
      disksPartly: 'Only the Ceph data disks are encrypted, the other ones are not.',
      ownCertificate: 'The web interface uses its own certificate, which browsers warn about.',
      veeamEncryption: 'The encryption of the Veeam backups is set in Veeam.',
      storageBackupsPlain: (ids: string) =>
        `The backups on ${ids} are not encrypted: whoever reaches that storage can read them.`,
      otherEncryption: (name: string) =>
        `The encryption of the backups is set in ${name || 'the backup solution'}.`,
      server: 'If a server fails, some or all systems stop.',
      single: 'There is only one server: if it fails, all systems stop.',
      switch: 'If a network switch fails, connections are lost.',
      switchPart:
        'If a network switch fails, something beside the virtual machines is out of reach until it is replaced, such as the web interface or the backups.',
      centralStorage: 'If the whole central storage fails, the virtual machines on it stop.',
      bootDisk: 'The system disk of each server is not mirrored.',
      room: 'If one of the two rooms fails, some or all systems stop.',
      noUps: 'There is no UPS: a power failure stops all servers hard.',
      noSecondFactor: 'Not every administrator signs in with a second factor.',
      noFirewall: 'No firewall limits who reaches the administration.',
      backupRights: 'The servers can also delete backups, and so can malware on them.',
      backupUnchecked: 'Stored backups are not checked for damage.',
      noRestoreTest: 'Restoring is not tested regularly.',
      withoutUps: 'There is no UPS: a power failure stops all servers hard.',
      noUpdates: 'Updates are not installed regularly.',
      alertsToNobody: 'Messages about failures are set up, but nobody is entered who gets them.',
      noSyslog: 'The logs are only on the servers themselves.',
    },
    people: {
      title: 'Who has access',
      head: ['Name', 'May', 'Signs in with'],
      roles: {
        all: 'everything',
        vms: 'VMs and containers',
        look: 'only look',
      },
      own: 'a password of Proxmox VE',
      directory: (realm: string) => `the directory (${realm})`,
      from: (list: string) => `Web interface and SSH can be reached from: ${list}.`,
    },
    orgTitle: 'To be settled by the organisation',
    orgIntro:
      'No technical plan can cover these points. They are listed so that none is forgotten.',
    orgHead: ['Topic', 'To settle'],
    org: {
      responsibility: {
        title: 'Responsibility',
        text: 'Who is responsible for information security, and who for running the platform?',
      },
      risk: {
        title: 'Risks and need for protection',
        text: 'Which data and systems are there, and how well must they be protected? Review this regularly.',
      },
      incident: {
        title: 'Security incidents',
        text: 'Who decides in an incident, who is informed, and which reports to authorities are required?',
      },
      physical: {
        title: 'Access to the rooms',
        text: 'Who may enter the server rooms? Power, cooling, fire and water protection.',
      },
      guests: {
        title: 'Virtual machines',
        text: 'Updates, malware protection, accounts and logs inside the virtual machines and applications.',
      },
      training: {
        title: 'Training',
        text: 'Staff and administrators know the rules and typical attacks.',
      },
      suppliers: {
        title: 'Service providers',
        text: 'Contracts with everyone who has access to the systems or stores backups.',
      },
      disposal: {
        title: 'Deletion and disposal',
        text: 'How long data is kept, and how disks are erased or destroyed.',
      },
    } satisfies Record<OrgTopic, { title: string; text: string }>,
    dsvLogs:
      'Where Article 4 DSV requires logging, the logs of the processing are kept for at least one year, separate from the system. That concerns the applications; the storage time is set on the log server.',
    noCompliance:
      'This chapter is neither a certificate nor legal advice. It does not confirm that a standard or law is met.',
  },

  migration: {
    intro: (from: string) =>
      `The virtual machines move from ${from} to the new servers one group after another, not all at once.`,
    vms: 'Virtual machines',
    data: 'Data',
    time: 'Time to copy all the data',
    evenings: 'Time for all of it',
    eveningsText: (vms: number, from: string, to: string) =>
      `${from === to ? `About ${from}` : `${from} to ${to}`} hours over all evenings: ${vms === 1 ? 'the VM is' : `each of the ${vms} VMs is`} switched off, copied, set up and tried`,
    timeText: (from: number, to: number, line: string) =>
      `about ${from} to ${to} hours in all with a line of ${line} to the old servers, spread over several evenings; the first virtual machine shows how fast it really goes`,
    open: 'still open',
    stepsTitle: 'How it goes',
    steps: [
      'All virtual machines are listed, with what depends on them and how long they may be down.',
      'One unimportant machine moves first as a test. It shows how long the others will take.',
      'The others follow group by group, at agreed times. Each one is switched off, copied and started on the new servers.',
      'Someone who works with the system confirms that it runs.',
      'The old environment stays switched off but available for at least two weeks.',
    ],
    downtime:
      'Every virtual machine is down while it moves. How long depends on its size; the test shows it.',
    back: 'Until the old environment is dismantled, there is a way back for each machine. What changed on the new servers in the meantime would then be lost.',
    vsan: 'The data is on VMware vSAN and must first be copied to another storage. That needs extra space and time.',
  },

  guests: {
    coresOf: (n: number) => (n === 1 ? '1 core' : `${n} cores`),
    diskOf: (size: string): string => `disk ${size}`,
    otherSize: (list: string) =>
      `The table shows what runs today. Another size is planned: ${list}.`,
    sinceRead: (change: string) =>
      `The servers were not read since the change **${change}** was finished: sizes are as in the design.`,
    plannedName: (name: string) => `${name} (planned)`,
    aheadText: (n: number) =>
      n === 1
        ? 'One of them is only planned and does not exist on the servers yet.'
        : `${n} of them are only planned and do not exist on the servers yet.`,
    intro: (count: number, cores: number, memory: string, disk: string) =>
      `${count === 1 ? 'One virtual machine or container is' : `${count} virtual machines and containers are`} recorded, with ${cores} virtual cores, ${memory} of memory and ${disk} of disk space in total.`,
    id: 'ID',
    name: 'Name',
    purpose: 'Purpose',
    system: 'Type',
    cores: 'Cores',
    memory: 'Memory',
    disk: 'Disk',
    storage: 'Storage',
    movesTitle: 'From the old platform',
    movesText: (
      n: number,
      cores: number,
      memory: string,
      disk: string,
      here: number,
      anew: string,
    ) =>
      `${n === 1 ? 'One VM moves' : `${n} VMs move`} here, with ${cores} virtual cores, ${memory} of memory and ${disk} of disk space. The sum above is without them; the check of the design counts them.${here > 0 ? ` ${here === 1 ? 'One of them is' : `${here} of them are`} here already, since the last read.` : ''}${anew ? ` Not moved but built anew: ${anew}.` : ''}`,
    evening: 'Evening',
    state: 'State',
    special: 'To think of with these',
    eveningOn: (n: number, day: string) => `${n} (${day})`,
    moveState: {
      halfway: 'switched off there, not running here yet',
      planned: 'planned',
      moved: 'moved',
      confirmed: 'moved and confirmed',
      back: 'went back',
    },
    networkTitle: 'Network and operation',
    network: 'Network',
    address: 'IP address',
    gateway: 'Gateway',
    pool: 'Pool',
    onboot: 'Starts at boot',
    ha: 'High availability',
    disksTitle: 'Further disks',
    path: 'Folder in the guest',
    backup: 'In backups',
    extrasTitle: 'Devices and shared folders',
    device: 'Device of the host',
    files: 'Path and permission',
    folders: 'Shared folders (host → guest)',
    tag: (tag: string) =>
      `Guests created with the commands of this plan carry the tag \`${tag}\` in Proxmox VE.`,
    foldersNote: (names: string) =>
      `Shared folders are not part of the backup of these guests and need one of their own: ${names}.`,
    unknown: (names: string) =>
      `Taken over from a server, so part of the details is not recorded (–): ${names}.`,
  },

  windows: {
    intro:
      'The virtual machines with Windows Server need licences from Microsoft. They are not part of the Proxmox subscription.',
    vms: 'Virtual machines with Windows Server',
    edition: 'Edition',
    channel: 'Kind of licence',
    channels: {
      oem: 'OEM or ROK, bought with the servers',
      volume: 'Volume licence',
      subscription: 'Subscription, or with Software Assurance',
    },
    licences: 'Core licences',
    counted: 'Counted as',
    byCore: (servers: number, cores: string, sets: number) =>
      `${servers} × ${cores} cores${sets > 1 ? ` × ${sets} (once per two virtual machines)` : ''}`,
    byVm: (vms: number, cores: number) => `${vms} virtual machines × ${cores} virtual cores`,
    activation: 'Activation',
    activations: {
      oem: 'Key on the sticker of each server',
      ad: 'Through Active Directory',
      kms: 'Own KMS host',
      mak: 'Multiple activation key (MAK)',
    },
    cals: 'Client access licences (CAL)',
    rds: 'Remote desktop CALs',
    calTypes: { user: 'per user', device: 'per device' },
    open: 'still open',
    moves: (vms: number | null) =>
      `Virtual machines can move to any server, while a licence may change servers only every 90 days. That is why every server has to be licensed${vms === null ? ', for any number of virtual machines' : ` for ${vms} virtual machines with Windows Server at a time`}.`,
    movesByVm:
      'Counted by virtual machine, the licences may move with it inside the cluster, as long as the subscription or Software Assurance lasts.',
    oem: 'OEM and ROK licences belong to the server they were bought with and do not move to a replacement.',
    disclaimer:
      'This count helps with planning. Binding are the contract with Microsoft and the confirmation of the reseller.',
  },

  handover: {
    intro:
      'This record is filled in and signed when the installation is handed over. The checks are those of the plan.',
    checksTitle: 'Checks',
    checksHead: ['Check', 'Passed', 'Date', 'Remarks'],
    passed: 'yes',
    failed: 'no',
    skipped: 'not done',
    notYet: 'not done yet',
    messagesTo: (who: string) => `Messages about failures go to: ${who}.`,
    over: (server: string) => `over ${server}`,
    untested:
      'Not tested, as each of these ends in an outage: the design has nothing that takes over there.',
    openTitle: 'Open points',
    noOpen: 'The plan has no open warnings and no accepted risks.',
    openHead: ['Open point', 'State', 'Who', 'By when'],
    kinds: {
      change: 'open',
      broken: 'open',
      own: 'open',
      missing: 'open',
      nobody: 'open',
      test: 'open',
      warning: 'open',
      accepted: 'accepted risk',
      step: 'still to do',
      unchecked: 'not checked yet',
    },
    changeLeft: (name: string, day: string, n: number, steps: string) =>
      `The change “${name}” was cancelled on ${day}; ${n === 0 ? 'a Ceph disk is still out' : `${n === 1 ? '1 step of it is' : `${n} steps of it are`} still done on the servers`}${steps ? `: ${steps}` : ''}`,
    router: 'Nobody has said yet what leads to the internet and from one network to another',
    changeUndone: (name: string, day: string, steps: string) =>
      `The change “${name}” was finished on ${day} without these steps: ${steps}`,
    testSkipped: (title: string) => `Test not done: ${title}`,
    took: (minutes: number) => `restored in ${minutes === 1 ? '1 minute' : `${minutes} minutes`}`,
    testFailed: (title: string) => `Test not passed: ${title}`,
    elsewhere: (tips: number, open: number) =>
      `Not in this list: ${[tips > 0 && (tips === 1 ? '1 recommendation' : `${tips} recommendations`), open > 0 && (open === 1 ? '1 thing nobody has confirmed' : `${open} things nobody has confirmed`)].filter(Boolean).join(' and ')}. The complete documentation names them.`,
    leaves: (host: string) =>
      `The new server is in, and ${host}, which it replaces, still has to leave the cluster`,
    oldFile: 'The rescue file is from before the last edit of the design: a new one has to be kept',
    away: {
      sheet: 'the emergency sheet on paper',
      file: 'the rescue file',
      notes: 'the passwords and notes',
      key: 'the key of the backups',
    },
    self: 'StrataProx itself has no backup on another computer yet: without one, its projects are lost with it.',
    rehearsal: 'Nobody has rehearsed yet how the guests come back from their backups after a loss.',
    notAway: (what: string) => `Not confirmed yet as kept outside the cluster: ${what}.`,
    neverDone: (what: string) => `Nobody has done this routine yet: ${what}.`,
    signedBefore: (day: string) =>
      `A record was signed on ${day}. This is not that one: it says how things are today, and nobody has signed it.`,
    ownPoints: 'Further open points, with who settles them and by when:',
    ownHead: ['Point', 'Who', 'By when'],
    saidAbove: (n: number) =>
      `${n === 1 ? '1 warning of the design check is' : `${n} warnings of the design check are`} not listed again: the read found the same, and it stands above with the names.`,
    givenTitle: 'Handed over',
    givenHead: ['What', 'Received'],
    given: {
      sheet: 'Emergency sheet on paper, and the rescue file, both kept outside the cluster',
      docs: 'Documentation: technical design and complete plan',
      project: 'Project file and configuration files',
      projectOnly: 'Project file',
      passwordsRoot: 'Passwords of the servers (root)',
      passwords: 'Passwords of the servers (root) and of their remote management',
      accounts: 'Administrator accounts with a second factor',
      accountsPlain: 'Administrator accounts (a second factor is not confirmed)',
      accountsNo: 'Administrator accounts (not all of them with a second factor)',
      backupKey: 'Key of the encrypted backups, kept outside the installation',
      licences: 'Subscription keys and their expiry dates',
      windows: 'Proof of the Windows Server licences and CALs, with their keys',
      routines: 'Routines for running it (updates, checks, restore tests) explained',
      routinesOnly: 'Routines for running it (updates, checks) explained',
      contacts: 'Contacts for support and emergencies',
    },
    signTitle: 'Signatures',
    signHead: ['', 'Name', 'Date', 'Signature'],
    customer: 'Customer',
    contractor: 'Contractor',
  },

  addressesHead: ['IP address', 'Device', 'Port', 'Network', 'VLAN', 'Subnet'],
  suggested: (address: string) => `${address} (suggested)`,
  risksIntro: 'These points differ from common best practice and were accepted on purpose.',
  noReview: 'All checks passed.',
  costsHead: ['Product', 'Level', 'Quantity', 'Per year'],
  costsTotal: 'Total',
  costsOffer: (sum: string) =>
    `These are list prices. By the prices entered on the order list it is ${sum} per year.`,
  costsNote: (date: string) =>
    `List prices without VAT, as of ${date}. Hardware, installation and other software are not included.`,
  perCpu: (cpus: number) => `${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'}`,
  perServer: (servers: number) => n(servers, 'server'),
  seeNetwork: 'See the chapters Switch ports and Network.',
  seeGuide: 'See the chapter QDevice guide.',
  filesLeftOut: 'The contents of files and scripts are left out of this document.',
};

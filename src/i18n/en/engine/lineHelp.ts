// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { HelpId, Urgency } from '../../../engine/lineHelp.ts';

/** English texts — namespace "engine.lineHelp" (src/engine/lineHelp.ts). */
export const lineHelp = {
  urgency: {
    now: 'Now',
    today: 'Today',
    week: 'This week',
  } satisfies Record<Urgency, string>,
  means: 'What it means',
  todo: 'What to do',
  go: 'Go there',
  lines: {
    notQuorate: {
      means:
        'More than half of the votes are missing. Guests that run keep running, but nothing can be started, stopped or changed. With HA, servers restart themselves.',
      todo: 'Bring the missing servers back: power first, then the network cables and switches of Corosync. Do not force a majority with `pvecm expected 1` while another server may still be running.',
    },
    guestGone: {
      means:
        'It was there when its server failed, and since then it is on no server. Its disks may be on the old server only.',
      todo: 'Go on with the repair: a step of it brings the guest back. Do not finish the change before that.',
    },
    moveLate: {
      means:
        'These VMs were to move in an evening that is over, and run on the old platform still.',
      todo: 'Give them another evening, or move them now, under VMware / Hyper-V.',
    },
    guestsGone: {
      means:
        'The last read found most of the guests nowhere. Either they were deleted, or the servers did not answer in full, such as when their cluster file system hangs.',
      todo: 'Read again. If they are still missing, look on a server with `qm list; pct list` and `ls /etc/pve/nodes`. Change nothing before you know why, and do not remove them from the project.',
    },
    offline: {
      means:
        'The others do not see this server. Guests under HA start again on the others, the rest stands still; the page of the server says which are which.',
      todo: 'Look at its screen or its remote maintenance, then at power and network cables. If it hangs, switch it off and on again once.',
    },
    offlineOut: {
      means:
        'This server is being replaced: an open change does it. With its old configuration it can damage the cluster.',
      todo: 'As long as it is not installed again, leave it off. Installed again and not in the cluster yet, it is right like this: go on in the change plan.',
    },
    linksDown: {
      means:
        'The servers talk to each other over fewer links than planned. The cluster runs, but the next fault in the network can split it.',
      todo: 'On each server: `corosync-cfgtool -s` shows which link is not connected. Check that cable, the switch port and the VLAN.',
    },
    ceph: {
      means:
        'Ceph has fewer copies than planned, or something else is wrong. With HEALTH_WARN the guests go on. With HEALTH_ERR some of them can stand still.',
      todo: 'Restart no server now. In Proxmox VE, Datacenter → Ceph names the reason; `ceph osd tree down` lists disks that failed. If a disk is dead, replace it. If a server is off, bring it back first.',
    },
    osdsMissing: {
      means:
        'The design has more disks for Ceph on this server. Until they are in it, Ceph has less room and may lack copies.',
      todo: '`lsblk` on the server shows its disks. For each one that is meant for Ceph and holds nothing: `pveceph osd create /dev/<disk>`. One that was in Ceph before has to be erased first: `ceph-volume lvm zap /dev/<disk> --destroy`. Look at its serial number before you do: what is on it is gone then.',
    },
    noout: {
      means:
        'Somebody told Ceph to leave its data where it is (noout), as before a restart, and did not take it back. Everything runs, but if a server or disk fails now, Ceph does not make its copies again.',
      todo: 'Are all servers back? Then take it back: `ceph osd unset noout`. Under “Updates”, StrataProx does it for you.',
    },
    ha: {
      means: 'HA could not start or move a guest, and does not try again by itself.',
      todo: 'In Datacenter → HA, look at the guest that is in the state “error”. Solve the reason (often a missing disk or too little RAM), set its request to “disabled”, then to “started”.',
    },
    storageOff: {
      means: 'This server cannot reach the storage. Guests with disks on it stand still there.',
      todo: 'Is the device behind it on, and does it answer to a ping from this server? Then `pvesm status` shows whether it is back.',
    },
    cephFullNow: {
      means:
        'At 95 % Ceph stops all writing: every VM on it stands still. One disk is often fuller than the average.',
      todo: 'Free room now: `ceph df` and `ceph osd df` show where it is. Delete snapshots and guests nobody needs, or move disks to another storage. Do not take an OSD out.',
    },
    cephFull: {
      means:
        'If a disk or server fails now, its data does not fit on the others: Ceph cannot repair itself, and could stop all writing. That it says HEALTH_OK does not change this.',
      todo: '`ceph df` and `ceph osd df` show where the room is. Delete snapshots and guests nobody needs, or add disks to every server. Put off work that takes a server or disk out.',
    },
    cephTight: {
      means: 'Everything runs. After a failure Ceph could not make all copies again.',
      todo: 'Plan more disks, evenly on all servers, or free some room. `ceph osd df` shows the fullest disk.',
    },
    osdSlow: {
      means:
        'Every write of Ceph waits for the slowest of its copies, so one slow disk holds up all VMs. When it is slow night after night, it is often dying.',
      todo: 'Compare its times with the others, and look at its health in Proxmox VE under the server → Disks. If it is worn or reports errors, replace it while everything still runs.',
    },
    storageFullNow: {
      means:
        'When it is full, the guests on it stop or their data breaks. On the system disk, Proxmox VE itself stops working.',
      todo: 'Find out what takes the room: `pvesm status`, and `du -xh --max-depth=2 / | sort -h | tail` for the system disk. Old ISOs, templates, backups and snapshots are often the reason.',
    },
    storageFull: {
      means: 'There is little room left. Snapshots and backups can fill it quickly.',
      todo: 'Delete old ISOs, templates, backups and snapshots there, or move guests to another storage.',
    },
    poolFull: {
      means:
        'From about 80 % on, ZFS finds free room less easily and writes more slowly. A full pool can hardly be cleared any more.',
      todo: '`zfs list -o space` shows what takes the room, old snapshots too. Delete what nobody needs, or give the pool more or larger disks.',
    },
    zfs: {
      means:
        'A disk of the pool failed or reports errors. How many more it can lose stands on the card under Change: with a mirror or RAIDZ1 none, with RAIDZ2 one.',
      todo: 'The card for a disk in a ZFS pool, under Change, says which disk it is as far as the read tells, and has the steps. Order the same size, then replace it. Check that the backups are fresh before you begin.',
    },
    firewallOff: {
      means: 'The rules are there but filter nothing.',
      todo: 'Keep a console on a server open, then switch it on in Datacenter → Firewall → Options.',
    },
    firewallStopped: {
      means: 'The firewall is switched on, but its service does not run: nothing is filtered.',
      todo: '`pve-firewall status` says why; `pve-firewall compile` finds a rule with a mistake. Then `systemctl restart pve-firewall`.',
    },
    uncovered: {
      means:
        'If one of these is deleted, encrypted or damaged, only a backup made by hand brings it back, if there is one.',
      todo: '“Go there” leads to the button and the command that put it into a job. It can be left out on purpose too; then accept the risk in the design check.',
    },
    backupFailed: {
      means:
        'The last run made no backup of at least one guest. The backups from before are there.',
      todo: 'This command prints the reason from the log of the task; in Proxmox VE it is under Datacenter → Tasks, vzdump. Often the backup storage is full or was not reachable. Then make a backup of those named here: “Go there” leads to “Make a backup now”.',
    },
    storedNone: {
      means: 'A job names these guests, but no storage has a backup of them.',
      todo: 'Start the job once with “Run now” and look at its log. For a new guest it is enough to wait for the next run.',
    },
    storedLate: {
      means:
        'The job ran without these, or it was not finished for them. If something happens now, more than a day of their work is lost.',
      todo: 'Open its last run in Datacenter → Backup and look what it says about them. Then make a backup of them now, so that tonight is not the only chance.',
    },
    storedOld: {
      means: 'At least one run was missed. What changed since then would be lost.',
      todo: 'Is the guest still in the job, and does the job still run? Then start it with “Run now”.',
    },
    storedNowhere: {
      means: 'If one of these is lost, there is nothing to bring back.',
      todo: 'Add it to a job in Datacenter → Backup, and make one now. If it is left out on purpose, nothing has to be done.',
    },
    attacked: {
      means:
        'Somebody uses these vulnerabilities already. Whoever reaches the machine could get in.',
      todo: 'The page Security names each machine, with what to update. Begin with those that can be reached from the internet.',
    },
    testCopy: {
      means:
        'It takes room, and a backup job for all guests would include it. It is no VM of yours.',
      todo: 'If no restore test is under way right now, delete it with this command, on its server.',
    },
    storedDamaged: {
      means: 'The newest backup cannot be trusted. An older one may still be sound.',
      todo: 'Make a new backup of the guest now, then let the backup server check it. If the new one is damaged too, look at the disks of the backup server.',
    },
    storeGone: {
      means: 'Backups can neither be made nor restored there.',
      todo: 'On the backup server: is the disk there and mounted (`lsblk`, `zpool status`)? Then Datastore → Summary.',
    },
    storeFull: {
      means: 'When it is full, no backup is made any more. Clearing out needs some room itself.',
      todo: 'Run the garbage collection on the backup server once, and check that it is scheduled. If that frees little, keep fewer backups or add disks.',
    },
    filling: {
      means: 'It goes on growing as in the last weeks. Nothing is broken yet.',
      todo: 'Delete what nobody needs, keep fewer backups, or plan more disks while there is time.',
    },
    serviceOff: {
      means:
        'VMs of this service were off when the servers were last read, so the people who work with it are likely to call.',
      todo: 'Under Emergency → A service does not work: its VMs in the order they start, and whom to call. Is it off on purpose? Then say so on the page Services.',
    },
    noGc: {
      means:
        'Old backups are removed from the list, but their space is only freed by the garbage collection. Without it the datastore fills up. It can wait a few days.',
      todo: 'On the backup server: Datastore → Prune & GC Jobs → Edit, a daily time such as 03:00.',
    },
    jobSync: {
      means:
        'The copy to or from the other backup server is not up to date. The backups here are not affected.',
      todo: 'On the backup server: Datastore → Sync Jobs → Show Log. Often the other server is off, its name or fingerprint changed, or a USB disk is not plugged in.',
    },
    jobVerify: {
      means: 'The check of the stored backups did not end well: it may have found damage.',
      todo: 'On the backup server: Datastore → Verify Jobs → Show Log names the backups. Make new ones of these guests.',
    },
    jobPrune: {
      means: 'Old backups are not removed, so the datastore grows.',
      todo: 'On the backup server: Datastore → Prune & GC Jobs → Show Log, then “Run now”.',
    },
    jobGc: {
      means: 'The space of removed backups is not freed, so the datastore grows.',
      todo: 'On the backup server: Datastore → Content → Garbage Collect, and look at the log. It needs some free space itself.',
    },
    oldKey: {
      means:
        'StrataProx reads with a small script on the server. Either no server is connected, as after an import from a file, or the script there is older than this StrataProx.',
      todo: 'Under Connections: if the server is not in the list, connect it. If it is, choose “Set it up again” there. Both take a minute.',
    },
    osdsDown: {
      means:
        'After a restart the Ceph disks of a server come back within a few minutes. Until then Ceph has fewer copies, and the next server must not go down.',
      todo: 'Wait two minutes, then read again. If they stay away: on that server, `systemctl status ceph-osd@<ID>` shows why; `systemctl reset-failed ceph-osd@<ID> && systemctl start ceph-osd@<ID>` starts one again. `ceph osd tree down` names those that are missing.',
    },
    serviceFailed: {
      means: 'A service of this server did not start, or stopped with an error.',
      todo: 'On the server: `systemctl status <NAME>` and `journalctl -u <NAME> -b` say why. Then `systemctl restart <NAME>`, and read again.',
    },
    updatesLeft: {
      means:
        'Something new is not installed or not running yet. The server works with the old version.',
      todo: 'Do the part “Update” of this server once more; if only the kernel is old, restart it.',
    },
    noVerify: {
      means: 'A backup that was damaged on the disk would only show when you need it.',
      todo: 'On the backup server: Datastore → Verify Jobs → Add, weekly, and check backups again after 30 days.',
    },
  } satisfies Record<HelpId, { means: string; todo: string }>,
};

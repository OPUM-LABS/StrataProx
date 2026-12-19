/**
 * Texts of the cluster & storage script (src/engine/clusterScript.ts). Runtime messages are
 * printf formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const clusterScript = {
  title: (cluster: string, first: string) =>
    `StrataProx cluster & storage script for ${cluster}, run on ${first}`,
  intro: [
    'Run it as root on the first server once every server has its setup script applied.',
    'Without options it only shows what it would do; with --apply it does it.',
    'It stops after creating the cluster until the other servers have joined; run it again then.',
    'OSDs go only on disks that were empty when the collector read them and still are;',
    'it asks before each one and never erases a disk that holds data.',
    'It also writes the firewall file (switched off), the admin users and, for mail, the',
    'notification target; passwords and switching the firewall on stay with you.',
  ],
  options: {
    apply: 'create the cluster, set up Ceph and write the day-2 setup',
  },
  sections: {
    cluster: 'Cluster',
    options: 'Cluster options',
    joins: 'Servers in the cluster',
    ceph: 'Ceph',
    osds: 'Ceph OSDs and pool',
    firewall: 'Firewall (written switched off)',
    admins: 'Admin users',
    notifications: 'Notifications',
  },
  later: {
    smtpPassword: (target: string) =>
      `SMTP password: Datacenter → Notifications → ${target} → Edit (or leave it empty for a relay without login)`,
  },
  msg: {
    needRoot: 'Run as root: --apply creates the cluster.',
    wouldRun: '> would run on %s: %s',
    running: '> %s: %s',
    clusterExists: '= Cluster %s exists.',
    clusterOther: 'This server is in cluster %s, not %s. Stopped.',
    optionSame: '= %s',
    joinsMissing:
      'Not in the cluster yet: %s. Run this on each of them (it asks for the root password of %s):',
    joinCommand: '  on %s: %s',
    runAgain: 'Then run this script again: it continues with the rest.',
    allJoined: '= All %s servers are in the cluster.',
    cephNetDown:
      '! The Ceph network does not answer from here: %s. Fix the network on those servers first, then run this script again.',
    cephNetDownMesh:
      '! The Ceph mesh does not answer from here: %s. Set up the mesh routing first (the fabric step of the plan), then run this script again.',
    cephInstalled: '= %s: Ceph is installed',
    cephInitDone: '= Ceph is set up (/etc/pve/ceph.conf)',
    monExists: '= %s: monitor runs',
    mgrExists: '= A manager runs',
    diskGone:
      '! %s: disk %s (serial %s) not found. Read the server again and download this script again.',
    osdExists: '= %s: /dev/%s is an OSD',
    diskHasData:
      '! %s: /dev/%s is not empty (partitions or a file system). Skipped: this script never erases a disk.',
    askOsd: 'Create an OSD on %s /dev/%s (%s)? Everything on the disk is lost.',
    osdSkipped: '  not created',
    noRead:
      '! %s was not read with the collector, so its OSD disks are unknown: create them by hand (pveceph osd create /dev/<disk>).',
    poolExists: '= Pool %s exists',
    fileSame: '= %s is as planned',
    fileDiffers:
      '! %s exists and differs from the plan (below: - now, + planned). Kept: change it by hand if the plan is right.',
    wouldWrite: '> would write %s',
    writing: '> writing %s',
    entryExists: '= %s is in %s',
    wouldAppend: '> would add %s to %s',
    appending: '> adding %s to %s',
    groupExists: '= Group %s exists',
    aclExists: '= Group %s has the Administrator role on /',
    userExists: '= User %s exists',
    noAdmins: '! No admin names in the plan (Backup step, “Admin access”): add the users by hand.',
    later: 'Still to do by you (needs a secret):',
    done: 'Done. Tick the matching steps in the StrataProx plan.',
    manual:
      'Still by hand (see the plan): QDevice, HA resources for your VMs, replication jobs, shared storage, the backup storage and jobs, 2FA, the other security steps, and switching the firewall on (Operate stage).',
  },
};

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
  ],
  options: {
    apply: 'create the cluster and set up Ceph',
    yes: 'do not ask (also not before creating an OSD)',
  },
  sections: {
    cluster: 'Cluster',
    options: 'Cluster options',
    joins: 'Servers in the cluster',
    ceph: 'Ceph',
    osds: 'Ceph OSDs and pool',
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
    done: 'Done. Tick the matching steps in the StrataProx plan.',
    manual:
      'Still by hand (see the plan): QDevice, HA resources for your VMs, replication jobs, shared storage and the backup storage.',
  },
};

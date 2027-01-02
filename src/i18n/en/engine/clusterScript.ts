// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Texts of the cluster & storage script (src/engine/clusterScript.ts). Runtime messages are
 * printf formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const clusterScript = {
  title: (cluster: string, first: string) =>
    `StrataProx cluster & storage script for ${cluster}, run on ${first}`,
  titleSingle: (host: string) => `StrataProx storage & security script for ${host}`,
  introSingle: [
    'Run it as root on the server once its setup script is applied.',
    'Without options it only shows what it would do; with --apply it does it.',
    'It asks before it uses a disk and never erases one that holds data.',
  ],
  intro: [
    'Run it as root on the first server once every server has its setup script applied.',
    'Without options it only shows what it would do; with --apply it does it.',
    'It lets the other servers join, sets up storage, backup and security, and asks for what the',
    'plan does not know; an empty answer leaves that part for later. Run it as often as you like.',
    'OSDs go only on disks that were empty when the collector read them and still are;',
    'it asks before each one and never erases a disk that holds data.',
    'It also writes the firewall file, the admin users and, for mail, the notification target.',
    'At the end it asks whether to switch the firewall on, which comes with a way back.',
  ],
  options: {
    apply: 'create the cluster, set up Ceph and write the day-2 setup',
  },
  sections: {
    cluster: 'Cluster',
    options: 'Cluster options',
    vmIds: 'Numbers of the VMs',
    joins: 'Servers in the cluster',
    ceph: 'Ceph',
    osds: 'Ceph OSDs and pool',
    cephMail: 'Ceph health by mail',
    firewall: 'Firewall: the rules',
    firewallOn: 'Firewall: on or off',
    admins: 'Admin users',
    notifications: 'Notifications',
    qdevice: 'QDevice',
    sdn: 'Software-defined network',
    fabric: 'Mesh between the servers',
    zfs: 'ZFS pools',
    shares: 'Network storage',
    backup: 'Backup',
    syslog: 'Log server',
    certificate: 'Certificates',
    ssh: 'SSH with keys only',
  },
  later: {
    notify:
      'Notifications: run this script again once you have what it asks for (server, login or token).',
    notifyFill: (target: string) =>
      `Notifications: something is still to be filled in: Datacenter → Notifications → ${target} → Edit`,
    cephMail:
      'Ceph health by mail: the test mail did not go out, or something was not answered. The mail server has to take SSL on port 465. Then run this script again.',
    qdevice: 'QDevice: install Debian on the witness, then run this script again.',
    qdeviceApp: 'QDevice: prepare the witness on the page, then run this step again.',
    sdn: 'Apply the network changes: Datacenter → SDN → Apply.',
    fabric: 'The mesh: Datacenter → SDN → Apply, then run this script again for Ceph.',
    storage: (id: string) => `Storage ${id}: run this script again once you have its details.`,
    job: (when: string, storage: string) =>
      `The backup job ${when} to ${storage}: its pool or server is missing; run this script again once it exists.`,
    oldKey:
      'The encrypted backups need their old key: look for the printed key or its file, then run this script again. Until then there is no backup job, and nothing of the old backups is lost.',
    paperKey:
      'Print the encryption key and keep it outside the cluster; without it no backup can be read: proxmox-backup-client key paperkey /etc/pve/priv/storage/pbs1.enc --output-format text',
    sshKeys: (ip: string) =>
      `SSH with keys only: from your computer run ssh-copy-id root@${ip}, try the login, then run this script again.`,
  },
  ask: {
    oldKey:
      'The old encryption key: paste it, from { to }, or in a terminal give the path of its file (empty = not at hand):',
    mailServer: 'Notifications: address of the mail server (empty = later):',
    mailTo: 'Notifications: who gets the mails (empty = later):',
    mailUser: 'Notifications: user name for the mail server (empty = it needs no login):',
    mailPassword: 'Notifications: password for the mail server (empty = later):',
    gotifyUrl: 'Notifications: address of the Gotify server, with https:// (empty = later):',
    gotifyToken: 'Notifications: token of the application in Gotify (empty = later):',
    cephServer: 'Ceph health by mail: address of the mail server (empty = later):',
    cephTo: 'Ceph health by mail: who gets the mails (empty = later):',
    cephUser: 'Ceph health by mail: user name for the mail server (empty = it needs no login):',
    cephPassword: 'Ceph health by mail: password for the mail server (empty = later):',
    /** With %s, filled in by the script. */
    adminPassword: 'First password for %s, 8 characters or more (empty = later):',
    password: (id: string) => `${id}: password or token secret:`,
    witness: 'Address of the QDevice witness (empty = later):',
    export: (id: string, path: string) => `${id}: exported path on the NAS [${path}]:`,
    share: (id: string, name: string) => `${id}: name of the share [${name}]:`,
    value: (id: string, name: string) =>
      name === 'PBS-IP'
        ? 'Address of the backup server (empty = later):'
        : name === 'PBS-FINGERPRINT'
          ? 'Fingerprint of the backup server, as its script shows it:'
          : name === 'NAS-IP'
            ? `${id}: address of the NAS (empty = later):`
            : `${id}: ${name} (empty = later):`,
  },
  /** The app's own step for a joining server. */
  join: {
    done: '= %s is in the cluster %s.',
    other: 'This server is in cluster %s, not %s. Stopped.',
    wait: 'Waiting for the cluster …',
    failed:
      'The server joined, but the cluster has no quorum yet. Check the Corosync network, then run this step again.',
  },
  msg: {
    fingerprint:
      '%s has this fingerprint. Only answer “yes” if the joining server shows the same one: %s',
    askJoin: 'Let %s join the cluster now? It asks for the root password of %s, then of %s.',
    qdeviceExists: '= A QDevice is set up.',
    askQdevice:
      'Set up %s as QDevice now? This installs corosync-qnetd there and asks for its root password.',
    askQdeviceApp: 'Set up %s as QDevice now? It then has a vote in the cluster.',
    qdeviceNoKey: '! The witness %s does not take the key of this server yet.',
    sdnExists: '= SDN: %s exists',
    askSdn: 'Apply the network changes on all servers now?',
    fabricNodeExists: '= Mesh: %s is in it',
    askFabric: 'Switch on the mesh between the servers now? FRR then routes over the mesh ports.',
    zpoolExists: '= %s: pool %s exists',
    askZpool: 'Create the ZFS pool on %s from %s? Everything on these disks is lost.',
    zfsFewDisks:
      '! %s: fewer free disks of the planned type than planned. Read the server again, or create the pool by hand.',
    zfsNoRead:
      '! %s was not read with the collector, so its disks are unknown. Read it in the app (Design → Networking, “Read from servers…”; or in StrataProx under Operation → Connections) and download this script again.',
    zfsStorageLater: 'Storage %s follows once every server has the pool: run this script again.',
    storageExists: '= Storage %s is set up',
    pbsFirst:
      'Run %s on the backup server first: it shows the token secret and the fingerprint asked for here.',
    pbsLater: 'Encryption key and backup job follow once the backup server is connected.',
    keyExists: '= The encryption key exists',
    oldLocked:
      '= The backup server still has %s backups; %s of them are encrypted and need the key of before.',
    oldUnknown:
      '! pbs1 does not tell which backups it has. No key is made: a new one could not read old backups.',
    oldKeyWould: '> would ask for the old encryption key and check that it fits',
    oldKeyBad:
      '! This is no encryption key. It starts with { and ends with }, and has "data" in it.',
    oldKeyLocked:
      '! This key has a password, which Proxmox VE cannot enter. Take it off on any computer with proxmox-backup-client: proxmox-backup-client key change-passphrase <FILE> --kdf none',
    oldKeyOther: '! This key does not fit: its fingerprint is %s…, the backups need %s…',
    oldKeyUsed: '= The old key fits and is in use: the old backups can be restored.',
    oldKeySeveral:
      '! The backups were made with several keys. Those of the other keys need theirs when they are restored.',
    askNewKey:
      '%s encrypted backups cannot be read without their old key. Make a new key all the same, for the new backups?',
    jobWaits: '! No backup job yet: it waits for the encryption key.',
    jobExists: '= A backup job to pbs1 exists',
    jobThere: '= The backup job to %s (%s) exists',
    jobNoStorage: '! No backup job to %s yet: the storage is not set up.',
    noCertificate:
      '! %s: no certificate found. Copy /root/<full host name>.pem and .key there, then run this script again.',
    sshDone: '= Every server takes SSH keys only.',
    sshNoKeys:
      '! No key of an administrator is stored yet; switching passwords off would lock you out.',
    askSsh:
      '%s administrator key(s) are stored. Have you logged in with a key, and may password login be switched off on all servers?',
    manualSingle: 'Still by hand (see the plan): the second factor (page “Operation”).',
    needRoot: 'Run as root: --apply creates the cluster.',
    wouldRun: '> would run on %s: %s',
    running: '> %s: %s',
    clusterExists: '= Cluster %s exists.',
    clusterOther: 'This server is in cluster %s, not %s. Stopped.',
    optionSame: '= %s',
    joinsMissing:
      'Not in the cluster yet: %s. Run this on each of them (it asks for the root password of %s):',
    joinCommand: '  on %s: %s',
    joinsApp:
      'Not in the cluster yet: %s. Let them join in the StrataProx app, then run this script again.',
    runAgain: 'Then run this script again: it continues with the rest.',
    allJoined: '= All %s servers are in the cluster.',
    cephNetDown:
      '! The Ceph network does not answer from here: %s. Fix the network on those servers first, then run this script again.',
    cephNetDownMesh:
      '! The Ceph mesh does not answer from here: %s. Set up the mesh routing first (the fabric step of the plan), then run this script again.',
    cephInstalled: '= %s: Ceph is installed',
    cephInitDone: '= Ceph is set up (/etc/pve/ceph.conf)',
    monExists: '= %s: monitor runs',
    monWait: '  %s: waiting until its monitor is in the quorum …',
    monNoQuorum:
      '! %s: its monitor is not in the quorum after 3 minutes. Check that the servers reach each other on the Ceph network, and see journalctl -u ceph-mon@%s there. Then run this script again.',
    cephNoQuorum:
      '! Ceph does not answer within 30 seconds: its monitors have no quorum. Check ceph -s and the logs of the monitors (journalctl -u ceph-mon@NAME), then run this script again.',
    mgrExists: '= %s has a manager already',
    diskGone:
      '! %s: disk %s (serial %s) not found. Read the server again and download this script again.',
    osdsEnough: '= %s: all %s planned OSDs exist, so no other disk is used',
    osdExists: '= %s: /dev/%s is an OSD',
    osdNotPicked: '  %s: /dev/%s was not chosen',
    askFirewall: (from: string) =>
      `Switch the firewall on now? Only computers in ${from} then reach the web interface and SSH. If yours is not in there you are locked out, and it goes off again by itself.`,
    askFirewallKeep:
      'The firewall is on. Does %s still open on your computer, also after a reload? Then it stays on; without an answer it goes off again.',
    firewallIsOn: '= The firewall is switched on.',
    firewallAsks:
      'i The firewall is still off. The script asks at its end whether to switch it on.',
    firewallNotOurs:
      'i The firewall is off, and its rules are not those of the plan: read them before you switch it on.',
    firewallStaysOff:
      'i The firewall is off. To switch it on, run this script again, or do it later under “Operation”.',
    firewallNoTimer:
      '! The way back could not be prepared (systemd-run), so the firewall stays off. Run this script again.',
    firewallWayBack: 'i Without an answer the firewall goes off again after %s minutes.',
    firewallCameBack:
      '! Nobody confirmed the firewall within %s minutes, so it went off again. Check from which networks you and StrataProx come, then run this script again.',
    firewallKept: '= The firewall is switched on and stays on.',
    osdsFew: '! %s: %s of the %s planned OSDs (%s).',
    osdsNotEmpty:
      '  Not empty, so left alone: %s. To use them, first clear them: in the web interface under the server → Disks → “Wipe Disk”. Everything on them is lost. Then run this script again.',
    osdsOtherKind:
      '  Free, but of another kind than planned: %s. To use them, change the disk type in the design (Storage step) and run this script again.',
    osdsNoDisk:
      '  No other free disk of this kind was there when the server was read. Add the disks, read the server again and run this script again, or plan fewer.',
    firewallOn: '= The firewall is switched on, and its rules are as planned.',
    diskHasData:
      '! %s: /dev/%s is not empty (partitions or a file system). Skipped: this script never erases a disk.',
    askOsd: 'Create an OSD on %s /dev/%s (%s)? Everything on the disk is lost.',
    osdSkipped: '  not created',
    leftOut:
      'i Disks left out: %s. Nothing on them was changed. To use them, run this script again: it asks once more.',
    poolLater:
      'i Pool %s follows once at least 2 servers have an OSD: before that it could store nothing. Then run this script again.',
    noRead:
      '! %s was not read with the collector, so its OSD disks are unknown. Read it in the app (Design → Networking, “Read from servers…”; or in StrataProx under Operation → Connections) and download this script again, or create them by hand (pveceph osd create /dev/<disk>).',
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
    aclExists: '= Group %s has the role %s on /',
    noPassword: 'i %s has no password yet, so nobody can sign in with it',
    userExists: '= User %s exists',
    hasPassword: '= %s has a password',
    shortPassword: 'i Proxmox VE wants 8 characters or more.',
    cephMailThere: '= Ceph mails its health',
    cephMailTest: '  sending a test mail to %s …',
    later: 'Still to do by you:',
    done: 'Done. Tick the matching steps in the StrataProx plan.',
    manual: (replication: boolean, san: boolean) =>
      `Still by hand (see the plan): HA resources${replication ? ' and replication jobs' : ''} for your VMs${san ? ', the shared block storage (SAN)' : ''} and the second factor (page “Operation”).`,
  },
};

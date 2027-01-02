// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Texts of the backup server script (src/engine/pbsScript.ts). Runtime messages are printf
 * formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const pbsScript = {
  title: 'StrataProx backup server script',
  intro: [
    'Run it as root on the Proxmox Backup Server, once it is installed.',
    'Without options it only shows what it would do; with --apply it does it.',
    'It never formats a disk. Token secrets are shown once and not stored by this script.',
  ],
  options: {
    apply: 'set up the repositories, datastore, access and jobs',
    offsite: 'this is the offsite backup server: pull the copy from the first one',
  },
  sections: {
    datastore: 'Datastore',
    access: 'Access for the cluster',
    jobs: 'Pruning, garbage collection and verification',
    offsiteAccess: 'Read-only access for the offsite copy',
    copy: 'Offsite copy',
  },
  copySecret: 'Copy the value above now: it is shown only this once. Then press Enter.',
  askSystemDisk: 'Create the datastore on the system disk anyway?',
  askReuse: 'Use this datastore again, with all backups in it?',
  askNewSecret: (token: string) =>
    `The token ${token} is there already. Make a new secret for it? Only if the cluster was set up anew: a running one could no longer back up.`,
  askOwner:
    'The backups of %s guests belong to %s, so the cluster cannot see them. Hand them over to it? Only if that was the lost cluster: another one could no longer back up.',
  askPrune:
    'Pruning waits because of the old backups. Are all guests restored and running, so that old backups may be deleted again as planned?',
  askPrimary: (known: string) => `Address of the first backup server${known ? ` [${known}]` : ''}:`,
  askFingerprint: 'Its fingerprint (the script shows it there at the end):',
  askSecret: 'Secret of the token sync@pbs!offsite:',
  msg: {
    noChrony:
      '! chrony is not installed here. Enter the time servers in the program that sets the clock of this machine.',
    needRoot: 'Run as root: --apply changes this server.',
    notPbs: 'This is not a Proxmox Backup Server (proxmox-backup-manager not found).',
    exists: '= %s exists',
    tokenExists:
      '= Token %s exists. If its secret is lost: delete the token in the web interface and run this script again.',
    tokenKept:
      '= The token is made. The app hands its secret to the cluster script; it is not shown here.',
    tokenUnread: (token: string) =>
      `The secret of the new token could not be read. Delete the token ${token} in the web interface and run this step again.`,
    tokenByHand:
      '! The token %s is left out here, so that its secret is not shown in the app. Make it where the offsite server is set up: %s',
    reposDone: '= The free repository is set up.',
    reposWould: '> would add the free repository (pbs-no-subscription)',
    subscription:
      'No subscription key yet: the enterprise repository gives no updates without one. Later: run this script again.',
    oldFound: '= There is a datastore at %s already. Guests with backups in it: %s.',
    oldLeft:
      'Nothing was changed. To start with an empty one: mount another disk there, then run this script again.',
    reuseFailed:
      'The datastore could not be used again. Add it in the web interface: Add Datastore, name %s, tick “Reuse existing datastore” under Advanced. Then run this script again. The backups are still there.',
    ownerOther:
      '! The backups of %s guests belong to %s: the cluster cannot see them. With --apply the script asks whether to hand them over.',
    pruneWaits:
      '! No old backup is deleted for now: pruning waits until all guests are restored. Then run this script again.',
    notMounted: '! Nothing is mounted at %s: the backups would land on the system disk.',
    mountFirst:
      'Is there a disk with old backups? Mount it at %s and do not create it anew: that would erase them. Otherwise create the disk first: web interface → Administration → Storage/Disks → Directory or ZFS, name %s. Then run this script again.',
    remoteWould: '> would ask for the first backup server and connect to it',
    remoteAdd: '> connecting to the first backup server %s',
    remoteLater: 'Address, fingerprint and secret are all needed. Run this script again with them.',
    done: 'Done. Tick the matching steps in the StrataProx plan.',
    fingerprint: 'The cluster script asks for the token secret and this fingerprint:',
  },
};

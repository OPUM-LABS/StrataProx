// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Texts of the script that restores the guests (src/engine/restoreScript.ts). Runtime messages
 * are printf formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const restoreScript = {
  title: 'StrataProx: bring the guests back from the backups',
  intro: [
    'Run it as root on the first server, once the cluster, its storage and the backups are set up.',
    'Without options it only shows what it would do; with --apply it does it.',
    'It touches no guest that is there, and starts none. Run it again after something failed.',
  ],
  before: 'Only backups from before the chosen night (seconds since 1970).',
  newest: 'No night was chosen: the newest backup of each guest.',
  columns: 'Kind and ID, server, HA, pool, name; the first ones first.',
  sections: {
    guests: 'Guests and their backups',
    restore: 'Restore',
    access: 'Firewall rules and permissions',
  },
  access: {
    ask: 'Put %s permissions and %s firewall files back? The firewall stays off.',
    nothing: '= Everything of before is there.',
    notNow: 'The firewall rules and permissions were not put back.',
    fileThere: '= %s is there already and stays as it is',
    failed: '! This did not work: %s',
    off: '! The firewall is off. Look at the rules first, then switch it on with a console on a server open: Datacenter > Firewall > Options.',
    later:
      '! This needs a secret that StrataProx never had. Do it by hand; an API token gets a new value that has to be entered where it is used:',
    factors: '! Second factors have to be set up again by their users.',
  },
  ask: 'Restore %s guests now? This can take hours. They are not started.',
  msg: {
    needRoot: 'Run as root: --apply restores guests.',
    noBackupStorage:
      'The backup server is not connected: there is no storage pbs1. Run the cluster script first.',
    noStorage: 'The storage %s is not there yet. Run the cluster script first.',
    noList: 'The backup server does not tell which backups it has. Is it reachable?',
    noKey:
      'These backups are encrypted, and their key is missing. Run the cluster script again: it asks for the old key.',
    there: '= %s %s is there already',
    none: '! %s %s has no backup',
    late: '! %s %s only has backups from after the chosen night, the oldest from %s. If you trust it, restore it by hand: %s',
    plan: '> %s %s: backup of %s, to %s',
    otherStorage: '    its storage of before is not there: onto %s',
    would: '> would restore %s guests',
    notNow: 'Nothing was restored.',
    restoring: '> %s of %s: %s %s on %s',
    failed: '! %s %s was not restored. What is above says why.',
    bridges:
      '! These guests need a network that is not there. Choose another one in their settings before you start them:',
    someFailed: '! Not restored. Solve what the output says, then run this script again:',
    missing: '! Without a backup to restore:',
    done: 'Done. Start the guests one by one, the most important first, and look whether they work.',
  },
};

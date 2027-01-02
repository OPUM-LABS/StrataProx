// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BackupKind, BackupPart, BackupProblem, RestoreSetting, RestoreState } from '../../lib/backupTypes.ts'; // prettier-ignore

/** The backup of StrataProx itself, not that of the VMs. */
export const selfBackup = {
  title: 'Backup of StrataProx',
  intro:
    'Everything StrataProx knows, in one encrypted file: projects, connections, people and settings. This is not the backup of your VMs.',
  onlyAdmin: 'Only an administrator can back StrataProx up.',
  loading: 'One moment …',
  needPassphrase: 'Set the passphrase first: without it, nothing is backed up.',
  working: {
    making: 'A backup is being made and read back.',
    opening: 'The backup is being opened.',
    restoring: 'The backup is being restored.',
    copying: 'A backup is being copied.',
  },
  problem: {
    last: (at: string) => `The scheduled backup of ${at} did not work`,
    copy: (at: string) => `The copy of ${at} did not work`,
    again: 'StrataProx tries again by itself. “Back up now” shows at once whether it works again.',
  },
  problems: {
    folder: 'The folder of the backups is not there, or StrataProx may not write to it.',
    room: 'There is too little room in the folder of the backups.',
    check: 'The backup was written, but could not be read back. Look at the disk it lies on.',
    failed: 'Something unexpected went wrong. The log of the container says more.',
    files:
      'The files of customers are not in it: their folder is not there. If it is a network share, look whether it is mounted. Everything else is backed up.',
    unreachable: 'The other computer does not answer.',
    hostKey:
      'The other computer shows another fingerprint than the one you confirmed. If it was installed again, set it up here once more.',
    denied: 'The other computer does not let StrataProx in any more.',
    copy: 'The other computer did not take the file. Look at its free room and at the rights of the folder.',
  } satisfies Record<BackupProblem, string>,
  message: {
    title: 'The backup of StrataProx did not work',
    text: 'You find it in StrataProx under Settings → Backup of StrataProx.',
  },
  notice: 'The backup of StrataProx did not work',
  toBackup: 'To the backup',
  passphrase: {
    title: 'Passphrase',
    text: 'Every backup is encrypted with it, as the keys to your servers and all logins are in there. StrataProx does not keep it. Without it nobody can open a backup, you neither: write it down and keep it outside StrataProx.',
    since: (at: string) => `Set on ${at}.`,
    label: 'Passphrase',
    hint: (min: number) => `At least ${min} characters.`,
    repeat: 'Repeat it',
    different: 'The two are not the same.',
    suggest: 'Suggest one',
    noted: 'I have written it down outside StrataProx',
    set: 'Set the passphrase',
    change: 'Set another passphrase',
    changeText:
      'It counts for new backups. Those there are now open only with the passphrase they were made with, so keep the old one as long as you keep them.',
    done: 'The passphrase is set. New backups are encrypted with it.',
    doneFirst: (at: string) =>
      `The passphrase is set. From now on StrataProx backs itself up every night at ${at}.`,
  },
  schedule: {
    title: 'Scheduled backup',
    text: 'Every night, with everything in it. One that was missed because StrataProx was off is made up for.',
    off: 'Nothing is backed up by itself yet.',
    on: 'Back up every night',
    at: 'At',
    keep: 'How many backups to keep',
    last: 'Newest backups',
    lastHint: 'One is made every night.',
    weeks: 'And one per week, for',
    weeksUnit: 'weeks',
    months: 'And one per month, for',
    monthsUnit: 'months',
    atMost: (n: number) =>
      `At most ${n} scheduled backups. Older ones are deleted. What you make by hand stays until you delete it.`,
    folder: 'Folder',
    folderHint: 'On the computer or in the container StrataProx runs in. Empty: beside its data.',
    sameDisk:
      'The backups lie on the same disk as the data, so both are lost together. Set a folder on another disk, or a copy on another computer below.',
    free: (size: string) => `${size} free there.`,
    beside: (n: number, all: number, size: string) =>
      n === all
        ? `The ${all === 1 ? 'file' : `${all} files`} of customers (${size}) lie encrypted beside the backups, in the folder “files”, once each. Always keep both together. A backup made by hand has them inside.`
        : `${n} of ${all} files of customers (${size}) lie encrypted beside the backups, in the folder “files”. The others follow tonight. A backup made by hand has them inside.`,
    save: 'Save',
    saved: 'Saved.',
    last_ok: (at: string) => `Last scheduled backup: ${at}.`,
    none: 'The first one follows tonight.',
  },
  parts: {
    projects: {
      title: 'Projects and customers',
      text: 'With their older versions and the deleted ones.',
    },
    files: {
      title: 'Files of customers',
      text: 'What was put beside customers and projects. They make this backup larger.',
    },
    connections: {
      title: 'Connections',
      text: 'The servers StrataProx reads, with every kept night, and its key.',
    },
    people: { title: 'People', text: 'Who can sign in, with their rights.' },
    settings: { title: 'Settings', text: 'Mail and messages, certificate, logo, times.' },
    log: { title: 'Log', text: 'Who did what.' },
    deployments: { title: 'Open deployments', text: 'Servers that are being set up right now.' },
  } satisfies Record<BackupPart, { title: string; text: string }>,
  make: {
    title: 'Back up now',
    text: 'It stays until you delete it.',
    what: 'What goes in',
    all: 'Everything',
    allText: 'Best for the day everything is lost.',
    some: 'Only what I choose',
    someText: 'Single parts, customers or projects.',
    projects: 'Which projects',
    everyProject: 'All of them',
    chosen: 'Chosen ones',
    onlyUsed:
      'With chosen projects, only the connections they use go in, without the key that reads all servers.',
    button: 'Make the backup',
    done: (name: string) => `The backup is made and was read back: ${name}`,
    cancel: 'Cancel',
  },
  files: {
    title: 'Backups',
    none: 'There is none yet.',
    upload: 'Restore from a file …',
    uploadText: 'A backup from another StrataProx, or one you downloaded.',
    kinds: {
      auto: 'scheduled',
      manual: 'by hand',
      restore: 'before a restore',
      update: 'before an update',
      upload: 'added',
    } satisfies Record<BackupKind, string>,
    all: 'everything',
    some: 'chosen projects',
    otherPassphrase: (at: string) => `Opens with the passphrase set on ${at}`,
    damaged: 'Cannot be read: it is damaged or not whole.',
    restore: 'Restore …',
    download: 'Download',
    remove: 'Delete',
    removeConfirm: (at: string) => `Delete the backup of ${at}? That cannot be undone.`,
    more: (n: number) => `Show all ${n}`,
  },
  target: {
    title: 'Copy on another computer',
    text: 'After every backup StrataProx copies it over SFTP to a NAS or any computer with SSH. The files are encrypted, so nobody can read them there.',
    none: 'No copy is made yet.',
    address: 'Name or address',
    addressHint: 'With :port when it is not 22.',
    user: 'Account there',
    folder: 'Folder there',
    folderHint: 'Seen from where the account begins. It is made if it is missing.',
    look: 'Go on',
    fingerprint:
      'It shows this fingerprint. Compare it with the one on that computer, so that nobody stands in between:',
    password: 'Password of the account, once',
    passwordHint:
      'StrataProx puts its key there with it and does not keep it. The key can only transfer files.',
    byHand: 'Without the password: put this line into ~/.ssh/authorized_keys of the account there.',
    save: 'It is the same: set up and copy',
    on: (user: string, address: string, folder: string) =>
      `To ${user}@${address}, folder ${folder}.`,
    ok: (at: string) => `Last copy: ${at}.`,
    never: 'Nothing was copied yet.',
    now: 'Copy now',
    copied: 'Every backup is on the other computer.',
    off: 'Stop the copy',
    offConfirm: 'Stop copying the backups there? What is there stays.',
    change: 'Set up another one',
    there: 'Look what is there',
    onlyThere: (n: number) =>
      n === 0
        ? 'Everything that is there is here too.'
        : `Only there: ${n === 1 ? '1 backup' : `${n} backups`}.`,
    fetch: 'Bring here',
  },
  restore: {
    title: 'Restore a backup',
    of: (at: string) => `Of ${at}`,
    passphrase: 'Passphrase of this backup',
    passphraseSince: (at: string) => `The one that was set on ${at}.`,
    open: 'Open it',
    openText: 'It is only opened and compared. Nothing changes yet.',
    close: 'Close without restoring',
    how: 'What about the things that are here and in the backup?',
    ways: {
      merge: {
        title: 'Keep what is here',
        text: 'Only what is missing here comes back.',
      },
      overwrite: {
        title: 'Take the state of the backup',
        text: 'What is in both becomes as it was then. What is only here stays.',
      },
    },
    single: 'You can change every line below.',
    states: {
      new: 'missing here',
      same: 'the same here',
      older: 'an earlier version of the one here',
      newer: 'a later version of the one here',
      different: 'different here',
      gone: 'deleted here since',
    } satisfies Record<RestoreState, string>,
    goneNote:
      'What was deleted here since is not ticked. It may have been deleted for good on purpose, for example because a customer has left.',
    projects: 'Projects',
    here: (at: string) => `here from ${at}`,
    then: (at: string) => `in the backup from ${at}`,
    take: {
      keep: 'Leave as it is',
      add: 'Bring back',
      backup: 'Take the one of the backup',
      both: 'Keep both',
    },
    versionNote:
      'If you take the one of the backup, the one of today stays among the older versions of the project.',
    customers: 'Customers',
    customersNote:
      'A customer comes along with their projects. Here it is about name, mail and logo.',
    connections: 'Connections',
    nights: (n: number) => (n === 1 ? '1 night is missing here' : `${n} nights are missing here`),
    connectionHere: 'connected here',
    addNights: 'Add the missing nights',
    keys: {
      same: 'They answer at once.',
      take: 'StrataProx takes its key from the backup, so they answer at once.',
      other:
        'StrataProx has another key today, so connect each of them once more with its root password.',
    },
    people: 'People',
    peopleNote:
      'Whoever can sign in here today keeps today’s password, authenticator and rights. An old password never counts again beside them.',
    personHere: 'is here, stays as today',
    personNew: 'not here today; perhaps on purpose',
    invite: 'Invite again',
    login: 'With the login of then',
    leaveOut: 'Leave out',
    loginsNote: (at: string) =>
      `Nobody else can sign in here yet, so the logins of ${at} can come back. Leave out whoever has gone since. If somebody no longer knows the password of then, invite them again later.`,
    ownNote:
      'Your own login stays the one you sign in with now. It is another one than at the time of the backup: an authenticator entry and recovery codes from then no longer count.',
    settings: 'Settings',
    setting: {
      zone: 'Time zone',
      night: 'When the servers are read',
      mail: 'Mail server, with the password of then',
      channels: 'Other messages, with their tokens of then',
      brand: 'Licence and logo',
      start: 'What new projects begin with',
      holes: 'Search for vulnerabilities',
      certificate: 'Own certificate',
      plan: 'Schedule and passphrase of the backups',
    } satisfies Record<RestoreSetting, string>,
    snippets: 'Snippets',
    snippetsText: (n: number) =>
      n === 1 ? '1 snippet is missing here' : `${n} snippets are missing here`,
    files: 'Files of customers',
    filesText: (n: number, size: string) =>
      `${n === 1 ? '1 file is' : `${n} files are`} missing here, ${size}`,
    filesLost: (n: number) =>
      `${n === 1 ? '1 of them is' : `${n} of them are`} in the list, but not to be found: neither in the folder “files” beside the backups nor in the copy on the other computer.`,
    log: 'Log',
    logText: (n: number) => (n === 1 ? '1 entry is missing here' : `${n} entries are missing here`),
    deployments: 'Open deployments',
    deploymentsNote: 'They come back locked. Their own passphrase opens them.',
    nothing: 'There is nothing in it that is missing or different here.',
    before: 'First StrataProx makes a backup of how it is now, so you can go back.',
    button: 'Restore',
    buttonNone: 'Choose something first',
    confirm: (what: string) => `Restore this now?\n\n${what}`,
    counts: {
      projects: (n: number) => (n === 1 ? '1 project' : `${n} projects`),
      files: (n: number) => (n === 1 ? '1 file' : `${n} files`),
      snippets: (n: number) => (n === 1 ? '1 snippet' : `${n} snippets`),
      connections: (n: number) => (n === 1 ? '1 connection' : `${n} connections`),
      people: (n: number) => (n === 1 ? '1 person' : `${n} people`),
      settings: (n: number) => (n === 1 ? '1 setting' : `${n} settings`),
      customers: (n: number) => (n === 1 ? '1 customer' : `${n} customers`),
      deployments: (n: number) => (n === 1 ? '1 deployment' : `${n} deployments`),
      log: 'the log',
    },
    copyName: (day: string) => `(backup ${day})`,
    done: 'The backup is restored',
    doneText: (what: string) => `Came back: ${what}.`,
    back: (name: string) => `How it was before is in ${name}.`,
    invited: 'Pass these codes on. They are shown only now:',
    invitedUntil: (at: string) => `They work until ${at}, on the page /join of this StrataProx.`,
    failed: 'This could not be restored:',
    failedPeople:
      'People: the change was locked again meanwhile. Open the backup once more and choose only them.',
    toProjects: 'To the projects',
    finish: 'Done',
  },
  lost: {
    title: 'StrataProx was lost, and you have a backup of it?',
    go: 'Restore a backup',
  },
};

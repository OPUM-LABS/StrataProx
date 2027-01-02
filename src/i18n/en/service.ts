// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StorageRole } from '../../engine/readHistory.ts';
import type { ChannelErrorKind, ChannelKind, MailErrorKind } from '../../lib/serviceTypes.ts';

/** English texts — namespace "service": the self-hosted edition, its login page and log. */
export const service = {
  signOut: 'Sign out',
  leaving: {
    busy: 'Storing the last changes …',
    lost: (name: string) =>
      `${name}: what you entered and somebody else changed at the same time; you have not answered yet`,
    stays: (names: readonly string[]) =>
      `StrataProx does not have this yet, only this browser:\n\n${names.map((n) => `• ${n}`).join('\n')}\n\nIt stays in this browser, where others who use it can read it. It waits here until you sign in again yourself, also when somebody else signs in first. All other projects are taken out of this browser.\n\nSign out all the same?`,
    noAnswer:
      'StrataProx does not answer, so you cannot be signed out now. You are still signed in, and your projects are still in this browser. Try again once it answers.',
  },
  signedOut: {
    title: 'You are signed out',
    clear: 'Sign out of this browser',
    text: 'The login has expired, StrataProx was restarted, or an administrator changed your access. Nothing is saved any more until you sign in again. Your projects, and what was not sent yet, are still in this browser, where others who use it can read them.',
    again: 'Sign in again',
  },
  /** The panel over every page. */
  activity: {
    title: 'Activity',
    close: 'Close',
    waits: (n: number) => (n === 1 ? '1 question' : `${n} questions`),
    needs: (n: number) => (n === 1 ? '1 needs you' : `${n} need you`),
    news: (n: number) => (n === 1 ? '1 new, nothing to do' : `${n} new, nothing to do`),
    markRead: 'Mark as read',
    markOne: (what: string) => `Mark as read: ${what}`,
    markAll: 'Mark all as read',
    isNew: 'New',
    notices: {
      outdated: (name: string) => `${name}: the collector is too old`,
      outdatedText:
        'Set the connection up again, then you can read it here again. The nightly read goes on.',
      update: (name: string) => `${name}: an update for the script is there`,
      version: 'A newer StrataProx is there',
      unread: (name: string) => `${name} could not be read`,
      unsent: (name: string) => `The last message did not get through: ${name}`,
      today: (n: number) =>
        n === 1
          ? 'The last read found something to look at'
          : `The last read found ${n} things to look at`,
      toToday: 'To “Today”',
      email: 'email',
      unsentText: 'StrataProx tries again after the next nightly read.',
      toSettings: 'To the settings',
    },
    runs: (n: number) => `${n} running`,
    none: 'Nothing is running.',
    noneText:
      'What takes a while is shown here, whichever page you start it on. You can open another page meanwhile.',
    groups: {
      notices: 'Needs you',
      waiting: 'Waits for you',
      running: 'Running',
      finished: 'Finished in the last 24 hours',
      others: 'In other projects',
    },
    since: (time: string) => `since ${time}`,
    answer: 'Answer',
    show: 'Show',
    clear: 'Clear',
    hide: (what: string) => `Remove from the list: ${what}`,
    connect: (host: string) => `Connect ${host}`,
    isoAgain: (host: string) => `${host} started from the ISO again`,
    fromDisk: (host: string) => `The machine for ${host} started from its disk`,
    /** Where it comes from. */
    from: {
      connections: 'Connections',
      security: 'Security',
      deployment: 'Deployment plan',
      guests: 'VMs & containers',
      backup: 'Backup of StrataProx',
      operation: 'Operation',
    },
    script: (host: string, step: string, real: boolean) =>
      `${host}: ${step}${real ? '' : ' (only looks)'}`,
    steps: {
      check: 'check',
      setup: 'setup script',
      cluster: 'cluster script',
      join: 'join the cluster',
      read: 'read',
      backup: 'backup server script',
      disks: 'clear disks',
      restore: 'restore the guests',
    },
    asks: {
      disks: 'It asks which disks to clear.',
      erase: 'It asks whether to erase disks.',
      secret: 'It asks for a password.',
      password:
        'It does not know StrataProx yet. Enter its root password once, then it goes on by itself.',
      disk: 'Nothing was installed yet: something older answers at its address. Its card says how to go on.',
      iso: 'Remove the ISO or USB stick there, or put the disk first in the boot order. Then it goes on by itself.',
      unlock:
        'The key of the deployment is locked. The script goes on there, but StrataProx cannot follow it.',
    },
    what: {
      read: {
        stopped: (name: string) => `Reading ${name} was stopped`,
        running: (name: string) => `Reading ${name}`,
        done: (name: string) => `${name} was read`,
        failed: (name: string) => `${name} could not be read`,
      },
      readOnce: {
        stopped: (name: string) => `Reading the cluster of ${name} was stopped`,
        running: (name: string) => `Reading the cluster of ${name}`,
        done: (name: string) => `The cluster of ${name} was read`,
        failed: (name: string) => `The cluster of ${name} could not be read`,
      },
      backup: {
        running: () => 'Backing StrataProx up',
        done: () => 'StrataProx was backed up',
        failed: () => 'StrataProx was not backed up',
      },
      backupCopy: {
        running: (name: string) => `Copying the backups to ${name}`,
        done: (name: string) => `The backups were copied to ${name}`,
        failed: (name: string) => `The backups were not copied to ${name}`,
      },
      restore: {
        running: () => 'Restoring a backup of StrataProx',
        done: () => 'A backup of StrataProx was restored',
        failed: () => 'The backup of StrataProx was not restored',
      },
      oldVms: {
        running: (name: string) => `Reading the VMs of ${name}`,
        done: (name: string) => `The VMs of ${name} were read`,
        failed: (name: string) => `The VMs of ${name} could not be read`,
      },
      connect: {
        running: (name: string) => `Signing in to ${name}`,
        done: (name: string) => `Signed in to ${name}`,
        failed: (name: string) => `${name} could not be set up`,
      },
      security: {
        running: (name: string) => `Looking for vulnerabilities on ${name}`,
        done: (name: string) => `Vulnerabilities compared: ${name}`,
        failed: (name: string) => `Vulnerabilities not compared: ${name}`,
      },
      isoDownload: {
        running: (name: string) => `Downloading ${name}`,
        done: (name: string) => `${name} was downloaded`,
        failed: (name: string) => `${name} was not downloaded`,
      },
      isoUpload: {
        running: () => 'Taking in an ISO',
        done: (name: string) => `${name} was taken in`,
        failed: () => 'The ISO was not taken in',
      },
      isoBuild: {
        running: () => 'Building the ISO for the installation',
        done: () => 'The ISO for the installation is ready',
        failed: () => 'The ISO for the installation was not built',
      },
      guest: {
        running: (name: string) => `Creating ${name}`,
        done: (name: string) => `${name} was created`,
        failed: (name: string) => `${name} was not created`,
      },
      round: {
        running: (host: string) => `Working on ${host}`,
        done: (host: string) => `Step done on ${host}`,
        failed: (host: string) => `Step not done on ${host}`,
      },
      preview: {
        running: (name: string) => `Preparing ${name}`,
        failed: (name: string) => `${name} could not be prepared`,
      },
      install: {
        running: (name: string) => `Installing Proxmox VE on ${name}`,
        done: (name: string) => name,
        failed: (name: string) => name,
      },
      machine: {
        running: (name: string) => `Which server does this become? ${name}`,
        done: (name: string) => name,
        failed: (name: string) => name,
      },
      dhcp: {
        running: (card: string) => `Hands out addresses on ${card} for the installation`,
        done: (card: string) => card,
        failed: (card: string) => card,
      },
    },
  },
  /** Reading the servers of the open project, from any page. */
  reads: {
    foreign: {
      title: 'Another cluster than the one in this project',
      read: 'What was read',
      own: 'What this project has',
      cluster: (name: string) => `Cluster “${name}”`,
      cards: 'The names are the same, but not one of the network cards: these are other machines.',
      text: 'If you take it in, it replaces what StrataProx knows of these servers, and Security, Operation and the nightly reads are about the other cluster from then on.',
      leave: 'Leave it out',
      take: 'It belongs here, take it in',
      stays:
        'Leaving it out changes nothing in this project. A connected server stays under “Connections”, where the right project can take it.',
    },
    stop: 'Stop',
    stopOf: (name: string) => `Stop reading ${name}`,
    stoppedAt: (at: string) => `Stopped at ${at}. What was read last stays.`,
    title: 'Read the servers',
    text: 'Reading changes nothing on them.',
    at: (when: string) => `Read on ${when}`,
    never: 'Not read yet',
    settingUp: 'StrataProx is setting these servers up and reads them by itself.',
    servers: 'Read the servers of this project',
    devices: (n: number) => (n === 1 ? '1 other machine' : `${n} other machines`),
    other: 'Another way',
    connections: 'Connections',
    connectionsText:
      'What StrataProx reads or reminds you of: the servers, the backup server, NAS, firewalls and other devices.',
    serversTitle: 'Servers and backup server',
    serversText: 'StrataProx reads them over SSH. It changes nothing on them.',
    nightly: (at: string) => `They are also read every night at ${at}. When, and what has changed:`,
    onlyHosted: 'Only in the self-hosted StrataProx',
    onlyHostedText:
      'This version in the browser has no connection to your servers. Here you read them by hand with the collector script.',
    connectText:
      'The best way is to connect one server. StrataProx then reads all of them with one click, and every night by itself.',
    once: 'Read once with the root password, without staying connected',
    byHand: 'Read by hand with the script',
    close: 'Close',
    outdated:
      'The collector on the server is too old, so it has to be set up again before the next read.',
    away: (host: string) =>
      `${host} does not answer yet: it is out for the work on it, and StrataProx reads through it. It keeps asking by itself until ${host} is back.`,
    toConnection: 'To the connection',
    mayBeDown:
      'Perhaps this very server is down: then StrataProx knows nothing of the others either. Look at its screen, and let StrataProx ask another one:',
    undecided: (n: number) =>
      `${n === 1 ? '1 server was' : `${n} servers were`} read for the design. Look at what differs, and decide what to take over.`,
    decide: 'Show in the design',
  },
  reading: {
    /** Which script is on a server; always said, so that silence means nothing. */
    scriptState: {
      current: (at: string) => `Script on the server: up to date, checked ${at}`,
      key: (at: string) => `Key on the device: as this version needs it, checked ${at}`,
      update: 'Script on the server: an update is there',
      updateText:
        'Reading works as before. With the update, a read you stop also ends on the server, and StrataProx can check every part of the script.',
      updateGo: 'Update it',
      updateAsk: 'An administrator can update it here.',
      unknown: 'Script on the server: not known until the next read',
    },
    none: 'No server of this project is connected yet. In a cluster one server is enough: it reads the others too.',
    backupHint:
      'The Proxmox Backup Server can be connected in the same way. Then StrataProx also sees whether its datastores have room, whether its jobs run and whether the copy elsewhere is up to date.',
    others: (n: number) => `Connected for other projects (${n})`,
    othersText:
      'StrataProx reads these servers too, but they do not seem to belong to this project. Take one over only if it is a server of this cluster.',
    usedMore: 'also by projects you may not see',
    alsoUsed: (projects: string) =>
      `${projects} uses this connection too. It would no longer be read there either.`,
    usedBy: (projects: string) => `Used by: ${projects}`,
    unused: 'Used by no project',
    take: 'Use for this project',
    takeConfirm: (address: string, name: string) =>
      `Is ${address}${name ? ` (${name})` : ''} a server of the cluster in this project? From now on its reads go into this project.`,
    connect: 'Connect a server',
    cancel: 'Cancel',
    now: 'Read now',
    running: 'Reading …',
    use: 'Use the last read',
    remove: 'Remove',
    removeConfirm: (address: string) =>
      `Remove ${address} and its last read from StrataProx? The key stays on the server until you run “bash /root/strataprox-reader.sh --remove” there.`,
    never: 'Not read yet',
    lastBackup: (at: string, name: string) => `Backup server ${name}, read ${at}`,
    last: (at: string, name: string, servers: number) =>
      `${name}, ${servers} ${servers === 1 ? 'server' : 'servers'}, read ${at}`,
    someFailed: (n: number) =>
      `${n} ${n === 1 ? 'server' : 'servers'} of the cluster could not be read`,
    failedAt: (at: string) => `Attempt of ${at} failed:`,
    outdated:
      'The collector on this server is not the one of this version, so some of what it could tell is missing.',
    outdatedNow:
      'Set it up again below, then you can read it here again. The nightly read goes on.',
    outdatedAsk:
      'An administrator has to set it up again, then you can read it here again. The nightly read goes on.',
    script: 'Allow reading',
    checking: 'Checking …',
    connectText:
      'StrataProx signs in once with the root password and leaves two things on the server: the collector, and a key that can start only the collector. After that it reads without a password, also every night. The password is kept nowhere. In a cluster one server is enough to read all; a second one helps on the day the first is down.',
    compareOn: 'To compare it, run this on the console of the server:',
    connectGo: 'Connect and read',
    byHand: 'Or run a block on the server yourself',
    byHandText:
      'For servers where root may not sign in with a password. Copy the block into a root shell of the server; it leaves the same two things there. Its last line shows the fingerprint.',
    ranIt: 'The block ran there, connect',
    ranItAgain: 'The block ran there, read again',
    repair: 'Set it up again',
    repairText:
      'Enter the root password of the server once. StrataProx puts the current collector and its key there, then reads it.',
    again: 'Read again',
    removeText: (address: string) =>
      `With the root password of ${address}, StrataProx also takes its key and the collector off the server. In both cases the last reads of this server are deleted here; the project stays.`,
    removeBoth: 'Remove, also on the server',
    removeOnly: 'Only remove it here',
    printed: 'That did not work. This came back:',
    address: 'Name or address',
    startIsBackup:
      'Filled in: the backup server of the design, as it is not connected yet. For another server, enter its address.',
    addressHint: 'As StrataProx reaches it; with :port if SSH does not use 22.',
    deniedWhy:
      'It can be missing although it was there before: the server was installed again, StrataProx was set up anew, or a second StrataProx was connected to the same cluster. Only the last one connected keeps its key.',
    kinds: {
      hostKey:
        'the server has another host key than the one you confirmed. If it was installed again, connect it once more with “Connect a server”; its history stays. Otherwise someone may be in between.',
      denied: 'the server does not accept the key.',
      unreachable: 'no connection.',
      failed: 'the collector did not finish.',
      data: 'the answer is not a file of the collector.',
    },
  },
  /** The same report by other ways (service/channels.ts). */
  channels: {
    title: 'Messages by another way',
    intro:
      'The same report after the nightly read, without a mail server: to Gotify, ntfy, Apprise, Slack, Discord or an address of your own. For your own team, as it is about every customer.',
    add: 'Add a way',
    first: 'Where to?',
    kinds: {
      gotify: 'Gotify',
      ntfy: 'ntfy',
      apprise: 'Apprise',
      slack: 'Slack, Mattermost',
      discord: 'Discord',
      webhook: 'Webhook',
    } satisfies Record<ChannelKind, string>,
    about: {
      gotify: 'Your own server, with an app for the phone.',
      ntfy: 'The public ntfy.sh or your own server, with an app for the phone.',
      apprise:
        'Your own Apprise API passes it on to over a hundred services, such as Telegram, Teams or Matrix.',
      slack: 'An “incoming webhook” of Slack, Mattermost or anything that takes the same.',
      discord: 'A webhook of a Discord channel.',
      webhook: 'Any address of yours that takes JSON, such as Home Assistant, n8n or Node-RED.',
    } satisfies Record<ChannelKind, string>,
    name: 'Name',
    nameHint: 'So that you know it again.',
    url: {
      gotify: 'Address of the Gotify server',
      ntfy: 'Address of the ntfy server',
      apprise: 'Address of the configuration',
      slack: 'Address of the webhook',
      discord: 'Address of the webhook',
      webhook: 'Address',
    } satisfies Record<ChannelKind, string>,
    example: {
      gotify: 'https://gotify.example.lan',
      ntfy: 'https://ntfy.sh',
      apprise: 'https://apprise.example.lan/notify/strataprox',
      slack: 'https://hooks.slack.com/services/…',
      discord: 'https://discord.com/api/webhooks/…',
      webhook: 'https://ha.example.lan/api/webhook/…',
    } satisfies Record<ChannelKind, string>,
    plain:
      'Without https everybody on the way can read the message and the token. Only in your own network.',
    secretUrl: 'Whoever has this address can write there, so it is not shown again.',
    topic: 'Topic',
    topicHint:
      'Letters, digits, - and _. On ntfy.sh everybody who guesses it can read along: take a long one.',
    token: {
      gotify: 'Token of the application',
      other: 'Token, if it wants one',
    },
    tokenHint:
      'StrataProx needs it at night without you, so it keeps it readable in its data folder. Take one that can only send.',
    kept: 'stored, leave empty to keep it',
    says: 'What it says',
    counts: 'Only how much',
    all: 'Everything',
    countsHint:
      'Such as “2 problems, 1 task due”. No names of servers or customers leave your network.',
    allHint: 'With the names of servers, guests and customers. Best for a service of your own.',
    save: 'Save',
    saved: 'Saved. Send a test message now.',
    cancel: 'Cancel',
    change: 'Change',
    remove: 'Remove',
    removeConfirm: (name: string) =>
      `Send no more messages to “${name}”? StrataProx forgets the address and the token.`,
    test: 'Send a test message',
    sent: (name: string) => `${name} took the test message. Look whether it arrives.`,
    lastOk: (at: string) => `Last message: ${at}`,
    lastBad: (at: string) => `The message of ${at} did not get through:`,
    never: 'Nothing sent yet',
    errors: {
      connect: 'No connection.',
      certificate: 'Its certificate is not valid for its name.',
      denied: 'It does not let StrataProx in: the token is missing or wrong.',
      notFound: 'This address is not there. Is it complete?',
      refused: 'It did not take the message.',
    } satisfies Record<ChannelErrorKind, string>,
    needsToken: 'It needs a token. After another address it has to be entered again.',
    invalid: 'Please check the address, the name and the topic.',
    text: {
      testTitle: 'StrataProx: test message',
      test: 'This is the test message of StrataProx. It arrives, so the settings are right.',
    },
  },
  mail: {
    other:
      'This is the morning report of StrataProx. That a disk dies or a backup fails at that moment, Proxmox VE itself tells:',
    otherGo: 'who gets the messages of Proxmox VE',
    here: 'These messages come from Proxmox VE itself, at the moment something happens. The morning report of StrataProx is a second email:',
    hereGo: 'set it up in the settings',
    title: 'Email after the nightly read',
    intro:
      'Optional, for your own team: it names every customer. StrataProx sends what is wrong, what is due, what would be missing after a loss and what the read completed. A report about one customer only is set up on the page of that customer, under Settings.',
    setUp: 'Set up the email',
    host: 'Mail server (SMTP)',
    port: 'Port',
    security: 'Encryption',
    none: 'None',
    noneHint:
      'Everyone on the way can read the email. Only for a mail server in your own network; signing in is not possible without encryption.',
    certificate: 'The mail server needs a certificate that is valid for its name.',
    user: 'User name',
    userHint: 'Empty if the server takes email without signing in.',
    password: 'Password',
    passwordHint:
      'StrataProx needs it at night without you, so it keeps it readable in its data folder. Take an account that can only send email.',
    kept: 'stored, leave empty to keep it',
    from: 'Sender',
    to: 'Recipients',
    addTo: 'Add a recipient',
    toOf: (n: number) => `Recipient ${n}`,
    removeTo: (to: string) => (to ? `Remove ${to}` : 'Remove this field'),
    toBad: 'This is not an email address.',
    refusedTo: (who: string) =>
      `The mail server took the email, but not for: ${who}. The others get it.`,
    noMailServer: 'No mail server? Use “Messages by another way” below.',
    when: 'When',
    whenNew: 'When something is new',
    whenAlways: 'Every night',
    whenNewHint: 'What the last email said already sends no other one.',
    save: 'Save',
    saved: 'Saved. Send a test email now.',
    test: 'Send a test email',
    sending: 'Please wait …',
    sent: 'The mail server took the test email. Look whether it arrives.',
    off: 'Switch off',
    offConfirm: 'Switch the email off? StrataProx forgets the settings and the password.',
    lastOk: (at: string) => `Last email: ${at}.`,
    lastBad: (at: string) => `The email of ${at} was not sent:`,
    kinds: {
      connect: 'No connection to the mail server.',
      certificate: 'The certificate of the mail server is not valid for its name.',
      noTls: 'The mail server does not offer this encryption.',
      login: 'The mail server does not take the user name or the password.',
      refused: 'The mail server refused the email.',
      answer: 'What answers there is no mail server.',
    } satisfies Record<MailErrorKind, string>,
    text: {
      subject: (wrong: number, due: number, ready: number) => {
        const parts = [
          wrong > 0 ? (wrong === 1 ? '1 problem' : `${wrong} problems`) : '',
          due > 0 ? (due === 1 ? '1 task due' : `${due} tasks due`) : '',
          ready > 0
            ? ready === 1
              ? '1 open point for a loss'
              : `${ready} open points for a loss`
            : '',
        ].filter(Boolean);
        return `StrataProx: ${parts.join(', ') || 'all is well'}`;
      },
      unread: 'Not read tonight:',
      problems: 'Wrong:',
      stalled: 'Begun and not finished:',
      due: 'Due:',
      ready: 'Not ready for a loss yet:',
      done: 'Completed by the read:',
      well: 'All is well, nothing is due.',
      end: 'More about it in StrataProx, on the page Operation.',
      testSubject: 'StrataProx: test email',
      testBody: 'This is the test email of StrataProx. It arrives, so the settings are right.\n',
    },
  },
  history: {
    title: 'History of the servers',
    intro:
      'Once a server is connected, StrataProx reads them every night and keeps one read a day. This project takes the facts of its servers from the newest one; the plan itself stays as you made it.',
    follows: 'Servers of this project',
    none: 'None (not updated at night)',
    others: 'Connected for other projects',
    followsHint:
      'Connected under “Operation → Connections”. The facts are updated as a new version, so each night can be undone among the versions on the Projects page.',
    noServers:
      'No server is connected to StrataProx yet. Connect one under “Operation → Connections”.',
    settings: 'Which servers, when they are read, and how long it is kept',
    setText: (at: string, days: number) => `Every night at ${at}, kept for ${days} days`,
    schedule: 'Nightly read',
    at: 'Time',
    atHint: (zone: string) => `24-hour time, in the time zone of StrataProx: ${zone}.`,
    atTitle: 'Hours and minutes from 00:00 to 23:59, for example 14:30',
    useZone: (zone: string) => `Use ${zone}`,
    keep: 'Days kept',
    keepHint: 'From 7 to 730.',
    save: 'Save',
    saved: 'Saved.',
    loading: 'Loading the history …',
    empty:
      'No day is kept yet. The first one comes with the next read, at night or with “Read now”.',
    days: (n: number, from: string) =>
      `${n} ${n === 1 ? 'day' : 'days'} kept, the first from ${from}.`,
    ssds: 'SSDs',
    ssdsIntro: 'Wear as the SSD reports it, and what the server wrote to it per day.',
    noSsds: 'No SSD of these servers tells its wear.',
    storages: 'Storage space',
    fullIn: (when: string) => `full ${when}`,
    wornOut: (when: string) => `worn out ${when}`,
    /** What each storage is, under its name. */
    roles: {
      ceph: 'Ceph, on all servers: for VMs that may move',
      backup: 'Backup server',
      nas: 'NAS, for all servers',
      system: 'System disks of this server, made by the installer',
      systemFiles: 'Folder on the system disks, for example for ISOs',
    } satisfies Record<StorageRole, string>,
    noStorages: 'No storage told its space.',
    disk: 'SSD',
    storage: 'Storage',
    wear: 'Wear',
    perDay: 'GB per day',
    errors: 'Read errors',
    used: 'Used',
    shared: 'shared',
    since: (days: number) => `+${days} since the first day`,
    errorsGrew: (from: number, to: number) => `${from} → ${to}`,
    point: (day: string, value: string) => `${day}: ${value}`,
    changes: 'What changed since',
    sinceDay: 'Day',
    noChanges: 'Nothing that the history follows changed since then.',
    findingsNew: 'New findings',
    findingsGone: 'Findings that are gone',
    guestsAdded: 'Guests added',
    guestsRemoved: 'Guests removed',
    guestsMoved: 'Guests moved',
    moved: (name: string, from: string, to: string) => `${name}: ${from} → ${to}`,
    versions: 'Versions',
    version: (host: string, what: 'pve' | 'kernel', from: string, to: string) =>
      `${host}: ${what === 'pve' ? 'Proxmox VE' : 'kernel'} ${from} → ${to}`,
    serversGone: 'Servers no longer read',
    serversNew: 'Servers read since',
    unreadable: 'The read of that day could not be opened.',
  },
  failures: {
    backupKey: 'Set a passphrase for the backups first.',
    backupFolder:
      'StrataProx cannot write to this folder. It has to be there, belong to StrataProx and lie outside its own data. In a container it is a folder of the container.',
    backupBusy: 'A backup or a restore is under way. Try again in a moment.',
    backupFile: 'This is no backup of StrataProx.',
    backupDamaged: 'This backup is damaged or not whole, so nothing was taken from it.',
    backupNewer: 'This backup was made by a newer StrataProx. Update this one first.',
    backupBefore:
      'Nothing was restored: the backup of how it is now did not work, and without it there is no way back. Look at the room and the folder of the backups.',
    backupCopy:
      'The other computer did not answer as it should. Try again, or set it up once more.',
    backupShell:
      'The password is right, but the key could not be put there. Put the line below there by hand.',
    unlock: 'Password and code are needed once more.',
    inUse: 'Another project still uses this connection. Reload the page to see which one.',
    address: 'This is not a name or an IPv4 address.',
    stopped: 'The read was stopped. Nothing was changed.',
    noAnswer:
      'No SSH server answers at that address. Is the machine switched on and installed, and is the address in the design its own?',
    otherHostKey:
      'The server shows another fingerprint than the one you confirmed. If it was installed again, connect it once more with “Connect a server”.',
    known:
      'This server is connected already. If it is not in the list, look under “Connected for other projects”.',
    numberKnown: 'Another one has this number already.',
    notFound: 'StrataProx does not know this server any more.',
    busy: 'Something is running on this server already.',
    input: 'StrataProx does not accept this.',
    mailPassword: 'Enter the password of the mail account.',
    licence:
      'This is no licence of StrataProx, or something in it was changed. Take the file exactly as you got it.',
    licenceEnded: 'This licence has expired. Ask for a new one.',
    logo: 'This picture cannot be used. Take a PNG, JPG or SVG that is not too large.',
    denied: 'You do not have the right to do that. An administrator can give it to you.',
    signedOut: 'You are signed out. Reload the page to sign in again.',
    offline: 'StrataProx does not answer.',
    missing: 'This StrataProx does not have this function: it is there when it runs with a login.',
    exists: 'There is a deployment already. End it first.',
    short: 'The passphrase needs at least 12 characters.',
    passphrase: 'The passphrase is wrong.',
    dryFirst:
      'Do the dry run first. It has to be the latest run of this script, with the plan as it is now.',
    answered: 'This question is answered already, or the script no longer asks it.',
    closed: 'The key is locked. Enter the passphrase first.',
    differs:
      'The plan now has other servers, addresses or another cluster name than at the start. End this deployment and start a new one.',
    running: 'This project describes a running cluster. Only new servers can be set up.',
    addresses: 'Not every server has a management address in the plan.',
    names: 'A server or cluster name has characters that Proxmox VE does not allow.',
    password: 'The server does not take this password for root.',
    proxmox:
      'This is a Proxmox server. Connect it under “Connections” among the servers: there StrataProx reads more than its packages.',
    rootLogin:
      'The SSH server there lets nobody sign in as root, not even with a key. Allow it only for keys that can start a single command: write `PermitRootLogin forced-commands-only` into /etc/ssh/sshd_config, reload the SSH server and try again.',
    noIpFire: 'This is no IPFire. Connect another Linux machine as one.',
    noNas: 'This is neither a Synology nor a QNAP NAS. Connect it as a Linux machine.',
    trueNas:
      'This is a TrueNAS. It keeps the keys of its accounts itself: choose “TrueNAS” and put the key in there.',
    noHome:
      'This account has no folder of its own on the NAS, and the key has to go there. On Synology, switch it on: Control Panel, User & Group, Advanced, user home service. Then try again.',
    homeOpen:
      'Others may write to the folder of this account, so the SSH server takes no key from it. Sign in there with this account, run `chmod 755 ~` and try again.',
    version:
      'That is not what a version of this system looks like. Enter it as the NAS shows it, with the number of the build.',
    noSudo:
      'This account gets no root rights there with its password. Take one that may use sudo, or root, or run the block yourself.',
    noPassword: 'Set the root password for the installed servers first.',
    passwordUsed:
      'A server was installed with the root password already, so it stays the same for the others. Change it on the servers later.',
    taken: 'Another machine is assigned to this server already. Take it back first.',
    noTool:
      'Proxmox’s ISO tool is not installed in this container. It exists only for 64-bit Intel/AMD; install StrataProx there with --deploy.',
    oldIso: 'A VLAN for the installer needs a Proxmox VE ISO 9.3 or newer.',
    overlap:
      'Another project’s deployment plans a server with the same name or address. End that one first, or change the names and addresses here.',
    overlapIn: (servers: string, name: string, orphan: boolean) =>
      orphan
        ? `${servers} are planned in the deployment “${name}”, which belongs to no project any more. End it under Projects → “Deployments without a project”; without its passphrase, choose “End without removing the key” there. Or change the names and addresses here.`
        : `${servers} are planned in the deployment of the project “${name}”. Open that project and end its deployment there, or change the names and addresses here.`,
    noDhcp: 'dnsmasq is not installed. Run install.sh --deploy again.',
    dhcpTaken:
      'Another DHCP server answers on this network already. StrataProx does not start a second one there; the installer can use the one that is there.',
    dhcpRights:
      'StrataProx may not be a DHCP server here. Run install.sh --deploy again, which allows it; with Docker, use compose.host.yaml or compose.macvlan.yaml.',
    noVsphere: 'What answers there is no vCenter and no ESXi host.',
    fileNewer:
      'Somebody else has changed this file meanwhile. Copy what you wrote, close the form and open it again: then you see their state.',
    fileGone: 'Somebody else has removed this file meanwhile. You find it under “Removed”.',
    snippetGone:
      'This snippet is no longer there: somebody has deleted it. If you still need what you wrote, copy it into a new one.',
    snippetNewer:
      'Somebody else has changed this snippet meanwhile. Copy what you wrote, close it, and open it again: then you see their state.',
    filesFolder:
      'The folder for the files is not there, or StrataProx may not write into it. Nothing was changed. If it is a network share, look whether it is mounted.',
    fileSize: 'The file is larger than 200 MB. That is more than StrataProx keeps.',
    noRoom:
      'The disk of StrataProx has too little room for this. Remove ISOs you no longer need, or make the disk larger.',
    unknownIso:
      'This file is none of the Proxmox VE ISOs on Proxmox’s list. Download the ISO again from proxmox.com.',
  },
  deploy: {
    title: 'Set up servers',
    running: 'This project describes a running cluster. Only new servers can be set up.',
    /** Before the first server is touched. */
    begin: {
      title: 'Before you begin',
      time: (minutes: number) =>
        `Allow about ${minutes >= 120 ? `${minutes / 60} hours` : minutes === 60 ? 'an hour' : minutes === 90 ? 'an hour and a half' : `${minutes} minutes`}.`,
      rack: (servers: number, minutes: number) =>
        `About ${minutes} minutes of it are at the ${servers === 1 ? 'server' : `${servers} servers`} or their remote consoles: boot from the ISO, and take it out again. The rest runs from your desk.`,
      need: 'Have at hand:',
      needs: {
        rack: 'access to the servers: screen and keyboard, or their remote maintenance',
        stick: 'a USB stick from 4 GB, or a way to attach an ISO over the remote maintenance',
        dhcp: 'a network that gives the servers an address during the installation; StrataProx can do that too',
        switches: 'the switch ports, set as in the plan, or someone who does it',
        keys: 'a subscription key for each server',
        mail: 'the name and login of your mail server',
        backup: 'the backup server, with Proxmox Backup Server installed; it can also come later',
        qdevice: 'the machine for the QDevice, with Debian and SSH',
        passphrase: 'a passphrase for this deployment, which you choose below',
      },
      prepare: (steps: string) => `Still open under Prepare: ${steps}.`,
      toPrepare: 'To Prepare',
      erased: 'Nothing is erased until you assign a machine and choose its boot disks.',
      erasedHave: 'No disk is erased without a question that names it.',
    },
    /** After the end; it stays. */
    finished: {
      title: (name: string) => `The cluster ${name} is set up`,
      titleAlone: 'The server is set up',
      early: 'The deployment has ended before everything was done',
      at: (at: string) => `Ended ${at}.`,
      ready: 'You can put VMs on it now.',
      noStorage: 'The storage for VMs is not complete yet: that is what comes next.',
      earlyText: 'What it did stays. The rest is done by hand, with the steps below.',
      goOn: 'Go on with what is open',
      goVerify: 'Go on with the tests',
      goHandover: 'Go on to the handover',
      firstVm: 'Create the first VM',
      toOperation: 'To Operation',
      open: (n: number) => (n === 1 ? '1 thing is still open' : `${n} things are still open`),
      openText: 'By hand, each with its commands:',
      nothingOpen: 'Nothing is open',
      later: (n: number) =>
        n === 0 ? 'All checks are done' : n === 1 ? '1 check can wait' : `${n} checks can wait`,
      laterText: 'Best within the first days, before people rely on it:',
      more: (n: number) => `and ${n} more`,
      again: 'Set servers up again …',
      againText:
        'For a backup server that comes later, for a server that was left out, or for one that is to be installed anew. What runs is not touched before you choose it: connect the first server and what is new, then run the cluster script once more. It only makes what is missing.',
    },
    start: {
      title: 'Start a deployment',
      notKept:
        'This project is only in this browser. Move it into StrataProx first (Projects page): a deployment belongs to a project StrataProx keeps.',
      text: 'StrataProx makes a key for this deployment only. With it StrataProx acts as root on these servers, so it is stored encrypted and removed from the servers at the end.',
      iso: 'Once it is started, the ISO that installs Proxmox VE by itself is built here too.',
      servers: 'Servers in the plan',
      example:
        'These addresses are only the example of a new design. Enter your router first: Networking → What do you have?',
      noAddress: 'no address',
      passphrase: 'Passphrase',
      passphraseHint:
        'At least 12 characters. Needed again after a restart of StrataProx. It is not stored and cannot be reset.',
      repeat: 'Repeat the passphrase',
      different: 'The two passphrases are different.',
      unfinished: 'The design is not finished',
      anyway: 'Start anyway: the design is as I want it',
      button: 'Start',
      working: 'Starting …',
    },
    locked: {
      title: 'The key is locked',
      text: 'StrataProx was restarted or you locked the key. Enter the passphrase of this deployment.',
      button: 'Unlock',
      go: 'Enter the passphrase',
    },
    lock: 'Lock the key',
    already: {
      text: 'Proxmox VE is on the servers already, so no ISO is needed.',
      leftTitle: 'Something of the installation from the ISO is still open',
      assigned: (host: string) =>
        `A machine is still assigned to ${host}: at its next start from the ISO, it erases its boot disks and installs itself.`,
      installing: (host: string) =>
        `${host} is being installed from the ISO just now. Wait until it has restarted from its disk.`,
    },
    same: {
      title: (hosts: string) => `Set up ${hosts} the same way?`,
      text: 'One server is set up. StrataProx can do the same on the others, side by side: the dry run, the script, the restart. It answers these questions as you did:',
      questions: {
        updates: 'Install the updates',
        names: 'Give the network cards the names of the plan',
        network: 'Apply the new network configuration',
        restart: 'Restart the server',
      },
      yes: 'Yes',
      no: 'No',
      button: (hosts: string) => `Set up ${hosts}`,
      going: (hosts: string) => `${hosts}: being set up the same way`,
      goingText:
        'Keep this page open. Anything else the script asks waits for you, and a problem stops it.',
      byHand: 'Go on by hand',
      stopped: (hosts: string) => `${hosts}: something was different`,
      stoppedText: 'The box of that server says what. Go on there by hand.',
    },
    guide: {
      title: 'Step by step',
      steps: {
        start: 'Start',
        install: 'Install Proxmox VE',
        connect: 'Connect',
        setup: 'Set up servers',
        cluster: 'Build the cluster',
        storage: 'Storage and services',
        guests: 'Bring the guests back',
        finish: 'Compare and finish',
      },
      states: { done: 'done', now: 'now', later: 'later', open: 'something left' },
      count: (done: number, total: number) => `${done} of ${total}`,
      now: (what: string) => `Now: ${what}`,
      stepOf: (n: number, total: number, what: string) => `Step ${n} of ${total}: ${what}.`,
      go: 'Go there',
      how: 'How installing from the ISO works',
      actions: {
        start: {
          title: () => 'start the deployment',
          text: 'Choose a passphrase below. It protects the key StrataProx uses on your servers.',
        },
        unlock: {
          title: () => 'unlock the key',
          text: 'StrataProx was restarted or the key was locked. Enter the passphrase of this deployment; nothing done so far is lost.',
        },
        path: {
          title: () => 'choose how the servers get Proxmox VE',
          text: 'New machines can install it from an ISO that StrataProx builds. If it is installed already, you go straight on to connecting.',
        },
        password: {
          title: () => 'set the root password',
          text: 'Every server installed from the ISO gets it.',
        },
        network: {
          title: () => 'give the installer an address',
          text: 'A machine that boots the ISO needs a DHCP server. Choose who gives it one: StrataProx, or a DHCP server that is there already.',
        },
        iso: {
          title: () => 'build the installer ISO',
          text: 'One ISO for all servers of this deployment.',
        },
        machines: {
          title: (host: string) =>
            host
              ? `start the machine for ${host} from the ISO`
              : 'start the next machine from the ISO',
          text: 'It shows up in the list within a minute, then you assign it. Servers that are installed already can go on below meanwhile.',
        },
        assign: {
          title: () => 'assign the machine that asked',
          text: 'Choose which planned server it becomes, its management port and its boot disks. Then it installs by itself; nobody has to go back to it.',
        },
        expired: {
          title: (host: string) => `assign ${host} again`,
          text: 'The time ran out before the machine asked. Nothing is broken: take it back, assign it again and restart it from the ISO.',
        },
        asks: {
          title: (host: string) => `wait, the machine for ${host} asks again by itself`,
          text: 'Then it gets its answer and installs. At most, that takes as long as one restart of it. Leave the ISO in.',
        },
        occupied: {
          title: (host: string) => `look at the machine for ${host}: it started from its disk`,
          text: 'Something answers at the address of this server already, most likely an older Proxmox VE. The card of the server says how to go on.',
        },
        silent: {
          title: (host: string) => `look at the machine for ${host}`,
          text: 'It should ask again by itself, but has been silent for a while. The list says what to look for.',
        },
        installing: {
          title: (host: string) => `wait, ${host} is installing`,
          text: 'It reports here when it is done. Then let it start from its disk, not from the ISO.',
        },
        firstBoot: {
          title: (host: string) => `wait for the first start of ${host}`,
          text: 'It restarts now, starts from its disk and lets StrataProx in by itself; that takes a few minutes. Is the ISO first in its boot order? Then remove it now.',
        },
        isoAgain: {
          title: (host: string) => `remove the ISO or USB stick from ${host}`,
          text: 'It is installed, but started from the ISO again. It restarts by itself and goes on once the ISO is gone, or the disk is first in its boot order.',
        },
        reinstall: {
          title: (host: string) => `install ${host} again`,
          text: 'It was taken out of the cluster. “Install again” in its box makes the new machine this server. As long as the deployment is open, StrataProx does the rest.',
        },
        connect: {
          title: (host: string) => `connect ${host}`,
          text: 'StrataProx checks that the server lets it in and is still empty.',
        },
        setup: {
          title: (host: string) => `set up ${host}`,
          text: 'First the dry run, which changes nothing, then the script itself. After a restart once more, until nothing is left to change.',
        },
        create: {
          title: (host: string) => `create the cluster on ${host}`,
          text: 'First the dry run, then the script.',
        },
        join: {
          title: (host: string) => `let ${host} join the cluster`,
          text: 'The servers join one after the other.',
        },
        backup: {
          title: (host: string) => `set up the backup server ${host}`,
          text: 'The storage step connects it. Is it not there yet? Press “Later, go on without it” above its card.',
        },
        witness: {
          title: (host: string) => `prepare the QDevice witness ${host}`,
          text: 'The storage step needs it.',
        },
        services: {
          title: (host: string) => `set up storage and services on ${host}`,
          text: 'First the dry run, then the script. It asks before it erases disks.',
        },
        guests: {
          title: (host: string) => `bring the guests back, on ${host}`,
          text: 'First the dry run: it shows which backup each guest gets. Then the script, which can take hours and starts no guest.',
        },
        running: {
          title: (host: string) => `wait, a script runs on ${host}`,
          text: 'If it has a question, it asks in the box of that server.',
        },
        question: {
          title: (host: string) => `answer the script on ${host}`,
          text: 'It waits for your answer, in the box of that server.',
        },
        left: {
          title: (host: string) => `solve what is left on ${host}`,
          text: 'Its last script ran to its end, but reported problems: something of the plan is missing. The box of that server names them. Solve them, then run the script again: first its dry run.',
        },
        backupWaits: {
          title: () => 'end the deployment, or wait for the backup server',
          text: 'Everything else is set up. End it now and use the cluster: once the backup server is there, “Set servers up again …” on this page connects it and makes the steps that are open. Or leave the deployment open until then.',
        },
        leftOut: {
          title: (host: string) => `decide about what you left out, on ${host}`,
          text: 'You said no when the script asked, or left a question empty; the box of that server names what it was. To make up for it, run the script again, first its dry run: it asks once more. If disks are to stay out, plan fewer per server in the design.',
        },
        finish: {
          title: () => 'look at the result and end the deployment',
          text: 'Every server is done, and the comparison with the plan is there. Ending removes the key from the servers; then the plan goes on.',
        },
      },
      path: {
        label: 'How do the servers get Proxmox VE?',
        iso: 'StrataProx installs it',
        isoText: 'It builds one ISO; the machines install from it by themselves.',
        have: 'I install it, or they have it',
        haveText: 'With the original ISO of Proxmox. StrataProx goes on with connecting them.',
      },
      parts: {
        password: 'Root password',
        network: 'Address for the installer (DHCP)',
        iso: 'Build the ISO',
        machines: 'Boot and assign the machines',
      },
      partLocked: {
        network: 'After the root password.',
        iso: 'After the address for the installer.',
        machines: 'After the ISO is built.',
      },
      address: {
        question: 'Who gives the new servers their first address?',
        here: 'StrataProx gives out the addresses',
        hereText:
          'It has a network card in the network of the new servers. No router in between, so nothing has to be opened there.',
        there: 'The network has a DHCP server already',
        thereText:
          'For example on its router. StrataProx can be in the same network, or in another one behind that router.',
        sameNetwork: 'same network',
        servers: 'New servers',
        router: 'Router',
        internet: 'Internet',
        portsTitle: 'With a router or firewall in between, let this through',
        portsText:
          'The arrow shows who opens the connection. In the same network there is nothing to do.',
        ssh: 'StrataProx sets the servers up and reads them, over SSH.',
        asks: 'The installer asks StrataProx what to install, and reports back.',
        packages: 'Packages of Proxmox VE and Debian.',
        names: 'Names and the time, from the servers named in the plan.',
        gateway:
          'The DHCP server also gives out the gateway. In the network of the plan, its gateway address must answer, also to ping.',
        address:
          'When you build the ISO, enter the address of StrataProx as the new servers reach it, best as an IP address.',
        guide: 'The guide, with an example',
        ready: 'It is ready, go on',
        fromTo: (from: string, to: string) => `From ${from} to ${to}`,
      },
      sameStick:
        'The stick you read the servers with still works, as long as no new ISO was built since.',
      machineSteps: [
        'Write the ISO to a USB stick, or attach it over the remote maintenance (iDRAC, iLO, IPMI).',
        'Boot order: the disk first, then the ISO. An empty disk is skipped, so the machine starts from the ISO now and from its disk later, by itself. Only with an older system on the disk: the ISO first, and remove it once the machine is installed.',
        'Start the machine. It appears below within a minute. Until you assign it, it restarts now and then and asks again. That is expected, and nothing is erased.',
        'Assign it below to a planned server. It then installs by itself.',
      ],
      locked: {
        path: 'Opens once you have said how the servers get Proxmox VE.',
        servers: 'Opens as soon as the ISO is built.',
        finish: 'Opens when every server is set up.',
      },
      notInstalled: 'Waits until Proxmox VE is installed (step 2)',
      missing: {
        next: 'Next: start its machine from the ISO, then assign it',
        waits: 'Not installed yet: its machine comes later',
        assigned: 'Its machine is assigned and installs as soon as it asks again',
        silent: 'Look at its machine: it should have asked again by now',
        occupied: 'Look at its machine: it started from its disk, not from the ISO',
        installing: 'Proxmox VE is being installed; it goes on by itself',
      },
      asked: 'Next: assign its machine, which has asked',
      toMachines: 'To the machines',
      prepare: 'Prepare the installation',
      starting:
        'It starts for the first time, then StrataProx connects it by itself; there is nothing to do. If it takes longer than the time below, you can also connect it by hand.',
      needsPassword: 'Next: enter its root password once',
      track: {
        installed: 'Proxmox VE',
        connect: 'Connected',
        setup: 'Set up',
        create: 'Cluster created',
        join: 'In the cluster',
        services: 'Storage and services',
        storage: 'Storage',
        backup: 'Set up',
        done: 'Done',
      },
      again: 'Check or repeat a step',
      againText: 'Only needed when something was changed on the server or went wrong.',
    },
    auto: {
      timer:
        'If the time runs out, nothing breaks: the machine only gets no answer, so assign it again. Once it has its answer, the time no longer matters.',
      asksAgain:
        'It waits for you and asks again by itself. Assign it here, then it installs; you do not have to go back to it.',
      silent: (at: string) =>
        `Nothing heard from it since ${at}. Look at its screen or its remote maintenance. A login screen: it started from its disk with an older installation, so put the ISO first in the boot order and restart it. “Installation aborted”: type exit there.`,
      askedInVain: (at: string) =>
        `It asked again at ${at}, but StrataProx could not give it its answer. Take it back and assign it again.`,
      installedAs: (host: string) =>
        `Proxmox VE is on it already${host ? `, as ${host}` : ''}. To install it anew, assign it and start it from the ISO again; until then nothing happens to it.`,
      goesOn: (host: string) =>
        `You took it back while it was installing${host ? ` as ${host}` : ''}: that goes on, as StrataProx cannot stop it from here. To stop it, switch the machine off. You can assign it already; then start it from the ISO again.`,
      goesOnAssigned:
        'Its earlier installation may still be running. Start the machine from the ISO again: then it gets the new answer.',
      tooLateConfirm: (host: string, serial: string) =>
        `This machine (${serial}) already has its answer and is installing as ${host}. Taking it back does not stop that, and its boot disks are erased. To stop it, switch the machine off. Take it back all the same?`,
      installAgain: 'Install again',
      againConfirm: (host: string) =>
        `Install ${host} again? The machine is listed as new; assign it and restart it from the ISO. Its boot disks are erased then.`,
      againMember: (host: string) =>
        `${host} is in the cluster. Installed again it cannot simply come back: the cluster and Ceph still know the old one. “Change” → “A whole server” takes it out first, then lets the new one in. Install it again all the same?`,
      title: 'Install Proxmox VE by itself (optional)',
      text: 'For servers without Proxmox VE yet: one ISO for all of them asks StrataProx for its answer. A machine that boots it is only listed here until you assign it to a planned server; until then it restarts now and then and asks again. Once assigned, it installs with the final name and address. It reports its SSH host key at the end and lets the deploy key in at its first boot, so it needs no block by hand.',
      needs:
        'Needs a Proxmox VE ISO 9.2 or newer (9.3 when the management network has a VLAN) and a DHCP server in the network the installer starts in. From there, StrataProx must be reachable at the address given below.',
      password: 'Root password of the installed servers',
      passwordHint:
        'At least 8 characters. StrataProx keeps only its hash. Every server gets the same one; the list for the handover reminds you to set new ones.',
      repeat: 'Repeat it',
      setPassword: 'Set the password',
      changePassword: 'Change the password',
      passwordSet: 'A root password is set.',
      passwordUsed: (hosts: string) =>
        `It is set and stays the same for all servers: ${hosts} already got it. To change it, do that on the servers themselves once they are set up.`,
      mismatch: 'The two passwords differ.',
      dhcp: {
        title: 'DHCP for the installer',
        text: 'The installer needs an address before it can ask StrataProx. If the install network has no DHCP server, StrataProx can be one, on one network card only. It is off until you start it, and stops when the deployment ends.',
        card: 'Network card in the install network',
        choose: 'Choose the card …',
        defaultRoute: 'default route',
        lanWarning:
          'This card carries the default route: it is most likely your LAN. A second DHCP server there gives other machines wrong addresses. Choose the card in the install network.',
        from: 'First address',
        to: 'Last address',
        rangeHint: (n: number) =>
          `At most ${n} addresses, outside the addresses planned for the servers.`,
        gateway: 'Gateway (optional)',
        gatewayHint: 'Only if the installer must leave this network to reach StrataProx.',
        dns: 'DNS server (optional)',
        none: 'none',
        bad: {
          card: 'Choose a card.',
          range:
            'Both addresses in the card’s network, the first not after the last, and not the card’s own.',
          gateway: 'An address in the card’s network, or empty.',
          dns: 'An IPv4 address, or empty.',
        },
        check:
          'First StrataProx asks on that network whether another DHCP server answers; that takes 8 seconds.',
        start: 'Start DHCP',
        stop: 'Stop DHCP',
        running: (card: string, from: string, to: string) =>
          `DHCP runs on ${card}: ${from} to ${to}.`,
        other: (card: string) =>
          `Another project uses the DHCP server on ${card}. It answers this project’s machines too.`,
        stopped: (why: string) => `DHCP stopped by itself: ${why}`,
        leases: 'Addresses given',
        noLeases: 'None yet. Boot a machine from the ISO.',
        until: (at: string) => `until ${at}`,
        missing: 'dnsmasq is not installed: run install.sh --deploy again.',
        closedIn: {
          title: 'Docker keeps StrataProx out of the install network',
          text: 'For DHCP, the container needs the network of its host or a network card of its own (macvlan). The guide has the steps, with an example for each.',
          guide: 'Open the guide',
        },
      },
      iso: 'The installer ISO',
      isoText:
        'StrataProx builds the one ISO for all servers from a Proxmox VE ISO it keeps. Write it to a USB stick, or attach it over the remote maintenance of the servers. The token is in it: anyone who has the ISO can read it, so keep it to yourself. If the servers were read for the design, that ISO is here already, and the stick you read them with installs them too. After a deployment was ended, a new one needs a new ISO.',
      stored: 'Proxmox VE ISOs in StrataProx',
      storedHint:
        'Kept for every project, also when a deployment ends. Choose the one to build from.',
      storedOnce: 'Kept for every project, so each version is downloaded only once.',
      storedReady: 'Ready, nothing to download',
      noneStored: 'None yet: download one from Proxmox or upload one.',
      checked: 'checked against Proxmox’s list',
      unchecked: 'not on Proxmox’s list, or not reached',
      checking: 'being checked …',
      remove: 'Remove',
      removeConfirm: (name: string) =>
        `Remove ${name} from StrataProx? It is gone for every project; ISOs built from it stay.`,
      add: 'Add an ISO',
      another: 'Use another Proxmox VE ISO',
      anotherText: 'Only if you want another version, or have the ISO yourself.',
      newer: (name: string) => `Proxmox offers a newer one: ${name}`,
      source: 'From Proxmox',
      download: 'Download',
      allStored: 'StrataProx has every ISO Proxmox offers.',
      offline:
        'Proxmox’s list could not be fetched: this container may have no internet. Upload the ISO instead.',
      upload: 'Upload an ISO …',
      uploadHint:
        'One you downloaded from proxmox.com yourself, 9.2 or newer. It is checked against Proxmox’s list when the container can fetch it.',
      url: 'Address of StrataProx for the installer',
      urlHint:
        'As the new servers see it from their network. Behind a reverse proxy, that of the proxy.',
      vlan: 'VLAN of the installer (optional)',
      untagged: 'untagged',
      vlanHint:
        'Only if the port the machines boot from carries the install network tagged. Empty: untagged. Needs a Proxmox VE ISO 9.3 or newer.',
      vlanBad: 'A number from 1 to 4094, or empty.',
      vlanOld: 'This ISO is older than 9.3: its installer knows no VLAN. Choose 9.3 or newer.',
      builtVlan: (vlan: number) => `asks in VLAN ${vlan}`,
      build: 'Build the ISO',
      buildAgain: 'Build it again',
      chooseFirst: 'Choose a Proxmox VE ISO above first.',
      cancel: 'Cancel',
      downloading: (name: string, done: string, total: string) =>
        `Downloading ${name}: ${done} of ${total} …`,
      uploading: (done: string, total: string) => `Uploading ${done} of ${total} …`,
      building: (from: string) => `Building the ISO from ${from}, about a minute …`,
      failed: (kind: string, error: string) => `The ${kind} failed: ${error}`,
      kinds: { download: 'download', upload: 'upload', build: 'build' },
      built: (name: string, size: string, at: string) => `${name}, ${size}, built ${at}.`,
      notBuilt: 'Not built yet.',
      fetch: 'Download the built ISO',
      fetchAgain: 'Download again',
      noArch:
        'This container cannot build the ISO: Proxmox’s tool exists only for 64-bit Intel/AMD. Run StrataProx on such a machine to install by itself.',
      machines: 'Machines that asked',
      occupied: {
        title: (address: string) => `Something answers at ${address} already`,
        text: 'Most likely the machine started from its disk, where an older Proxmox VE is installed. Nothing was installed now, even if its console said “Installation done”: Proxmox’s installer writes that at every restart. You have two ways:',
        anew: 'Install it anew: put the ISO first in its boot order and restart it. It asks again and installs by itself; its boot disks are erased. Then put the disk first again, or remove the ISO.',
        keep: 'Keep what is on it, if nothing else runs there: connect it here with its root password.',
        connect: 'Keep it and connect',
      },
      startNext: 'Start the next machine',
      howToStart: 'How a machine starts from the ISO',
      hasIt: 'has Proxmox VE already',
      asRead: (host: string) =>
        `It was read for the design, so this is ${host}. Its port and boot disks are filled in: look at them before you assign.`,
      disksTwo: 'Exactly two of them, for the ZFS mirror of the plan.',
      disksOne: 'Exactly one of them.',
      disksBundled: 'RAID bundle, not a single disk',
      diskKept: (what: string) => `not this one, it holds: ${what}`,
      disksKept: (disks: string) =>
        `These disks of the old server must not be erased: ${disks}. Take them out before the installation starts.`,
      disksGone:
        'The boot disks you chose were not in it when it asked, so nothing was installed or erased. Take it back, choose its disks again and assign it.',
      asBefore: (host: string) =>
        `Port and boot disks are filled in as for ${host}, which is the same model. Look at them before you assign.`,
      more: (done: number, total: number, next: string) =>
        `${done} of ${total} servers are installed. Next: start the machine for ${next} from the ISO.`,
      none: 'No machine has asked yet. Boot one from the ISO; it shows up here within a minute.',
      serial: 'Serial number',
      serialWhere: 'Compare it with the tag on the front of the server.',
      portPlanned: (port: string) =>
        `In the plan: ${port}. The installer lists the ports in the same order.`,
      disksPlanned: (boot: string, data: string) =>
        `In the plan: ${boot}${data && ` Not the data disks (${data}).`}`,
      urlWrong: {
        empty: 'Enter the address first.',
        http: 'It must begin with https://.',
        here: 'This address means the machine itself: a new server would look for StrataProx on itself. Enter the address of this machine in your network.',
        invalid: 'This is not an address, e.g. https://192.0.2.20:8443.',
      },
      unknownSerial: 'no serial number',
      server: 'Becomes',
      choose: 'Choose a server …',
      choosePort: 'Choose a port …',
      port: 'Management port',
      cabled: 'cable plugged in',
      notCabled:
        'This port had no cable when the server was read. Plug it in there, or choose the port that has one: without it, the server cannot be reached after the installation.',
      disks: 'Boot disks',
      disksHint: {
        list: 'The names the installer gives the disks, separated by spaces: sda, sdb … for SATA and SAS, nvme0n1 … for NVMe. The easiest on a machine with only one kind of disk; with several kinds the order can change, so choose by model there.',
        ID_MODEL:
          'A pattern of the model, with * as wildcard, as the vendor’s list or the BIOS shows it: *BOSS* for a Dell boot module. Every disk of that model is taken.',
        ID_SERIAL:
          'A pattern of the serial number, with * as wildcard, as the BIOS or the label shows it.',
      },
      disksHintVm: {
        list: 'This is a VM: its disks are sda, sdb … on SCSI or SATA, and vda, vdb … on VirtIO Block. The VM’s hardware page shows which it has.',
        ID_MODEL:
          'A pattern of the model, with * as wildcard. Every disk of this VM has the same model, so all of them are taken, also those meant for data or Ceph. Device names are safer here.',
        ID_SERIAL:
          'A pattern of the serial number, with * as wildcard. On Proxmox VE a SCSI disk’s ends with its slot: *drive-scsi0 is the disk scsi0.',
      },
      disksMirror: 'The plan has a ZFS mirror: give two disks.',
      region:
        'The Proxmox VE installer does not know the country or the time zone of this project and would stop. Choose them under “Install Proxmox VE” first.',
      disksErased:
        'Everything on them is erased; the installer reports which ones it took and their size.',
      byName: 'Device names',
      bySerial: 'Serial number',
      byModel: 'Model',
      examples: 'Examples, not read from this machine:',
      assignConfirm: (host: string, disks: string, machine: string) =>
        `Everything on ${disks} of this machine (${machine}) is erased, and it becomes ${host}. It starts with that by itself, maybe at once. Are these its boot disks, not the ones for data?`,
      disksHow: {
        title: 'How do I find out which disks these are?',
        text: `The installer does not tell StrataProx which disks a machine has. So look once, best before the installation:
- **In the remote maintenance** (iDRAC, iLO, XClarity): Storage → Physical disks shows size, model and serial number of each.
- **On its screen:** in the installer choose “Advanced Options → Install Proxmox VE (Debug Mode)”, and type \`lsblk -o NAME,SIZE,MODEL,SERIAL\`. The two small ones of the same size are usually for the system.
- **Safest is the choice “Model”:** then the names \`sda\` or \`nvme0n1\`, which can change with every start, do not matter.
- Three servers of the same kind? Then the answer of the first is that of the others.`,
      },
      assign: 'Assign',
      release: 'Take back',
      forget: 'Forget',
      left: (minutes: number) => `${minutes} min left`,
      leftAtMost: (minutes: number) => `mostly a few minutes, at most ${minutes}`,
      expired: 'The assignment ran out before the machine asked. Take it back and assign it again.',
      installing: (minutes: number) =>
        minutes < 1 ? 'Installing, just started …' : `Installing for ${minutes} min …`,
      installingText:
        'Usually done after 2 to 15 minutes, depending on the disks. This goes on by itself as soon as the machine reports.',
      installingLong:
        'This takes longer than usual. Look at the console of the machine: if it stopped with an error, take it back and assign it again.',
      isoAgain: {
        short:
          'It started from the ISO again: remove the ISO or USB stick, or put the disk first in its boot order. Then it goes on by itself.',
        replaced: (host: string) =>
          `Is it another machine in the place of ${host}, or are its disks new? Then it is installed again:`,
        member: (host: string) =>
          `Is it another machine in the place of ${host}? The cluster and Ceph still know the old one. “Change” has the steps to take the old one out. After that, “Install again” here sets up the new one.`,
        toChange: 'Replace the server …',
      },
      reported: (at: string, disks: string) =>
        `Installed ${at}, host key known.${disks ? ` Boot disks: ${disks}.` : ''}`,
      firstBoot: (at: string) => `Started from its disk ${at}.`,
    },
    allow: {
      title: 'By hand instead: the block for a root shell',
      text: 'Not needed when you connect with the root password, or for servers installed from StrataProx’s ISO. Only for a server StrataProx may not log in to with a password: run this block in a root shell there, then connect it. It installs the key only if the server has no guests, is in no cluster and has no storage besides the installer’s. The last line shows a fingerprint.',
      script: 'Allow the deployment',
      backupText:
        'On the backup server the block installs the key only if it is a Proxmox Backup Server with no datastore besides the planned one.',
      backupScript: 'Allow it on the backup server',
    },
    stillOpen: {
      title: 'StrataProx is still setting this cluster up',
      text: 'What looks wrong or missing here may simply not be there yet. Leave updates and changes until the last server is done.',
      go: 'To the servers',
      replace: (host: string) => `The deployment is still open and can set ${host} up again`,
      replaceText: (host: string) =>
        `Take the old server out with the steps here, up to “Prepare ${host}”. From there the deployment does it: “Install again” in the box of ${host}, then its scripts, the cluster and the disks, without a command. Tick the steps here afterwards.`,
    },
    order: {
      title: 'The order',
      cluster: [
        'Every server: the setup script, first as a dry run. After a restart, again until nothing is left to change.',
        'The first server creates the cluster.',
        'The other servers join, one after the other.',
        'The first server sets up storage and services: storage, backup and security.',
        'Compare the result with the plan. The page reads the servers by itself after every script.',
      ],
      witnessStep:
        'The QDevice witness, before the storage: confirm it and let it take the first server’s key. The storage step then sets up the QDevice without a password.',
      backupStep:
        'The backup server, at any time before the storage: its script. The storage step then connects it to the cluster with the token the script made; you do not see or copy its secret.',
      hint: 'Each server shows what comes next. Servers whose turn it is not are dimmed.',
      allRan:
        'Every script has run, but not everything of the plan is there: the servers with a warning say what is missing.',
      allDone:
        'Every server is done. StrataProx has read them after the last script and compared them with the plan. If it fits, end the deployment.',
      next: {
        connect: 'Next: connect it',
        setup: 'Next: the setup script, until nothing is left to change',
        create: 'Next: create the cluster',
        join: 'Next: join the cluster',
        services: 'Next: storage and services',
        storage: 'Next: the storage',
        backup: 'Next: the backup server script, until nothing is left to change',
        restore: 'Next: bring the guests back',
        done: 'Done',
      },
      left: (n: number) =>
        n === 1
          ? 'Something is missing: the script reported 1 problem'
          : `Something is missing: the script reported ${n} problems`,
      leftOut: (n: number, hosts: string) =>
        `You left out ${n === 1 ? '1 disk' : `${n} disks`}${hosts && ` (${hosts})`}. To use ${n === 1 ? 'it' : 'them'} after all, start with the dry run here: the script asks once more`,
      gone: 'No longer in the cluster',
      goneText: (listed: boolean): string =>
        listed
          ? 'The cluster does not list it any more. With “Install again” the new machine becomes this server: StrataProx installs it, sets it up and lets it join.'
          : 'The cluster does not list it any more. Install Proxmox VE on the new machine, then connect it again.',
      fromIso: 'Started from the ISO, not from its disk',
      leftDisks: (names: string) => `Not used by Ceph, as you left them out: ${names}`,
      missing: (what: string) => `Not complete: ${what}`,
      later: (steps: string) =>
        `Left for later: ${steps}. Start with the dry run here: the script then asks once more`,
      laterTitle: (n: number) => (n === 1 ? '1 step is still open' : `${n} steps are still open`),
      laterText:
        'A question was left empty, so the script went on without it. While the deployment is open, the script can make up for it: run it once more on the first server and answer. After the end, you do these steps by hand.',
      toFirst: (host: string) => `To the script, on ${host}`,
      firewallOff:
        'The firewall is off. To switch it on, start with the dry run here: the script then asks once more',
      through: 'Through, with something left',
      open: (parts: string[]) =>
        `Still open: ${parts.join(', ')}. Start with the dry run of the setup script: the script then asks once more`,
      parts: { updates: 'the updates', network: 'the new network', restart: 'the restart' },
      waits: {
        setup: 'Done for now. The cluster follows when the other servers are set up, too',
        create: (host: string) => `Waits until ${host} has created the cluster`,
        join: (host: string) => `Waits until ${host} has joined`,
        members: 'Waits until every server has joined',
        backup: (host: string) => `Waits until the backup server ${host} is set up`,
        qdevice: (host: string) => `Waits until the QDevice witness ${host} is prepared`,
      },
      single: [
        'Dry run of the setup script, then run it. After a restart, do both again until nothing is left to change.',
        'Dry run of the storage script, then run it.',
        'Compare the result with the plan. The page reads the servers by itself after every script.',
      ],
      backupVm:
        'The backup server is a VM of the cluster, so its script runs by hand once the cluster stands.',
      backupNoAddress:
        'The backup server has no address in the plan, so it is not part of this deployment. Enter it, then its script runs by hand, or in the next deployment.',
      backupLater:
        'The backup server got its address after this deployment had begun, so its script runs by hand.',
      backupGo: 'Enter the address',
    },
    servers: {
      apply: {
        setup: 'Run the setup script',
        create: 'Create the cluster',
        services: 'Set up storage and services',
        storage: 'Run the storage script',
        backup: 'Run the backup server script',
        restore: 'Restore the guests',
      },
      backupWait:
        'Is the backup server not there yet? The storage and the services can be set up without it. Nothing is backed up until it is connected.',
      backupLater: 'Later, go on without it',
      backupPut:
        'The backup server comes later. Until it is connected, nothing is backed up. Once its script is through, the storage script runs once more and connects it.',
      backupNow: 'Wait for it after all',
      backupServer: 'Backup server',
      backup: 'Dry run: backup server script',
      restore: 'Dry run: restore the guests',
      join: 'Join the cluster',
      joined: 'In the cluster',
      read: 'Read the server',
      confirm: (script: string, host: string) =>
        `${script} on ${host}? It changes the server. It asks here before it restarts the network, erases disks or reboots.`,
      confirmJoin: (host: string, cluster: string) => `Let ${host} join the cluster ${cluster}?`,
      confirmOldDisks: (host: string, disks: string) =>
        `${host} still has disks with old data: ${disks}. The cluster script leaves them out, and nothing is lost by that: you can clear them now, or later with “Choose disks to clear …”.`,
      confirmStop: (host: string) =>
        `Stop the script on ${host}? What it was doing stays half done. Run it again later to go on.`,
      title: 'Connect and set up',
      titleIso: 'Install and set up the servers',
      text: 'Every step first checks on the server itself that it still has no guests and is in no other cluster.',
      notConnected: 'Not connected',
      serial: (serial: string) => `Serial number ${serial}`,
      dryAgain:
        'Something has changed since the dry run: the plan, or the disks of a server. StrataProx therefore repeats it now. After that, press the button once more.',
      connected: (fingerprint: string) => `Connected, ${fingerprint}`,
      noAccess: (fingerprint: string) => `Not connected, fingerprint confirmed: ${fingerprint}`,
      connect: 'Connect',
      again: 'Connect again',
      check: 'Check the server',
      setup: 'Dry run: setup script',
      create: 'Dry run: create the cluster',
      services: 'Dry run: storage and services',
      storage: 'Dry run: storage script',
      stop: 'Stop',
      fingerprint: {
        text: 'The server shows this fingerprint. It proves that StrataProx talks to your server and not to someone in between.',
        where:
          'Compare it with the last line of the block, if you ran it there. Otherwise on the server’s console:',
        trust: 'In a staging network of your own you can also trust it without comparing.',
        same: 'Trust this server and connect',
      },
      password: {
        title: (host: string) => `StrataProx needs the root password of ${host} once`,
        first:
          'That is normal the first time: the server does not know StrataProx yet. With the password StrataProx puts its key there, then it goes on by itself.',
        witness:
          'With it StrataProx signs in and lets the first server in, which the cluster script needs.',
        fromIso:
          'You did nothing wrong: the server did not take the key of StrataProx at its first start. Enter the root password you chose for the installation; StrataProx does the rest.',
        text: 'It is used for this one connection and kept nowhere.',
        without:
          'Without a password: run the block below the servers in a root shell there, then connect again.',
        label: 'Root password',
        button: 'Connect with it',
        failed: 'The block did not finish:',
      },
    },
    witness: {
      label: 'QDevice witness',
      confirmed: (fingerprint: string) => `Fingerprint confirmed: ${fingerprint}`,
      where: 'Compare it on the witness’s console:',
      next: 'Next: let it take the first server’s key',
      waits: 'Waits until the first server is connected: the witness takes its key',
      ready: 'Prepared. The storage step sets up the QDevice',
      text: 'The witness gets no key of this deployment. It gets corosync-qnetd and lets the first server in with its key, as “pvecm qdevice setup” needs it; nothing else changes there.',
      showBlock: 'Show the block for the witness',
      block: 'Prepare the witness',
      done: 'I ran it on the witness',
      rootLogin:
        'On plain Debian, root may not sign in with a password over SSH (PermitRootLogin prohibit-password). Then run the block in a root shell there instead.',
    },
    question: {
      title: 'The script asks',
      yes: 'Yes',
      no: 'No',
      send: 'Send',
      later: 'Leave for later',
      erase: (host: string) => `To erase the disks, type the name of the server: ${host}`,
      eraseButton: 'Erase and go on',
      keep: '“Do not erase” leaves everything on it as it is. The script goes on without it, and you can run this step again later: it then asks once more.',
      keepButton: 'Do not erase',
      locked: 'Unlock the key to answer.',
      waiting:
        'No connection to this server at the moment, so an answer would not arrive. StrataProx keeps trying; you can answer as soon as it is back.',
      time: (left: string) => `Time left to answer: ${left}`,
      over: 'The time to answer is over: the firewall has gone off again by itself. Either answer lets the script go on; after that you can switch it on in another run.',
      goOn: 'Go on',
      pbsSecret:
        'StrataProx no longer has the secret of the backup token: it keeps it only until it is used, and not over a restart. Choose “Leave for later”, delete the token pve@pbs!cluster in the web interface of the backup server, run its script again, then this step.',
    },
    disks: {
      found: (n: number) =>
        n === 1 ? '1 data disk still holds old data' : `${n} data disks still hold old data`,
      text: (names: string) =>
        `From an earlier installation: ${names}. The cluster script takes only empty disks and skips these. Clear those that the new cluster is to use.`,
      notHere:
        'StrataProx clears them only on servers it installed itself in this deployment, and not in a plan with a SAN. Clear them on the server.',
      choose: 'Choose disks to clear …',
      title: (host: string) => `Which disks of ${host} should be cleared?`,
      intro:
        'Everything on the chosen disks is lost and cannot be brought back. The disks of the running system are not in this list. This does not overwrite every sector: to give a disk away, erase it securely.',
      serial: (serial: string) => `serial number ${serial}`,
      noSerial: 'no serial number',
      holds: {
        zfs: (pool: string) => (pool ? `ZFS pool “${pool}”` : 'ZFS pool'),
        lvm: (group: string) => (group ? `LVM volume group “${group}”` : 'LVM volume'),
        ceph: 'Ceph OSD',
        fs: (type: string, label: string) =>
          label ? `file system ${type} “${label}”` : `file system ${type}`,
        partitions: (n: number) => (n === 1 ? '1 partition' : `${n} partitions`),
        other: 'a partition table or other data',
      },
      erase: (n: number) =>
        n === 0 ? 'Clear disks' : n === 1 ? 'Clear 1 disk' : `Clear ${n} disks`,
      none: 'Clear nothing',
      osd: {
        title: (host: string) => `Which disks of ${host} should Ceph get?`,
        intro:
          'All of them are empty. The chosen ones become Ceph disks (OSDs), and everything on them is lost. A disk you leave out stays as it is; the next run asks for it again. A disk you cleared since the last read is asked for by itself right after this.',
        use: (n: number) =>
          n === 0 ? 'Use disks' : n === 1 ? 'Use 1 disk for Ceph' : `Use ${n} disks for Ceph`,
        none: 'Use none',
        empty: 'empty',
      },
    },
    applied: { setup: 'Setup script', cluster: 'Cluster script', backup: 'Backup server script' },
    steps: {
      join: 'Join the cluster',
      read: 'Read',
      check: 'Check',
      setup: 'Dry run of the setup script',
      cluster: 'Dry run of the cluster script',
      backup: 'Dry run of the backup server script',
      disks: 'Clear data disks',
      restore: 'Restore the guests',
    },
    runAt: (step: string, at: string) => `${step}, ${at}`,
    output: 'Output',
    summary: {
      open: 'Show the output',
      show: 'Show the summary',
      full: 'Show the full output',
      problems: (n: number) => (n === 1 ? '1 problem' : `${n} problems`),
      changes: (n: number) => (n === 1 ? '1 change' : `${n} changes`),
      allRight: 'all right',
      stillOpen: 'still open',
      diff: 'Show the change',
      marks: { ok: 'Right', change: 'Change', command: 'Runs', problem: 'Problem', note: 'Note' },
    },
    noOutput: 'No output yet',
    results: {
      restarting: 'The server restarts. It is read as soon as it answers',
      waiting:
        'No connection at the moment, StrataProx keeps trying. The script does not need it and goes on, unless the server is off: then it says so here once the server is back',
      reboot: 'Finished. The server restarts now',
      outdated:
        'The server has the block of an older version. Run the block by hand there again (below the servers), then repeat this step.',
      lost: 'The server restarted or lost power while the script ran. Do the dry run again to see what is left',
      running: 'Running …',
      ok: 'Finished',
      stopped: 'Stopped',
      refused: 'Refused by the server',
      hostKey:
        'The server has another host key than the one you confirmed. If it was installed again, run the block there and connect it again; otherwise someone may be in between.',
      denied:
        'The server does not take the key of StrataProx any more. Enter its root password once above, or run the block below the servers in a root shell there.',
      unreachable: 'No connection',
      failed: 'Ended with an error',
      blocked: 'Waiting for something to be done first',
      data: 'Ended with an error',
    },
    refused: {
      pve: 'It is no Proxmox VE server, or its service pve-cluster does not run.',
      host: (name: string) =>
        `It is called ${name}, not as planned. Check the address or the host name.`,
      guests: (n: string) => `It or its cluster has guests (${n}).`,
      cluster: (name: string) => `It is in another cluster than planned (${name}).`,
      pbs: 'It is no Proxmox Backup Server.',
      datastore: (names: string) => `It has other datastores already (${names}).`,
    },
    end: {
      title: 'End the deployment',
      text: 'Removes the key from all connected servers, then deletes it with the output of all runs here.',
      keepReading: 'Keep the servers connected for Operation',
      keepReadingText: (host: string) =>
        `StrataProx then reads the servers every night and shows how they are, and you need not connect them again. For that a key stays that can start only the collector on ${host}, which only reads. In a cluster the servers share root’s keys, so it is listed on all of them. Under Connections you can take it away at any time.`,
      notRead: 'The connection for Operation could not be set up',
      notReadText:
        'The deployment has not ended. End it without the connection, and connect the servers later under Connections, with the root password.',
      button: 'End and remove the key',
      confirm: 'End the deployment? Its key and the output of all runs are deleted.',
      running: (hosts: string) =>
        `A script is running on ${hosts}: let it finish first. Only if that server was reinstalled or is gone will it never answer; ending the deployment then stops waiting for it.`,
      confirmOpen: (steps: string) =>
        `Still open, and by hand from then on:\n${steps}\n\nIf something they need comes later, such as the backup server: with “Set servers up again …” StrataProx does them then. Until it is there, nothing is backed up.`,
      confirmRunning: (hosts: string) =>
        `End the deployment? A script is still marked as running on ${hosts}; StrataProx stops following it, and if it still runs there, it may break off when the key is removed. The key and the output of all runs are deleted.`,
      left: (hosts: string) =>
        `The key could not be removed from: ${hosts}. Nothing was deleted here.`,
      leftText: 'Remove it there yourself with this command, then end the deployment:',
      force: 'End it without these servers',
      lockedText:
        'The key is locked, so StrataProx cannot remove it from the servers. Unlock it above, or without the passphrase run this command on each of them:',
      forget: 'End without removing the key',
    },
  },
  /** The page about the login itself. */
  access: {
    title: 'Settings',
    intro:
      'For StrataProx itself: your login, who else can sign in, the certificate and who is signed in. How a cluster is built is set in its project.',
    onlyService:
      'Only for StrataProx in your own network. Here on the public website there is no login.',
    noLogin: 'This StrataProx runs without a login',
    noLoginText:
      'That is so on a test page. Password, people, certificate and sign-ins are there when StrataProx runs in your own network with a login. What works without one is below.',
    unknownBrowser: 'Unknown browser',
    first: {
      title: 'First steps',
      text: 'What a new StrataProx needs once, whatever your projects are.',
      hide: 'Hide this list',
      go: 'Go there',
      optional: 'optional',
      done: 'done',
      hint: (n: number) =>
        n === 1
          ? '1 first step for StrataProx itself is left'
          : `${n} first steps for StrataProx itself are left`,
      hintGo: 'Look at them',
      recovery: {
        title: 'Make recovery codes',
        text: 'If the phone gets lost, only a reset in the container helps without them.',
      },
      zone: {
        title: 'Set the clock',
        text: (zone: string) =>
          `StrataProx goes by ${zone}, your browser by another time. The nightly read and due tasks follow its clock.`,
        use: (zone: string) => `Use ${zone}`,
      },
      backup: {
        title: 'Back StrataProx up',
        text: 'Set a passphrase, and StrataProx backs itself up every night: projects, connections, people and settings.',
        tick: 'It is backed up another way',
      },
      certificate: {
        title: 'Use your own certificate',
        text: 'Then the browsers no longer warn.',
      },
    },
    certificate: {
      title: 'Certificate',
      selfMade:
        'StrataProx made it itself, so every browser warns once. Compare the fingerprint there with this one. With a certificate of your own, no browser warns.',
      own: 'Your own. When it is renewed, put the new one in here.',
      unusable:
        'Your own certificate in the data folder cannot be used: it is damaged, or its key is missing. Put it in again, or go back to StrataProx’s own.',
      madeBy: 'Made by',
      itself: 'StrataProx',
      until: 'Valid until',
      names: 'For',
      fingerprint: 'Fingerprint (SHA-256)',
      ends: (days: number) =>
        days === 0
          ? 'It ends today. Put in a new one.'
          : `It ends in ${days === 1 ? '1 day' : `${days} days`}. Put in a new one.`,
      notCovered: (host: string) =>
        `It does not hold “${host}”, with which you opened this page, so the browser warns here.`,
      use: 'Use your own certificate',
      replace: 'Put in a new one',
      useNow: 'Use this certificate',
      how: 'From your company’s certificate authority, or from Let’s Encrypt for a name of your own. It has to hold the name or address with which you open StrataProx.',
      iso: 'An installer ISO that is built already knows the certificate of now. Build it again afterwards.',
      cert: 'Certificate',
      certHint: 'As PEM text. The certificates of its authority may follow in the same file.',
      key: 'Private key',
      keyHint: 'As PEM text, without a passphrase. It goes only to StrataProx.',
      file: 'Choose a file',
      used: 'The new certificate is in use. The browser takes it over the next time you open the page.',
      forget: 'Back to StrataProx’s own',
      forgetText: 'Your certificate and its key are deleted here. The browsers then warn again.',
      forgotten: 'StrataProx uses its own certificate again.',
      problems: {
        certificate: 'This is not a certificate as PEM text, or it is too weak.',
        key: 'This is not a private key as PEM text.',
        encrypted: 'The key has a passphrase. Put it in without one.',
        mismatch: 'The key does not belong to this certificate.',
        ended: 'This certificate is not valid today.',
      },
    },
    proof: {
      password: 'Current password',
      code: 'Code',
      codeHint:
        'From the authenticator app, or a recovery code. Each code works once: right after signing in, wait for the next one.',
      cancel: 'Cancel',
    },
    password: {
      title: 'Password',
      text: 'Changing it signs out every other browser.',
      change: 'Change the password',
      done: 'The password is changed. Every other browser is signed out.',
    },
    authenticator: {
      title: 'Authenticator',
      text: 'For another phone or app. The old one keeps working until the new one shows a right code; then every other browser is signed out.',
      change: 'Set up another authenticator',
      next: 'Next',
      scan: 'Scan this with the new app, then enter the 6 digits it shows.',
      newCode: 'Code from the new app',
      finish: 'Use the new authenticator',
      keep: 'Keep the old one',
      expired: 'This took longer than 15 minutes. Please start again.',
      done: 'The new authenticator counts from now on. You can delete the entry in the old one.',
    },
    recovery: {
      title: 'Recovery codes',
      text: 'For when the phone is lost: each one signs in once, with the password, instead of a code from the app.',
      never: 'No recovery codes yet',
      none: 'No recovery codes left',
      noneText:
        'If the phone gets lost, only a reset in the container helps then. Make some and keep them apart from the phone.',
      noneInvited:
        'If the phone gets lost, only an administrator can let you in again. Make some and keep them apart from the phone.',
      go: 'Make recovery codes',
      make: 'Make recovery codes',
      makeNew: 'Make new ones',
      left: (n: number, day: string) =>
        `${n === 1 ? '1 code is' : `${n} codes are`} left, made on ${day}.`,
      newVoid: 'New ones replace the old ones.',
      shownOnce:
        'Shown only this once. Keep them in the password manager or on paper, not only on the phone.',
      download: 'Download as a file',
      copy: 'Copy',
      copied: 'Copied',
      stored: 'I have kept them',
      fileName: 'strataprox-recovery-codes.txt',
      file: (host: string) => `Recovery codes for StrataProx (${host}). Each one works once.`,
    },
    lost: {
      title: 'You signed in with a recovery code',
      text: (left: number) =>
        `${left === 1 ? '1 code is' : `${left} codes are`} left. If the phone is lost, set up another authenticator now; that needs one more code.`,
      go: 'Set up another authenticator',
    },
    failed: {
      title: (n: number) => `${n} failed attempts since the sign-in before`,
      text: 'If that was not you, look below where they came from. After five in a row an address has to wait.',
    },
    sessions: {
      title: 'Signed in now',
      text: 'A sign-in lasts 12 hours, or until StrataProx restarts.',
      docker:
        'Docker shows its own address instead of yours. If other computers show up with the same one, StrataProx cannot tell them apart, and five wrong tries make all of them wait.',
      current: 'this browser',
      since: (at: string) => `since ${at}`,
      end: 'Sign out',
      endAll: 'Sign out every other browser',
      ended: 'That browser is signed out.',
      endedAll: 'Every other browser is signed out.',
    },
    unlock: {
      action: 'Unlock',
      text: (minutes: number) =>
        `You are asked only once: then you can change people, the certificate and backups, until nothing was changed for ${minutes} minutes.`,
      open: 'People, certificate and backups are unlocked.',
      left: (time: string) =>
        `They lock by themselves in ${time}; every change starts the time again.`,
      lock: 'Lock now',
    },
    users: {
      title: 'People',
      text: 'Everyone gets a login of their own, with a password and an authenticator that only they know. Before the first change you unlock this with your password and a code.',
      me: (name: string, role: string) => `You are signed in as ${name} (${role}).`,
      name: 'Name',
      nameHint: 'They sign in with it. Letters, digits, spaces and . _ @ -',
      role: 'What they may do',
      roles: {
        admin: {
          title: 'Administrator',
          text: 'Everything, for every customer: also set up and connect servers, and look after StrataProx and its people.',
        },
        member: {
          title: 'Chosen customers and projects',
          text: 'What you choose below, and nothing else. Nothing on the servers, nothing in StrataProx itself.',
        },
      },
      rights: {
        title: 'What they see and change',
        all: 'All customers',
        allHint: 'Those you add later, too.',
        levels: { none: 'Nothing', view: 'View', edit: 'Edit' },
        of: (name: string) => `Rights for ${name}`,
        projectsOf: (name: string) => `Projects of ${name}`,
        exceptions: (n: number) =>
          n === 1 ? '1 project is different' : `${n} projects are different`,
        nothing: 'Sees nothing yet',
        team: 'One of our team',
        teamText:
          'Also sees who did what and the notes among colleagues, prices and orders. Leave it off for somebody at the customer. Whoever may edit a project sees them there in any case.',
        copy: 'Same rights as …',
        copyHint: 'Takes over the rights of somebody else, to change them here or not.',
        copied: (name: string) => `These are the rights of ${name}. Change them if you like.`,
        needed: 'Choose at least one customer or project.',
      },
      states: { invited: 'invited, has not signed in yet', expired: 'the invitation is over' },
      add: 'Add someone',
      actions: {
        role: 'Change what they may do',
        invite: 'Invite again',
        handOver: 'Leaves, or lost the login',
        remove: 'Remove',
      },
      askRole: (name: string) => `It counts at once; ${name} stays signed in.`,
      askInvite: (name: string) =>
        `For a lost phone or password: the login of ${name} no longer counts, and a new code lets them choose another.`,
      askRemove: (name: string) =>
        `${name} is signed out at once and cannot sign in any more. Their projects stay.`,
      added: (name: string) => `${name} was added.`,
      invitedAgain: (name: string) => `${name} has a new invitation.`,
      roleChanged: (name: string) => `${name} has other rights now.`,
      removed: (name: string) => `${name} was removed.`,
      pass: (name: string) => `Pass this on to ${name}`,
      passText: (until: string) =>
        `The code is shown only now and works once, until ${until}. Best give it in person or in a message only they can read.`,
      message: (link: string, name: string, code: string) =>
        `${link}\nName: ${name}\nCode: ${code}`,
      viewer:
        'You may look at this project, not change it. An administrator can give you the right to.',
      refused: 'Not changed: you may only look at this project.',
      refusedShort: 'View only',
      own: {
        title: 'Your name',
        text: 'What you do stands under it, for example a task that is done. You can also sign in with it; “admin” goes on working.',
        save: 'Save the name',
        done: 'Your name is saved.',
      },
      onlyOne: {
        title: 'A second administrator',
        text: 'If you lose phone and recovery codes, only another administrator can invite you again without a command on the server.',
      },
      askInviteFirst: (name: string) =>
        `${name} is the account from the start. Until the new code is used, it cannot sign in. If that person leaves: whoever takes over uses the code, and enters their own name under “People” afterwards. This account always stays. Also change who is responsible on the emergency sheet, and take their SSH key off the servers.`,
      onlyLook: 'Reading the servers again is for editors and administrators.',
    },
    records: {
      title: 'Sign-ins and changes',
      text: 'The last 100, and the last 50 failed attempts. What was typed is never kept.',
      none: 'Nothing yet.',
      head: ['When', 'What', 'From', 'Browser'],
      failed: (n: number) => (n === 1 ? 'Failed attempt' : `${n} failed attempts`),
      events: {
        in: 'Signed in',
        recovery: 'Signed in with a recovery code',
        setup: 'Login set up',
        password: 'Password changed',
        authenticator: 'Another authenticator set up',
        codes: 'New recovery codes made',
        ended: 'Other browsers signed out',
        unlocked: 'Unlocked for changes',
        notUnlocked: 'Wrong password or code while signed in',
        userAdded: 'Someone was added',
        userRole: 'Rights changed',
        userInvited: 'Invited again',
        userRemoved: 'Someone was removed',
        customerAdded: 'Customer added',
        customerRemoved: 'Customer has left',
      },
      all: (n: number) => `Show all ${n}`,
    },
  },
  page: {
    name: 'Name',
    nameFirst: 'Did you set StrataProx up yourself? Leave this empty, or enter admin.',
    lostInvited:
      'If you were invited, ask an administrator to invite you again. For the first account:',
    join: 'Accept the invitation',
    joinSteps: ['Invitation', 'Password', 'Authenticator'],
    joinIntro: 'Enter the name and the code you were given.',
    joinPassword: 'Now choose the password you will sign in with. Nobody else gets to know it.',
    joinExpired:
      'This took longer than 15 minutes, or the invitation was withdrawn. Please start again.',
    invitation: 'Code of the invitation',
    login: 'Sign in',
    password: 'Password',
    code: 'Code from the authenticator app',
    setup: 'Set up the login',
    /** Names of the three steps. */
    steps: ['Setup code', 'Password', 'Authenticator'],
    done: 'done',
    setupIntro:
      'StrataProx has no login yet. With the setup code you show that you have access to where it runs. The installation ends with it; this shows it again:',
    inContainer: 'In the container',
    withDocker: 'With Docker, in the folder of compose.yaml',
    setupCode: 'Setup code',
    passwordIntro: 'The setup code is right. Now choose the password you will sign in with.',
    newPassword: (min: number) => `New password (at least ${min} characters)`,
    repeat: 'Repeat the password',
    next: 'Next',
    secondIntro:
      'Signing in also needs a code from an authenticator app, on your phone or in your password manager. Scan this with it, then enter the 6 digits it shows.',
    openApp: 'Open the authenticator app on this device',
    key: 'Or type in this key',
    noCode: 'No phone at hand?',
    recovery: 'Recovery code, instead of the code',
    qr: 'QR code for the authenticator app',
    finish: 'Finish',
    hadBackup:
      'StrataProx was lost, and you have a backup? Set up this login first; the page after it leads to the backup.',
    invited: 'I was invited and sign in for the first time',
    joined: 'I have signed in before',
    lost: 'Password or authenticator lost?',
    lostText:
      'Run this where StrataProx runs. It signs everyone out and shows a new setup code to set the login up again. Your projects stay.',
  },
  errors: {
    unlock: 'It is locked again. Enter password and code once more.',
    invitation:
      'Name or code is wrong, or the invitation is over. Ask for a new one if it does not work.',
    name: 'This name does not work. It has 1 to 40 letters, digits, spaces or . _ @ - and begins with a letter or digit.',
    taken: 'Someone has this name already.',
    unknownUser: 'This person is no longer in the list. Load the page again.',
    role: 'Your account may not do this.',
    login:
      'Password or code is wrong, or the code was used already. Each code works once: wait for the next one.',
    locked: (minutes: number) =>
      `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    busy: 'Too many sign-ins at the same time. Try again in a moment.',
    setupCode: 'This setup code is wrong. It has 16 letters and digits, none of them 0, 1, 8 or 9.',
    short: (min: number) => `The password needs at least ${min} characters.`,
    long: 'The password is too long.',
    different: 'The two passwords are different.',
    code: 'The code is wrong. Take the newest one, and check that the clocks of the phone and the container are right.',
    expired: 'This took longer than 15 minutes. Please start again with the setup code.',
  },
};

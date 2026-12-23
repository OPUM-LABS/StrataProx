/** Work on the running cluster that StrataProx leads through (engine/updateRound.ts). */
export const guided = {
  /** Over commands that run on one server. */
  on: (host: string) => `On ${host}:`,
  onAny: 'On any server of the cluster:',
  updates: {
    title: 'Install updates',
    intro:
      'One server after the other, while the guests go on running on the others. StrataProx shows every command and checks the result; you run the commands yourself.',
    introAlone:
      'With a single server the guests stop while it restarts, so choose a time when nobody needs them. StrataProx shows every command and checks the result; you run the commands yourself.',
    back: 'Back to Operation',
    section: 'Updates',
    sectionText: 'What waits on each server, as of the last read.',
    server: 'Server',
    waiting: 'Waiting',
    lookedAt: 'Last looked for',
    none: 'Up to date',
    unknown: 'Not known',
    count: (n: number) => (n === 1 ? '1 update' : `${n} updates`),
    security: (n: number) => `${n} for security`,
    restart: 'A restart is still open',
    oldScript:
      'The last read does not tell, as the collector on the server is an older one. Set the connection up again under “Health of the cluster”, or read with the current script.',
    start: 'Go server by server',
    goOn: 'Go on with the updates',
    running: (n: number, of: number) =>
      `A round of updates is open: ${n} of ${of} servers are done.`,
    guide: 'The way through the updates',
    steps: {
      before: 'Before you start',
      servers: 'Server by server',
      after: 'Finish',
    },
    now: {
      before: {
        title: 'Check that a server may be missing',
        text: 'While one restarts, the others carry everything.',
      },
      after: {
        title: 'All servers are done',
        text: 'Put the last things back and record the updates.',
      },
    },
    nowText: {
      empty: 'Then a restart hurts nobody.',
      update: 'It comes back with everything new.',
      check: 'Only a server that is well makes room for the next one.',
      back: 'After that comes the next server.',
    },
    nowServer: (host: string, what: string) => `${host}: ${what}`,
    locked: {
      servers: 'Opens when the round has started.',
      after: 'Opens when every server is done.',
      server: 'Its turn comes after the servers before it.',
    },
    progress: (n: number, of: number) => `${n} of ${of} done`,
    before: {
      oldRead: (hosts: string) =>
        `Not read in the last 24 hours: ${hosts}. Read the servers first.`,
      read: 'All servers were read in the last 24 hours.',
      well: 'The cluster is well.',
      backupsUnknown: 'Not everything about the backups is known: look at them before you go on.',
      change: 'A change to the cluster is open. Finish it first.',
      short: (host: string, gb: number) =>
        `Without ${host} there is too little RAM: about ${gb} GB are missing for its guests. Switch some off for the time.`,
      room: 'The guests of each server find room on the others.',
      twoServers:
        'With two servers and no third vote, the one left cannot start or change anything while the other restarts. The guests that run go on.',
      broken: (host: string) =>
        `${host}: apt says that packages are broken. Put that right first: apt --fix-broken install`,
      removesPve: (host: string) =>
        `${host}: the update would remove Proxmox VE itself. The package sources are wrong; correct them before anything else.`,
      looked: (host: string) =>
        `${host} has not looked for updates for days, so more may wait. Check its package sources and its subscription.`,
      silent: (hosts: string) => `What waits is not known: ${hosts}. The round works all the same.`,
    },
    beforeText: 'From the last read of the servers. What is red should be put right first.',
    readAgain: 'Read the servers again',
    noout:
      'Ceph should not move data because a server restarts. This tells it, and at the end you take it back:',
    order: (hosts: string) => `In this order, the one with the fewest guests first: ${hosts}`,
    begin: 'Start the round',
    beginAnyway: 'Start all the same',
    notWell: 'Something is still red.',
    parts: {
      empty: 'Move its guests away',
      update: 'Update and restart',
      check: 'Check',
      back: 'Bring the guests back',
    },
    empty: {
      none: 'No guest runs on it.',
      text: (n: number) => (n === 1 ? '1 guest runs on it.' : `${n} guests run on it.`),
      ha: (n: number) =>
        n === 1
          ? '1 is watched by HA and moves by itself as soon as the server is in maintenance mode.'
          : `${n} are watched by HA and move by themselves as soon as the server is in maintenance mode.`,
      move: (n: number) =>
        n === 1
          ? '1 is moved to where there is room.'
          : `${n} are moved to where there is the most room.`,
      container: 'A container restarts when it moves; a VM goes on running.',
      stop: (names: string) =>
        `Cannot move, because they use hardware or a folder of this server: ${names}. They are off until it is back.`,
      wait: 'Go on when nothing runs here any more. These show what still does:',
      done: 'The server is empty',
    },
    update: {
      waits: (n: number, security: number) =>
        security > 0
          ? `${n} updates wait, ${security} of them for security.`
          : n === 1
            ? '1 update waits.'
            : `${n} updates wait.`,
      list: 'The most important ones',
      ask: 'Before it begins, apt shows what it will do. If it wants to remove proxmox-ve, answer no and stop. When it asks about a settings file you changed, keep yours (N).',
      keep: 'Work over SSH, or in the console of the server: the web interface restarts during the update.',
      restartYes: 'The server needs a restart for its new kernel:',
      restartNo: 'No new kernel: a restart is not needed.',
      restartMaybe: 'Restart it when a new kernel was installed:',
      alone: 'All guests stop while it restarts.',
      done: 'Updated, and it runs again',
    },
    check: {
      text: 'Read the servers now; StrataProx then says whether this one is well.',
      byHand: 'Look for yourself',
      done: 'It is well',
      looked: 'I looked myself: it is well',
      anyway: 'Go on all the same',
      wrong: 'Something is not well yet. Do not go on to the next server like this.',
    },
    after: {
      notRead: 'The server was not read since its update.',
      updated: 'No update waits any more.',
      left: (n: number) => (n === 1 ? '1 update still waits.' : `${n} updates still wait.`),
      updatesUnknown: 'Whether updates still wait is not known.',
      restarted: 'It runs its newest kernel.',
      restart: (kernel: string) => `It has to restart to run its new kernel, ${kernel}.`,
      services: 'No service failed.',
      failed: (names: string) => `Failed: ${names}.`,
      servicesUnknown: 'Whether a service failed is not known.',
      quorate: 'It takes part in the cluster.',
      notQuorate: 'It has no contact with the majority of the cluster.',
      quorumUnknown: 'Whether it takes part in the cluster is not known.',
      osds: 'All disks of Ceph take part.',
      osdsDown: (n: number) =>
        n === 1 ? '1 disk of Ceph is missing.' : `${n} disks of Ceph are missing.`,
      cephUnknown: 'What Ceph says is not known.',
    },
    backText: {
      ha: 'Maintenance mode ends, and HA brings its guests back by itself.',
      move: 'The others are moved back from where they were.',
      stop: 'What was switched off starts again.',
      none: 'No guest has to come back.',
      done: 'Done with this server',
    },
    skip: 'Leave this server out',
    skipped: 'left out',
    finish: {
      noout: 'Ceph may move data again. It should soon be HEALTH_OK:',
      others:
        'The backup server and the third vote get updates too: run apt update and apt full-upgrade there as well.',
      skipped: (hosts: string) => `Left out, so their updates still wait: ${hosts}`,
      text: 'The updates are recorded in the log of the Operation page.',
      who: 'Done by',
      done: 'Finish and record',
      note: (done: number, of: number) => `${done} of ${of} servers`,
    },
    giveUp: {
      title: 'Give the round up',
      text: 'The servers that are done stay updated. This puts the cluster back as it was:',
      nothing: 'The servers that are done stay updated. Nothing has to be put back.',
      go: 'Give it up',
      keep: 'Go on with it',
    },
  },
  restore: {
    title: 'Test a restore',
    intro:
      'A backup is only worth something when it can be restored. This brings one guest back beside itself, without network, looks whether it works, and deletes the copy again. The guest itself goes on running. You run the commands yourself.',
    section: 'Restore test',
    sectionText: 'Whether the backups can really be restored, one guest at a time.',
    start: 'Test the next guest',
    goOn: 'Go on with the test',
    running: (name: string) => `A test is open: ${name}`,
    count: (n: number, of: number) => `${n} of ${of} guests have come back in a test.`,
    noGuests: 'No guest with a backup is known. Read the servers first.',
    lastTests: 'The last tests',
    ok: 'came back',
    problem: 'did not work',
    took: (minutes: number) => `${minutes} min`,
    guide: 'The way through the test',
    steps: {
      choose: 'Choose a guest',
      restore: 'Restore it, cut off',
      look: 'Start it and look',
      remove: 'Delete the copy',
    },
    now: {
      choose: {
        title: 'Choose the guest to restore',
        text: 'The one that has waited longest is chosen already.',
      },
      restore: {
        title: 'Restore the copy and cut it off',
        text: 'It must not start before its network is off.',
      },
      look: {
        title: 'Start the copy and look at it',
        text: 'Only a look inside shows that the data is there.',
      },
      remove: {
        title: 'Delete the copy',
        text: 'It takes room, and the next backup would include it.',
      },
    },
    locked: 'Opens when the step before it is done.',
    choose: {
      backup: (when: string, storage: string) => `Backup of ${when} on ${storage}`,
      unknown: 'In a backup job',
      never: 'never tested',
      tested: (day: string) => `last tested on ${day}`,
      failed: (day: string) => `did not work on ${day}`,
      suggested: 'Suggested',
      more: (n: number) => `Show ${n} more`,
      storage: 'Where the copy goes',
      storageHint: (gb: number) => `It needs room for about ${gb} GB while the test runs.`,
      volume: 'Name of the backup',
      volumeHint: 'This lists the backups of the guest; the first column is the name:',
      volumeKnown: 'The newest one. Another one works too.',
      volumeBad: 'It looks like pbs1:backup/vm/100/2026-12-20T01:00:05Z',
      noRoom: (gb: number, host: string) =>
        `No server has ${gb} GB of RAM free, not even ${host}. Choose a smaller guest, or give the copy less memory before it starts.`,
      go: 'Start the test',
    },
    restore: {
      text: (id: number) => `The copy gets the number ${id}, which nobody has.`,
      isolateTitle: 'Then, before it starts: cut it off',
      isolate:
        'This pulls its network cables and takes away the hardware and folders of the server, so that the copy cannot touch the real guest or its data. It also names it as a test.',
      check:
        'The last command shows its settings. Every line that begins with net has to end in link_down=1.',
      minutes: 'Minutes the restore took',
      minutesHint: 'Optional. Good to know for the day it counts.',
      done: 'Restored and cut off',
    },
    look: {
      text: 'Start it, open its console in Proxmox VE and sign in.',
      points:
        'Does it come up to the sign-in? Are yesterday’s files or records there? Do its services run, apart from what needs the network?',
      ask: 'These ask the copy without a network:',
      agent: 'They only work with the QEMU guest agent in it.',
      result: 'How did it go?',
      results: { ok: 'It works', problem: 'Something is wrong' },
      note: 'What did you look at?',
      noteProblem: 'What is wrong?',
      next: 'Go on to delete it',
    },
    remove: {
      text: (id: number) =>
        `The commands only delete the guest ${id} when it bears the name of the test, so a slip of the hand hits nothing else.`,
      who: 'Done by',
      done: 'Deleted: record the test',
      log: (guest: string, minutes: string) =>
        minutes ? `${guest}, restored in ${minutes} minutes` : guest,
    },
    giveUp: 'Give the test up',
    giveUpText: 'If the copy is there already, delete it first:',
    giveUpGo: 'Give it up',
    keep: 'Go on with it',
  },
  access: {
    title: 'Firewall rules and permissions',
    text: 'Who may do what in Proxmox VE, and what its firewall lets through, as of the last read. StrataProx keeps both, so they come back after a loss. It never has passwords, second factors or the values of API tokens.',
    oldScript:
      'The last read does not tell, as the collector on the server is an older one. Set the connection up again under “Health of the cluster”, or read with the current script.',
    accounts: (n: number, admins: number) =>
      `${n === 1 ? '1 account or token' : `${n} accounts and tokens`}, ${admins} of them may do everything`,
    who: 'Account',
    may: 'May',
    token: 'API token',
    off: 'switched off',
    until: (day: string) => `until ${day}`,
    nothing: 'Nothing',
    everywhere: (role: string) => `${role}, everywhere`,
    on: (role: string, path: string) => `${role} on ${path}`,
    group: (name: string) => `through the group ${name}`,
    noRules: 'No firewall rules are set.',
    rules: (n: number, files: number) =>
      `${n === 1 ? '1 firewall rule' : `${n} firewall rules`} in ${files === 1 ? '1 file' : `${files} files`}`,
    tooLong: (files: string) => `Too long to keep, so save them elsewhere: ${files}`,
  },
};

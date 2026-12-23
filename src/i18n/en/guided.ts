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
      'The last read does not tell. Connect the servers again, or read them with the current script.',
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
};

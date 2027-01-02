// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Work on the running cluster that StrataProx leads through (engine/updateRound.ts). */
export const guided = {
  /** Over commands that run on one server. */
  on: (host: string) => `On ${host}:`,
  onAny: 'On any server of the cluster:',
  /** Steps StrataProx runs itself (engine/roundScript.ts). */
  run: {
    byHand: 'Or run the commands yourself',
    allow:
      'StrataProx can run these steps itself when it may change servers, which is chosen at its installation. An administrator then has a button for each.',
    password: (host: string) => `Root password of ${host}`,
    passwordHint:
      'Kept in this open page for 30 minutes at most, so that you enter it once for the steps that follow. It is stored nowhere.',
    all: 'The other servers of the cluster have the same one',
    address: 'Its address',
    signIn: 'Sign in and begin',
    forget: 'Forget the password',
    busy: (host: string, what: string, since: string) =>
      `StrataProx is still at work on ${host}, since ${since}: “${what}”. One step at a time; the command below works meanwhile.`,
    output: 'What the server says',
    goOn: 'You can leave this page: it goes on.',
    again: 'Try again',
    do: {
      off: (host: string) => `Switch ${host} off now`,
      lists: () => 'Look for updates now',
      server: (host: string) => `Update ${host} now`,
      order: (host: string) => `Set the order on ${host} now`,
      look: (host: string) => `Allow it on ${host} now`,
      'look-off': (host: string) => `End it on ${host} now`,
      noout: () => 'Tell Ceph now',
      'noout-off': () => 'Take it back now',
      empty: (host: string) => `Move the guests off ${host} now`,
      update: (host: string) => `Install the updates on ${host} now`,
      prepare: (host: string) => `Prepare the names on ${host} now`,
      restart: (host: string) => `Restart ${host} now`,
      undo: (host: string) => `Take the names back on ${host} now`,
      back: (host: string) => `Bring the guests back to ${host} now`,
      done: (host: string) => `Tidy up on ${host} now`,
      list: () => 'Look for its backups now',
      restore: (host: string) => `Restore the copy on ${host} now`,
      start: () => 'Start the copy now',
      ask: () => 'Ask the copy now',
      remove: () => 'Delete the copy now',
      'guest-start': () => 'Start it now',
      'guest-reboot': () => 'Restart it now',
      'guest-force': () => 'Switch it off hard and start it again',
      cover: () => 'Put them into the job now',
      save: () => 'Back it up now',
    },
    doing: {
      off: (host: string) => `${host} gets the order to switch off …`,
      lists: () => 'Every server looks for updates …',
      server: (host: string) => `Updating ${host} …`,
      order: (host: string) => `Setting the order on ${host} …`,
      look: (host: string) => `The VMs on ${host} get their tag …`,
      'look-off': (host: string) => `The tag is taken away on ${host} …`,
      noout: () => 'Telling Ceph …',
      'noout-off': () => 'Telling Ceph …',
      empty: (host: string) => `The guests leave ${host} …`,
      update: (host: string) => `Installing updates on ${host} …`,
      prepare: (host: string) => `Preparing the names on ${host} …`,
      restart: (host: string) => `${host} gets the order to restart …`,
      undo: (host: string) => `Taking the names back on ${host} …`,
      back: (host: string) => `The guests come back to ${host} …`,
      done: (host: string) => `Tidying up on ${host} …`,
      list: () => 'Looking for backups …',
      restore: (host: string) => `Restoring the copy on ${host} …`,
      start: () => 'Starting the copy …',
      ask: () => 'Asking the copy …',
      remove: () => 'Deleting the copy …',
      'guest-start': () => 'It is starting …',
      'guest-reboot': () => 'It shuts down and starts again …',
      'guest-force': () => 'It is switched off and starts again …',
      cover: () => 'They get into the job …',
      save: () => 'The backup is being made …',
    },
    waits: (host: string) =>
      `${host} restarts. StrataProx waits until it is back, 20 minutes at most.`,
    reads: 'It is back. Now the servers are read …',
    readsEnd: 'All is done. One last read, so that the pages show it …',
    readsDone: 'It is done. The servers are read, so that every page knows it …',
    readsLists: 'They have looked. Now the servers are read …',
    readsNow: 'Installed, and no restart is needed. Now the servers are read …',
    ok: {
      off: 'It is switching off. StrataProx sees when it answers again.',
      lists: 'The servers have looked for updates.',
      server: 'It is updated and well.',
      order: 'The order is set.',
      look: 'It is allowed. The next read looks into them.',
      'look-off': 'StrataProx no longer looks into them.',
      noout: 'Ceph leaves the data where it is.',
      'noout-off': 'Ceph may move data again.',
      empty: 'Nothing runs on it any more.',
      update: 'The updates are installed.',
      prepare: 'The names are prepared. They count after the restart.',
      restart: 'It is back.',
      undo: 'The names are taken back.',
      back: 'All guests are back.',
      done: 'Tidied up.',
      list: 'These backups are there:',
      restore: 'The copy is there and cut off from the network.',
      start: 'The copy starts.',
      ask: 'It answers.',
      remove: 'The copy is gone.',
      'guest-start': 'It runs. Look whether its login shows.',
      'guest-reboot': 'It started again. Look whether its login shows.',
      'guest-force': 'It started again. Look whether its login shows.',
      cover: 'They are in the job.',
      save: 'The backup is made.',
    },
    result: {
      unwell:
        'It is updated and runs, but not everything about it is right or known. The check below names it; its guests stay away until you go on.',
      blocked: 'It did not go through. What the server says tells why.',
      failed: 'It stopped at an error. What the server says tells where.',
      lost: 'The connection broke, but the server may go on by itself. Try again in a moment: StrataProx then finds the step that runs.',
      password:
        'The server did not let root in with this password. It may be wrong, or the server takes keys only; then run the commands yourself.',
      noAnswer: 'The server does not answer, or it shows another host key now.',
      notBack:
        'It did not come back within 20 minutes. Look at its console. When it runs again, go on and read it in the next step.',
    },
    /** Why, in the list of activities: there is no check below it. */
    short: {
      unwell: 'It runs, but something about it was not in order, or not known.',
      blocked: 'Nothing was done, or something is left to look at.',
      failed: 'It stopped at an error.',
      lost: 'The connection broke. The server may have gone on.',
      password: 'The password was not accepted.',
      noAnswer: 'The server did not answer.',
      notBack: 'It did not come back within 20 minutes.',
    },
    /** In the list of activities: the step by its button, and that it failed. */
    notDone: (host: string, step: string) => `${host}: “${step}” did not go through`,
    nothingNew: 'Nothing was waiting: there was nothing to install.',
    /** `host`: '' = it did not have to restart. */
    settles: (host: string) =>
      `${host ? `${host} is back. ` : ''}StrataProx waits, 15 minutes at most, until this is in order:`,
    stopWaiting: 'Do not wait any longer',
    stillWrong:
      'It is updated and runs, but this is not in order. Its guests stay away until you go on.',
    checks: (host: string) => `StrataProx checks whether ${host} is well …`,
    stepwise: 'Or go step by step',
    goOnWith: (host: string) => `Go on with ${host}`,
    newKey: 'StrataProx signs in to this server for the first time.',
    back: (to: string) => `Back: ${to}`,
    backNote: 'Going back changes nothing on the servers. Every step can be run again.',
    takeIn: 'Take it in after all',
    /** Lines of the scripts; %s is filled in there. */
    script: {
      covered: '%s is in the job.',
      notCovered: '%s is not in the job.',
      coverGone:
        'The backup job %s does not answer. If it was deleted, read the servers again. Nothing was changed.',
      coverNoPerl:
        'This server lacks the Perl module JSON::PP, which reads the job. Nothing was changed. Run the command by hand on another server.',
      coverNoJob: 'The backup job %s names no guests any more. Read the servers again.',
      coverFailed: 'Proxmox VE did not take the change to the backup job.',
      orderSet: '%s: starts as number %s.',
      orderSame: '%s: starts as number %s already.',
      orderFailed: 'The order of %s could not be set.',
      lookSet: '%s: StrataProx may look into it.',
      lookSame: '%s: was allowed already.',
      lookGone: '%s: StrataProx no longer looks into it.',
      lookFailed: 'The tags of %s could not be changed.',
      noOnboot:
        '  %s does not start by itself: “Start at boot” is off. The order counts once it is on.',
      otherHost: 'This is %s, not %s. Nothing was done.',
      root: 'This needs root.',
      busy: 'StrataProx is still at work on this server: “%s”, since %s. It ends by itself. Wait for it, then try again. Nothing was done now.',
      saveNoStorage: 'The storage %s does not answer from this server. Nothing was saved.',
      saved: '%s is backed up on %s.',
      notSaved: 'The backup of %s did not go through.',
      stopped: 'The step ended without saying how.',
      noout: 'Ceph leaves the data where it is while a server restarts.',
      stopping: 'Shutting down %s',
      notStopped: '%s did not shut down.',
      moving: 'Moving %s to %s',
      notMoved: '%s could not be moved.',
      noMaintenance: 'The maintenance mode of HA could not be switched.',
      haMoves: 'HA still moves: %s',
      empty: 'Nothing runs on this server any more.',
      noAnswer:
        'The server does not say whether these run: %s. As long as it does not, nothing is restarted or switched off.',
      stillRuns: 'Still running here: %s',
      gone: '%s is not on this server any more.',
      haAway: 'HA has not brought these back: %s. Its rules may keep them where they are.',
      starting: 'Starting %s',
      notStarted: '%s did not start.',
      guestRuns: '%s runs.',
      guestOff: '%s is off. Start it instead.',
      guestGone: '%s is on no server any more.',
      guestElsewhere: '%s is on %s now. Read the servers again, then try once more.',
      noReboot: '%s did not shut down, so it was not restarted.',
      guestRestarts: '%s was shut down and starts again.',
      comesBack: 'Moving %s back from %s',
      notBack: '%s is still on %s.',
      allBack: 'All guests are back.',
      cephNotYet:
        'Ceph still makes copies of what another server missed, so no server may go away now. Nothing was done. Wait until it is well, then try again.',
      listsFailed: '%s could not load its package lists.',
      listsNew: 'Every server has looked for updates.',
      noLists: 'The package lists could not be loaded. Nothing was installed.',
      broken: 'apt cannot install the updates like this. Nothing was installed.',
      removesPve:
        'The update would remove Proxmox VE itself: the package sources are wrong. Nothing was installed.',
      updateFailed: 'The updates did not go through completely.',
      newKernel: 'A newer kernel is installed (%s): restart the server.',
      sameKernel: 'No newer kernel: a restart is not needed.',
      prepared: 'The new names are prepared already. They count after a restart.',
      renamed: 'The cards have their new names already.',
      otherNames:
        'This server has other new names already. Take those back first, then prepare it again.',
      noNicScript: 'The script for the names is not on this server, so there is nothing to do.',
      switchesOff: 'The server switches off now.',
      restarts: 'The server restarts now.',
      restored: 'The copy is there, and its network is off.',
      numberTaken:
        'A guest with the number %s is there already, and it is not this test. Nothing was done.',
      notRestored: 'The backup could not be restored.',
      notCutOff: 'The copy still has a network. Do not start it.',
      noCopy: 'The copy %s is not there.',
      started: 'The copy %s runs. Open its console in Proxmox VE.',
      noAgent: 'The QEMU guest agent does not answer. The copy may still start, or has none.',
      notOurs: 'The guest %s is not the copy of this test. Nothing was deleted.',
      removed: 'The copy is gone.',
    },
  },
  maintenance: {
    nooutStill:
      'Ceph is still told to leave its data where it is (noout), as of the last read. Until that is taken back, it makes no missing copies again. The button for it stands above.\n\nFinish all the same?',
    isOff: (host: string, at: string) => `${host} is off since ${at}. Do your work.`,
    isBack: (host: string, at: string) => `${host} answers again: read on ${at}.`,
    toChange: 'Back to the change',
    title: (host: string) => `Take ${host} out for maintenance`,
    short: 'Take it out for maintenance',
    card: 'Take a server out for maintenance',
    cardText:
      'To clean it, move it or change a part: its guests go to the other servers, you do your work, and everything comes back.',
    intro:
      'Its VMs go to the other servers and keep running, containers restart when they move. What cannot move is off as long as you work on it. At the end StrataProx checks the server, and the guests come back.',
    guide: 'The way through the maintenance',
    did: 'What did you do?',
    didHint: 'One line for the documents, such as “RAM from 256 to 384 GB”.',
    finished: (host: string) => `The maintenance of ${host} is finished`,
    begin: 'Take it out',
    beforeText: 'While this server is away, the others carry everything. As of the last read:',
    beforeNow: 'While this one is away, the others carry everything.',
    locked: {
      servers: 'Opens when you take the server out.',
      after: 'Opens when the guests are back.',
    },
    otherRound: 'Something else is open: finish it first.',
    server: 'The server',
    work: 'Your work',
    now: {
      title: 'Do your work on the server',
      text: 'Look once more that no guest runs on it: then nobody notices when it is off.',
      full: 'Guests still ran on it. Look before you switch it off.',
      off: 'It is off. Do your work, then switch it on again.',
      on: 'It answers again. If the work is done, go on: StrataProx checks it.',
      back: 'Then everything is as it was before.',
    },
    stillText: (names: string) =>
      `These still ran on it when you went on: ${names}. Switched off, they stop at once, or HA starts them again elsewhere. Go back one step, or move them by hand first.`,
    workText: [
      'In the web interface, no guest under this server has a green arrow. Then it may restart or be switched off. What lies on its own disks, such as a shared folder, is away as long as it is off.',
      'Switch it off here, not at the power button. Then do your work.',
      'Switch it on again and wait until its web interface answers.',
    ],
    done: 'The work is done, and it is on again',
    after: {
      title: 'The server is back',
      text: 'Put the last things back.',
    },
    /** Before it begins. */
    through: (host: string) =>
      `StrataProx reads the cluster through ${host}. While ${host} is off or restarts, it cannot see anything, and goes on by itself afterwards.`,
    finish: 'Finish the maintenance',
    finishSeen: 'If a step above did not go through, do it by hand before you finish.',
    finishText:
      'Look in the web interface whether the guests are where they were. If a step above did not go through, do it by hand before you finish.',
  },
  updates: {
    title: 'Install updates',
    intro:
      'One server after the other, while the guests go on running on the others. StrataProx checks the result of each step before the next one begins.',
    introAlone:
      'With a single server the guests stop while it restarts, so choose a time when nobody needs them. StrataProx checks the result.',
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
      'The last read does not tell, as the collector on the server is an older one. Set the connection up again under “Connections”, or read with the current script.',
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
      changeThis: (name: string, step: string) => `This belongs to the change “${name}”: ${step}.`,
      changeOther: (name: string) =>
        `The change “${name}” is open, and this maintenance is none of its steps. Look whether the two get into each other's way.`,
      change: 'A change to the cluster is open. Finish it first.',
      changeBegun: (name: string) =>
        `The change “${name}” is open, and nothing of it is done on the servers yet. It can wait until the updates are in.`,
      changeWaits: (name: string, what: string) =>
        `The change “${name}” is open and waits${what ? ` for: ${what}` : ''}. Updates can go in meanwhile.`,
      short: (host: string, gb: number) =>
        `Without ${host} there is too little RAM: about ${gb} GB are missing for its guests. Switch some off for the time.`,
      room: 'The guests of each server find room on the others.',
      roomOthers: 'All other guests find room on the servers that stay.',
      off: (names: string) =>
        `These cannot move and are off while their server is away: ${names}. Tell whoever works with them.`,
      twoServers:
        'With two servers and no third vote, the one left cannot start or change anything while the other restarts. The guests that run go on.',
      broken: (host: string) =>
        `${host}: apt says that packages are broken. Put that right first: apt --fix-broken install`,
      removesPve: (host: string) =>
        `${host}: the update would remove Proxmox VE itself. The package sources are wrong; correct them before anything else.`,
      looked: (host: string) =>
        `${host} has not looked for updates for days, so more may wait. Check its package sources and its subscription.`,
      away: (hosts: string) =>
        `${hosts} is off. Never take another server out now: the others would lose the majority, and everything would stop. First it has to come back, or be replaced.`,
      awayOne: (hosts: string) =>
        `${hosts} is off already. With one more server away, the others lose the majority and everything stops. First it has to come back, or be replaced.`,
      silent: (hosts: string) => `What waits is not known: ${hosts}. The round works all the same.`,
    },
    beforeText: 'From the last read of the servers. What is red should be put right first.',
    noout:
      'Ceph should not move data because a server is away for a while. This tells it, and at the end you take it back:',
    order: (hosts: string) => `In this order, the one with the fewest guests first: ${hosts}`,
    begin: 'Start the round',
    beginAnyway: 'Start all the same',
    notWell: 'Something is still red.',
    whole: {
      short: 'One click does all of it.',
      text: 'One click does all of it: the guests move away, the updates are installed, the server restarts if it has to, StrataProx checks it and brings the guests back. It stops at whatever is not right.',
      alone:
        'One click does all of it: the updates are installed, the server restarts if it has to, and StrataProx checks it. All guests stop while it restarts.',
      confirm: (names: string) => `These guests are off while the server is updated: ${names}`,
      restarts: (names: string) =>
        `These containers restart when they move, and are away for a moment: ${names}`,
      goOn: 'Go on?',
      confirmAlone: 'All guests stop while this server restarts.\n\nGo on?',
      stopped: 'It stopped here. Solve it, then go on: what is done is not done again.',
    },
    nothing: {
      unsure: 'At the last good read nothing waited, but reading failed since then',
      unsureText:
        'Look under “Connections” why, and read the servers again. How it is now is not known.',
      title: 'Nothing waits: all servers are up to date',
      text: 'There is nothing to do. Going through the servers would only move guests for no reason.',
      anyway: 'Go through the servers all the same',
    },
    rest: {
      title: (hosts: string) => `Nothing waits on ${hosts}`,
      text: 'They need not be gone through.',
      leaveOut: 'Leave them out',
    },
    asOf: (at: string) => `As of the read on ${at}.`,
    lookedText:
      'Each server looks for updates by itself, usually once a day. What came out since then is not in the table yet.',
    parts: {
      empty: 'Move its guests away',
      update: 'Update and restart',
      check: 'Check',
      back: 'Bring the guests back',
    },
    empty: {
      unsure:
        'The last read found hardly any of the guests, so nobody knows whether something runs on it. Look yourself before you go on.',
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
        `Cannot move, because they use hardware, a folder or a disk that only this server has: ${names}. They are off until it is back.`,
      wait: 'Go on when nothing runs here any more. These show what still does:',
      done: 'The server is empty: go on',
      look: 'Read the servers: then StrataProx sees whether anything still runs here.',
      unseen: 'I have looked myself: nothing runs here',
      still: (names: string) => `These still run on it: ${names}`,
      stillText:
        'What the server says tells why. Move or shut them down, then try again. Do not switch the server off like this.',
      moreText:
        'Some of them came here after the last read, so they are not planned yet. Plan them, then move the guests once more.',
      more: 'Plan them too',
      anyway: 'Go on, although guests run on it',
    },
    update: {
      waits: (n: number, security: number) =>
        security > 0
          ? `${n} updates wait, ${security} of them for security.`
          : n === 1
            ? '1 update waits.'
            : `${n} updates wait.`,
      list: 'The most important ones',
      app: 'StrataProx stops before anything is installed when the update would remove Proxmox VE itself. Settings files you changed stay as they are.',
      ask: 'Before it begins, apt shows what it will do. If it wants to remove proxmox-ve, answer no and stop. When it asks about a settings file you changed, keep yours (N).',
      keep: 'Work over SSH, or in the console of the server: the web interface restarts during the update.',
      restartYes: 'The server needs a restart for its new kernel:',
      restartNo: 'No new kernel: a restart is not needed.',
      restartMaybe: 'Restart it when a new kernel was installed:',
      alone: 'All guests stop while it restarts.',
      done: 'Updated, and it runs again',
      doneNoRestart: 'The updates are installed',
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
      unread: (host: string) =>
        `${host} answers, but what it says about itself cannot be used, so StrataProx does not know whether it is well.`,
      stillOff: (host: string) =>
        `${host} did not answer at the last read. If it is on by now, read again; if not, switch it on and wait until it has started.`,
      notReadWork: 'The server was not read since your work.',
      updated: 'No update waits any more.',
      left: (n: number) => (n === 1 ? '1 update still waits.' : `${n} updates still wait.`),
      updatesUnknown: 'Whether updates still wait is not known.',
      hasNow: (gb: number, cores: number) => `It has ${gb} GB RAM and ${cores} cores.`,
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
      read: 'Read the servers once more: the guests moved since the last read.',
      home: (n: number) =>
        `As read just now: ${n === 1 ? 'the guest is' : `all ${n} guests are`} back and running.`,
      start: (name: string) => `Start ${name}`,
      sure: (names: string) => `These ran before and do not now: ${names}. Finish all the same?`,
      notHome: (names: string) => `As read just now, not back or not running: ${names}`,
      others: (pbs: boolean, third: boolean) =>
        `${pbs && third ? 'The backup server and the third vote get' : pbs ? 'The backup server gets' : 'The third vote gets'} updates too: run apt update and apt full-upgrade there as well.`,
      skipped: (hosts: string) => `Left out, so their updates still wait: ${hosts}`,
      text: 'The updates are recorded in the log under Operation → Tasks.',
      who: 'Done by',
      done: 'Finish and record',
      note: (done: number, of: number) => `${done} of ${of} servers`,
    },
    giveUp: {
      title: 'Give the round up',
      text: 'The servers that are done stay updated. This puts the cluster back as it was:',
      nothing: 'The servers that are done stay updated. Nothing has to be put back.',
      one: 'What was done to the server stays as it is. This puts the cluster back as it was:',
      oneNothing: 'What was done to the server stays as it is. Nothing has to be put back.',
      isOff: (host: string) =>
        `${host} is off: nothing can go back to it yet, and its guests go on where they are. Once it is on and read again, Home, Today and its own page offer to bring them back.`,
      go: 'Give it up',
      goBack: 'It is all put back: give it up',
      goLeave: 'Leave it as it is and give up',
      read: 'Then read the servers once more, so that StrataProx knows where the guests are.',
      keep: 'Go on with it',
    },
  },
  /** New names for the network cards of running servers (engine/nicRename.ts). */
  nics: {
    title: 'Rename the network cards',
    intro:
      'Proxmox VE now names network cards nic0, nic1 and so on, and pins each name to its card, so that no update of the kernel changes it. StrataProx gives the same name to the same network on every server. It goes one server after the other, each with a restart.',
    short: 'Fixed names like nic0, the same for the same network on every server.',
    open: 'Rename the network cards',
    goOn: 'Go on with the new names',
    nothing: 'Every network card has a name like nic0 already, so there is nothing to do.',
    noRead:
      'StrataProx has to read the servers first. It takes the cards and their networks from there.',
    onlyRunning:
      'This is for servers that run already. New ones get these names when StrataProx sets them up.',
    guide: 'The way to the new names',
    steps: { before: 'Choose the names', servers: 'Server by server', after: 'Finish' },
    now: {
      before: {
        title: 'Look at the names',
        text: 'StrataProx proposes them by the network each card is in.',
      },
      after: {
        title: 'All servers are done',
        text: 'Tidy up what the script left for the way back.',
      },
    },
    parts: {
      empty: 'Move its guests away',
      update: 'Rename and restart',
      check: 'Check',
      back: 'Bring the guests back',
    },
    nowText: {
      empty: 'Then the restart hurts nobody.',
      update: 'The new names count only after the restart.',
      check: 'Only a server that is well makes room for the next one.',
      back: 'After that comes the next server.',
    },
    before: {
      version: (hosts: string) =>
        `The tool for this comes with Proxmox VE 9, which is not on: ${hosts}. Upgrade first.`,
      noMac: (hosts: string) =>
        `The address of a network card is not known on: ${hosts}. Read the servers again.`,
      updates: 'A round of updates is open. Finish it first.',
      console:
        'Have a way to each server that does not need its network: the console of its remote maintenance, or a screen and a keyboard.',
    },
    table: {
      network: 'Network',
      name: 'New name',
      free: 'not used',
      bond: (name: string) => `${name}, a card of the bond`,
      stays: 'stays',
      nameOf: (network: string) => `New name for ${network}`,
    },
    problems: {
      form: 'Begin with nic, en or eth, then letters and digits, 15 characters at most.',
      twice: 'Another network of the same server has this name.',
      taken: 'Another card of the same server is called that now.',
    },
    kept: (list: string) =>
      `These keep the name they have, as Proxmox’s tool names each card only once: ${list}`,
    order: (hosts: string) => `In this order, the one with the fewest guests first: ${hosts}`,
    same: (hosts: string) => `Nothing changes on: ${hosts}`,
    rename: {
      script:
        'Copy this into a root shell of the server. It puts a script there that only looks: what it would do, and whether anything stands in the way.',
      app: 'StrataProx puts a script on the server that looks first. Only when nothing stands in the way does it prepare the new names. The network stays as it is until the restart.',
      scriptTitle: 'Script for the new names',
      look: 'If it finds nothing in the way, let it prepare the new names. Nothing changes yet.',
      dont: 'From now until the restart, do not use “Apply Configuration” or “Revert” under System → Network, and do not apply the SDN of the datacenter: the server would lose its network.',
      restart: 'Restart it right away:',
      net: 'After the restart, the server looks for the gateway and the other servers. If it finds none within 5 minutes, it takes the old names back and restarts once more by itself.',
      noPeers:
        'StrataProx knows no address the server could look for after its restart, so there is no net: stay at the console.',
      updates: (n: number) =>
        n === 1
          ? '1 update waits for this server. As it restarts anyway, you can install it before:'
          : `${n} updates wait for this server. As it restarts anyway, you can install them before:`,
      undo: 'To take it back, before or after the restart. This also works at the console:',
      undoTitle: 'Take it back',
      undoRestart: 'If it was restarted with the new names already, it needs another restart now:',
      alone: 'All guests stop while it restarts.',
      done: 'Renamed, and it runs again',
    },
    after: {
      named: (n: number) =>
        n === 1 ? 'The card has its new name.' : `All ${n} cards have their new names.`,
      oldNames:
        'The cards still have their old names. Was the server restarted, or did it take them back by itself?',
      notNamed: (names: string) => `Not there, or on another card: ${names}`,
      inPlace: 'Each card is in the same bridge or bond as before.',
      loose: (list: string) => `No longer in its bridge or bond: ${list}`,
      dark: (names: string) => `Had a link before, and has none now: ${names}`,
    },
    finish: {
      text: 'The design has the new names now. Look once more at what may still use the old ones: firewall rules of the datacenter, your own scripts, and monitoring.',
      tidy: 'When all is well, this removes the copy for the way back and the script. After that there is no simple way back any more:',
      skipped: (hosts: string) => `Left out, so their cards keep the old names: ${hosts}`,
      done: 'Finish',
    },
    giveUp:
      'The servers that are done keep their new names. If one was prepared but not restarted, take that back first with the script. This puts the cluster back as it was:',
    /** Lines of the script; %s is filled in there. */
    script: {
      head: (host: string) =>
        `StrataProx: new names for the network cards of ${host}, with Proxmox's own tool.`,
      usage: {
        look: 'only looks',
        apply: 'prepares the new names; they count after a restart',
        undo: 'takes them back, before or after the restart',
        done: 'removes the copy for the way back and this script',
      },
      cards: 'Old name, new name and address of each card.',
      peers: 'Whom the server looks for after its restart.',
      linkOf: 'Files that name a card already, by its address or with the new name.',
      wordComment: 'Files the tool does not change, or only half: the network would not come up.',
      mentionsComment: 'Where the old names stand besides: nothing breaks, but nobody changes it.',
      pipeComment: 'Without a terminal the tool does not ask.',
      verifyComment: 'Do not trust, look: every card named, no old name left where it counts.',
      appliedComment:
        'Applied before the restart: the old names are still there, only the file was ahead.',
      watchComment: 'After the restart: somebody answers, or the old names come back.',
      plan: 'New names on %s:',
      otherHost: 'This is %s, and the script is for %s.',
      root: 'This needs root.',
      noTool: 'pve-network-interface-pinning is missing. It comes with Proxmox VE 9.',
      waiting:
        'Changes to the network wait already: %s. Apply or revert them under System -> Network first.',
      noCard: '%s is not there.',
      otherCard:
        '%s is another card than the one with the address %s. Have StrataProx read the server again.',
      virtual: '%s is a virtual function of another card; the tool cannot name it.',
      taken: 'Another card is called %s.',
      pinned: '%s or its new name is pinned already: %s',
      elsewhere:
        '%s is used in files the tool does not change completely: %s Rename it there by hand, or leave this server out.',
      good: 'Nothing stands in the way.',
      net: 'The gateway or another server answers. If none does within %s minutes after the restart, the old names come back.',
      noNet:
        'Neither the gateway nor another server answers a ping, so nothing would bring the old names back. Stay at the console.',
      mentions: 'These use an old name too. Change them by hand after the restart:',
      already:
        'The new names are prepared already. Restart, or take them back with: %s  When all is done: %s',
      nothingDone: 'Nothing was changed.',
      toolFailed: 'The tool did not take %s. Everything is taken back.',
      noLink: 'No file pins %s.',
      stillThere: '%s still stands in %s.',
      notThere: '%s is missing in %s.',
      differences: 'This will change in the settings of the network:',
      unit: 'StrataProx: takes the old names of the network cards back when nobody can be reached',
      prepared: 'Prepared. The new names count after a restart: restart now.',
      dont: 'Until then, do not apply or revert the network settings and do not apply the SDN.',
      nothingToUndo: 'There is nothing to take back.',
      changedSince: '%s was changed since, so nothing was taken back. The file from before is %s',
      undone: 'Taken back. The names stay as they were.',
      undoneRestart: 'Taken back. Restart, then the cards have their old names again.',
      reached: 'The network is there.',
      notReached: 'Nobody answers. The old names come back.',
      notRestarted:
        'The server was not restarted yet. Restart it, or take the names back with --undo.',
      finished: 'Tidied up.',
    },
  },
  restore: {
    title: 'Test a restore',
    intro:
      'A backup is only worth something when it can be restored. This brings one guest back beside itself, without network, looks whether it works, and deletes the copy again. The guest itself goes on running.',
    section: 'Restore test',
    sectionText: 'Whether the backups can really be restored, one guest at a time.',
    start: 'Test the next one',
    goOn: 'Go on with the test',
    running: (name: string) => `A test is open: ${name}`,
    count: (n: number, of: number) =>
      n === 0
        ? `None of the ${of} VMs and containers has been tested yet.`
        : `${n} of ${of} VMs and containers have come back in a test.`,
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
        text: 'It takes room, and a backup job for all guests would include it.',
      },
    },
    locked: 'Opens when the step before it is done.',
    choose: {
      backup: (when: string, storage: string) => `Backup of ${when} on ${storage}`,
      unknown: 'In a backup job',
      never: 'never tested',
      damaged: 'The backup server found damage in it. Make a new backup before you test.',
      tested: (day: string) => `last tested on ${day}`,
      failed: (day: string) => `did not work on ${day}`,
      suggested: 'Suggested',
      more: (n: number) => `Show ${n} more`,
      storage: 'Where the copy goes',
      storageHint: (gb: number) => `It needs room for about ${gb} GB while the test runs.`,
      volume: 'Name of the backup',
      volumeHint:
        'The last read does not say which backups there are. Look for them; the first column is the name:',
      volumeKnown: 'The newest one. Another one works too.',
      volumeBad: 'It looks like pbs1:backup/vm/100/2026-12-20T01:00:05Z',
      noRoom: (gb: number, host: string) =>
        `No server has ${gb} GB of RAM free, not even ${host}. Choose a smaller guest, or give the copy less memory before it starts.`,
      go: 'Start the test',
    },
    restore: {
      text: (id: number) => `The copy gets the number ${id}, which nobody has.`,
      app: 'StrataProx restores it, pulls its network cables, takes away the hardware and folders of the server, and names it as a test. It does not start it.',
      backNote:
        'If the copy is there already and you want another guest, delete the copy first: “Give the test up” does that.',
      isolateTitle: 'Then, before it starts: cut it off',
      isolate:
        'This pulls its network cables and takes away the hardware and folders of the server, so that the copy cannot touch the real guest or its data. It also names it as a test.',
      check:
        'The last command shows its settings. Every line that begins with net has to end in link_down=1.',
      minutes: 'Minutes the restore took',
      measured: (n: number) => `The restore took ${n} min.`,
      minutesHint: 'Optional. Good to know for the day it counts.',
      doneByHand: 'I restored it by hand, and it is cut off',
      done: 'Restored and cut off',
      there: 'The copy is there now and cut off from the network. Go on with the next step.',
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
      sure: (id: number, host: string) =>
        `StrataProx has not deleted the copy ${id} on ${host}. Is it really gone? If not, it takes room, and a backup job for all guests includes it.`,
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
      'The last read does not tell, as the collector on the server is an older one. Set the connection up again under “Connections”, or read with the current script.',
    accounts: (n: number, admins: number) =>
      `${n === 1 ? '1 account or token' : `${n} accounts and tokens`}, ${admins === 1 ? 'one of them' : `${admins} of them`} may do everything`,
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

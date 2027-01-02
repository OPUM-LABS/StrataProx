// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Provable } from '../../engine/readTasks.ts';
import type { ReportLevel } from '../../model/schema.ts';
import type { Interval } from '../../model/schema.ts';
import type { LinkPurpose } from '../../engine/networkGenerator.ts';
import type { QDeviceApplicability } from '../../engine/qdeviceGuide.ts';
import type { PlanEmbed } from '../../engine/deploymentPlan.ts';
import type { OutputTab } from '../../lib/routes.ts';

/** English texts — namespace "output". Keys are referenced as t.output.<key>. */
export const output = {
  check: {
    title: 'Check against the design',
    intro:
      'When the setup is done, read the servers again. They also ping each planned address at its MTU, and nothing is changed. You see what matches the plan, and the steps it proves are ticked.',
    introApp:
      'StrataProx reads every server again, pings each planned address at its MTU and compares it with the plan. It changes nothing, and ticks the steps it proves.',
    fits: 'Everything StrataProx can compare matches the design',
    fitsSoFar: (n: number): string =>
      n === 0
        ? 'Nothing differed at the last read'
        : n === 1
          ? 'Nothing differs so far, 1 point is open'
          : `Nothing differs so far, ${n} points are open`,
    differs: (n: number) =>
      n === 1 ? '1 thing differs from the design' : `${n} things differ from the design`,
    unread: (hosts: string) => `Not read yet: ${hosts}`,
    asOf: (when: string) => `As of ${when}.`,
    old: 'That is more than a day ago: read the servers again.',
    groups: {
      differs: (n: number) => `Differs (${n})`,
      unknown: (n: number) => `Not known (${n})`,
      fits: (n: number) => `Fits (${n})`,
    },
    howFix:
      'If the server is wrong, correct it there and read it again. If the design is wrong, change the setting.',
    howTake:
      'Decide which side is right. If it is the server, take its value over into the design or change the setting. If it is the design, correct the server and read it again.',
    toPage: 'Open the comparison',
    toSetting: 'To the setting',
    take: 'Take over into the design',
    notCompared: (parts: string) =>
      `StrataProx does not compare: ${parts}. Look at these yourself.`,
    notComparedParts: {
      bondMode: 'how the bonds share the load',
      mesh: 'the routes of the mesh',
      ha: 'the HA rules',
      sdn: 'the SDN zones',
      firewall: 'the firewall rules',
      backupJob: 'the backup jobs',
      guests: 'the VMs and containers, which say on their own pages where they differ',
    },
    readAgain: 'Read the servers again',
    reading: 'Reading the servers …',
    locked: 'The key of the deployment is locked, so StrataProx cannot read the servers.',
    unlock: 'Unlock the key',
    notConnected: 'No server is connected yet.',
    unreachable: (hosts: string) => `Could not be read just now: ${hosts}.`,
    state: { pass: 'passes', fail: 'fails', unknown: 'not checked' },
    weights: { stops: 'Look at this first', fix: 'Put it right', note: 'Simply different' },
    toStep: 'Correct it on the server',
    stateWas: 'passed at the last read',
    backupServer: (host: string) => `${host}: what the backup server says about itself is here now`,
    loaded: (host: string, node: string) =>
      host === node ? `${host} read` : `${host} read as ${node}`,
    replacing: (host: string) => `${host} is being replaced, so nothing was read from it.`,
    unmatched: (host: string) =>
      `${host} is not one of the planned servers (by host name or number).`,
    cluster: 'Cluster',
    readAt: (when: string) => `read ${when}`,
    failing: (steps: string) => `Ticked, but not as planned any more: ${steps}`,
    tick: (n: number) => (n === 1 ? 'Tick 1 step that passes' : `Tick ${n} steps that pass`),
  },
  view: {
    erase: {
      title: 'Only if a disk was used before: this erases it.',
      text: 'Compare size, model and serial number first. What is on the disk is gone for good.',
    },
    mode: {
      label: 'How the servers are set up',
      hand: 'By hand',
      handText: 'You run the scripts on the servers yourself and tick the steps.',
      app: 'From the app',
      set: { hand: 'The servers are set up by hand.', app: 'The servers are set up from the app.' },
      change: 'Change',
      appText:
        'StrataProx connects to the servers and runs the scripts for you. You see every dry run first.',
      cluster: 'The cluster is formed from the app',
      clusterText:
        'Under “Set up the servers”, StrataProx sets up the servers, creates the cluster, lets the other servers join and sets up the storage.',
      clusterHand: 'Only the steps below stay by hand.',
      leftOut: 'The cluster is formed, with something left out',
      leftOutText:
        'StrataProx could not do every step, for example without a password. The open ones are below: do them by hand, or run the script again under “Set up the servers”.',
      waitingTitle: (hosts: string) => `First the servers: ${hosts}`,
      waitingText:
        'The cluster script needs every server with its setup script applied. Then it opens below.',
      waiting: (hosts: string) => `Opens once these are ticked under “Per server”: ${hosts}.`,
      toServer: (host: string) => `Go to ${host}`,
      areReady: 'They are ready, tick them',
      formed: 'The cluster and its storage are set up',
      formedAll: 'What StrataProx did is ticked below. Nothing is left by hand.',
      formedText: 'What StrataProx did is ticked below. Only the steps by hand are left.',
      byHand: 'Checklist per server',
      byHandText:
        'Not part of the steps above: what StrataProx cannot do for you, to tick by hand, and what the comparison with the plan ticks.',
      toServers: 'Go to the servers',
      stage: {
        title: 'Set up the servers',
        intro: 'Every server, then the cluster and its storage, one after the other.',
      },
    },
    guide: {
      title: 'Where the plan stands',
      now: (what: string) => `Now: ${what}`,
      orderFirst: 'Order the parts',
      open: 'something left',
      stillOpen: 'Still open from before:',
      inStage: (stage: string) => `In the stage “${stage}”. Tick it once it is done.`,
      answerIn: (stage: string) =>
        `In the stage “${stage}”. The steps after it follow from the answer.`,
      testText: 'One test after the other; record there what came out.',
      testAgain: 'It did not pass last time. Fix the cause, then test again.',
      leftOut:
        'The script left this out. Do it by hand and tick it, or run the script again under “Set up the servers”.',
      deployStart:
        'StrataProx installs Proxmox VE, sets the servers up and builds the cluster. It starts with a passphrase.',
      deployGoesOn: 'It is under way. The page says what comes next.',
      failing: (n: number) => (n === 1 ? 'look at 1 step again' : `look at ${n} steps again`),
      failingText: 'The last read shows that something ticked as done is not as planned any more.',
      checkText: 'Read the servers; what matches the plan is ticked.',
      done: 'Everything is done',
      doneText:
        'Every step of the plan is ticked. The list for the handover is under “Pass on & hand over”.',
      due: (n: number) => (n === 1 ? '1 task is due' : `${n} tasks are due`),
      dueText: 'Do it, then record it on the page “Operation”.',
      routineText:
        'A routine: do it once, then record it. StrataProx then shows when it is due again.',
    },
    groups: {
      hardware: 'Hardware',
      network: 'Network',
      install: 'Installation',
      first: 'Answer the question above, then the steps follow here.',
      inApp: 'StrataProx takes you through the installation under “Set up the servers”.',
    },
    servers: {
      title: 'Your servers',
      parts: { install: 'Proxmox VE', script: 'Setup script', hand: 'By hand', check: 'Checked' },
      next: (host: string) => `Go on with ${host}`,
    },
    tests: {
      title: 'Tests',
      text: 'One after the other, each only once everything is back to normal. What you record is in the handover record too.',
      count: (passed: number, total: number) => `${passed} of ${total} passed`,
      failed: (n: number) => (n === 1 ? '1 did not pass' : `${n} did not pass`),
      action: 'What to do',
      expect: 'What to expect',
      watch: 'What to watch',
      recover: 'Afterwards',
      note: 'Note',
      noteHint: 'Optional, for example how long it took.',
      pass: 'Passed',
      skip: 'Not done',
      who: 'Done by',
      skipWhy: 'A test that nobody can do here: write the reason above, then “Not done”.',
      neverOff: (host: string, days: number) =>
        `As last read, ${host} has been running for ${days} days: it was not off for this test. Delete the result, or do the test.`,
      whichRestore:
        'No restore is on record here. If you have restored something by hand, write in the note what it was and that it worked. Otherwise test one first: Operation → Backup & loss → “Test a restore”.',
      notKept: 'The note is kept once you choose one of these.',
      skippedOn: (date: string) => `Not done, noted on ${date}`,
      fail: 'Not passed',
      passedOn: (date: string) => `Passed on ${date}`,
      failedOn: (date: string) => `Not passed on ${date}`,
      ticked: 'Passed',
      again: 'Fix the cause, then test again and record the new result.',
      clear: 'Delete the result',
      notYet: 'First the cluster has to be built. Then you prove here that it survives failures.',
    },
    routines: {
      once: 'Once',
      title: 'Tasks',
      text: 'What comes round again, and what you add. StrataProx reminds you only here, so take the dates into your calendar too.',
      textService:
        'What comes round again, and what you add. A read of the servers completes what it proves. StrataProx reminds you here and, if you set it up under Settings, by email; the dates also fit into your calendar.',
      last: (day: string) => `last done ${day}`,
      never: 'no date yet',
      due: (day: string) => `due again ${day}`,
      today: 'due today',
      overdue: (day: string) => `was due ${day}`,
      doneToday: 'Done today',
      isDone: 'Done',
      clear: 'Delete the last entry',
      open: 'To the tasks',
    },
    byApp: {
      done: {
        title: 'Done by StrataProx',
        text: 'What its scripts did, ticked by themselves.',
      },
      left: {
        title: (n: number) =>
          n === 1
            ? '1 step was left out by the scripts'
            : `${n} steps were left out by the scripts`,
        text: 'For example because a question was left empty. Run the script again and answer it, or do the step by hand and tick it.',
        ended:
          'The deployment has ended. Is what they need there by now, such as the backup server? Then begin once more under “Set up the servers”, and StrataProx does them. Or do them by hand, as they stand here, and tick them.',
        again: 'Run the script again under “Set up the servers”',
      },
      todo: {
        title: 'What StrataProx will do',
        text: 'Nothing to do here: its scripts do this under “Set up the servers”, and each step is ticked by itself.',
      },
    },
    alreadyDone: {
      title: 'Not listed here, because it is done',
      installed: (hosts: string) => `Installing Proxmox VE: done on ${hosts}.`,
      repos: (hosts: string) => `Setting up the package repository: done on ${hosts}.`,
      cluster: (hosts: string) => `Creating the cluster and joining it: done on ${hosts}.`,
      disks: (hosts: string) =>
        `HBA mode of the disk controllers: every disk shows itself on its own on ${hosts}.`,
      cpu: (hosts: string) => `CPU virtualization in the BIOS: it is on, on ${hosts}.`,
    },
    ended: {
      title: (cluster: string, day: string) =>
        `The cluster “${cluster}” was set up${day && ` on ${day}`}`,
      alone: (day: string) => `The server was set up${day && ` on ${day}`}`,
      left: 'The deployment has ended. What is left are the tests and the handover.',
      over: 'The deployment has ended and is handed over. These pages show how it was done; there is nothing to do here any more.',
      intro: 'How the cluster was set up.',
      toOperation: 'To Operation',
      toChange: 'Plan a change',
      record: 'Part of the deployment that has ended',
      recordText:
        'These steps stay as a record of how the cluster was set up. To change it, plan a change: it has its own steps.',
      again: 'Set it up again from the beginning',
      againText:
        'Only for a cluster that is thrown away and built anew. The design is a plan again then and can be edited freely. Nothing happens on the servers.',
      againBlocked: (change: string) =>
        `The change “${change}” is open. Finish or cancel it first: it is for the cluster as it runs.`,
    },
    eyebrow: 'Deployment plan',
    verifyNoBackup: 'Prove that failures are survived.',
    unfinished: {
      title: (n: number) =>
        n === 1
          ? 'The design is not finished: 1 thing is open'
          : `The design is not finished: ${n} things are open`,
      text: 'Finish it before you install anything. What you set up now would have to be changed on the servers later, and some of it cannot be changed.',
      late: (n: number) =>
        n === 1 ? '1 thing in the design is open' : `${n} things in the design are open`,
      lateText:
        'Parts of the plan are set up already. What you change in the design now may have to be changed on the servers too.',
      more: (n: number) => `and ${n} more`,
      go: 'Go on with the design',
    },
    lookAhead: {
      over: 'From the design to its step in the plan',
      title: 'You are looking ahead',
      text: 'This is only to read for now. It is its turn once the design is finished.',
      back: (step: string) => `Back to ${step}`,
    },
    runningTitle: (name: string) => `Do not run these steps on the running cluster “${name}”`,
    runningText:
      'This project was imported from servers in use. The steps and scripts here set up new servers: on yours they would overwrite the network or form a cluster again. Use them to read, or for a second cluster built the same way. To change the running one, plan a change.',
    runningChange: 'Plan a change',
    runningSecond: 'Use the plan for a second cluster',
    orderNot:
      'Do not order yet: the design check has something critical, and the list changes with it.',
    sections: 'Deployment plan stages',
    stages: {
      overview: { title: 'Overview', intro: 'What you are building, at a glance.' },
      order: {
        title: 'What to order',
        intro: 'What this design needs, as a list to buy from.',
      },
      prepare: { title: 'Prepare', intro: 'Before any server is installed.' },
      node: {
        title: 'Per server',
        intro: 'The same steps on every server, with that server’s own files.',
      },
      cluster: { title: 'Cluster & storage', intro: 'Once all servers run Proxmox VE.' },
      verify: { title: 'Verify', intro: 'Prove that failures are survived and backups restore.' },
      operate: {
        title: 'Operation',
        intro:
          'Keep it safe to run: one-time steps first, then routines with their interval. Record each routine when it was done.',
      },
      export: {
        title: 'Pass on & hand over',
        intro: 'Give the plan to someone, and hand over the installation once it is done.',
      },
    } satisfies Record<OutputTab | 'operate', { title: string; intro: string }>,
    /** Intro of the cluster stage for a single server. */
    standaloneIntro: 'Storage and backup, once the server runs Proxmox VE.',
    standaloneTitle: 'Storage & backup',
    overviewRail: 'Diagram, key numbers',
    notBought: {
      title: 'The design says that the servers are not bought yet',
      text: 'Read this page to know what comes. It is done once the servers are there; say so in the design then.',
    },
    orderRail: 'Parts, cables, licences',
    exportRail: 'Files, link, handover',
    progress: (done: number, total: number) => `${done} of ${total} done`,
    totalProgress: (done: number, total: number) => `${done} of ${total} steps done`,
    disks: {
      title: 'Read the servers before you download the cluster script',
      text: (hosts: string) =>
        `The script only uses disks it knows to be empty. Not read yet: ${hosts}. Run the collector script on one server and load its file here.`,
      known: 'The disks of all servers are known',
      again: 'Read the servers again if you change their disks, then download the script again.',
    },
    server: 'Server',
    next: (stage: string) => `Next: ${stage}`,
    firewallSince:
      'This step writes the rules switched off. The firewall was switched on since: it is on.',
    doneLabel: (step: string) => `Done: ${step}`,
    turn: { now: 'Now', later: 'Later' },
    filedLater: 'Later: ticked with the handover, once the record is signed',
    notYet: 'After the steps before it',
    /** Names in the commands that only a server tells (lib/blanks.ts). */
    blanks: {
      more: (n: number, planned: number) =>
        `${n} disks, and ${planned} ${planned === 1 ? 'is' : 'are'} still missing: the others are in Ceph already, belong to another one, or hold something else. Look at the list on the server first, and leave those out: until then the commands are not filled in.`,
      fewer: (n: number, planned: number) =>
        `${n} of ${planned} missing disks: with the others still missing, Ceph stays smaller than designed.`,
      unclear: (example: string) =>
        `Enter the short names, such as ${example}, or those of /dev/disk/by-id that end with the serial number: by any other name nobody can tell here whether it is one of the disks to keep.`,
      title: 'Fill in, and the commands below are complete',
      sameDisk:
        'The old and the new disk have the same name: look them up again, else the pool replaces the disk with itself.',
      names: {
        'CEPH-DISK':
          'The disks that were in Ceph before, as “ceph-volume lvm list” names them, with a space between, such as nvmeXn1 nvmeYn1. Never one of the disks to keep',
        'OLD-DISK': 'The disk that goes out, as zpool status calls it',
        'NEW-DISK':
          'The new disk, its name in /dev/disk/by-id. Once it is plugged in, the next read of the servers fills it in',
        'HEALTHY-DISK': 'The other disk that still works, its name in /dev/disk/by-id',
        'POOL-ID': 'The number of the old pool rpool, as zpool import lists it',
        'OLD-PARTITION': 'The partition of the disk to replace, as zpool status calls it',
        ID: 'The number of the Ceph disk (OSD)',
        POOL: 'The pool',
      },
      wrong: 'Only a name: letters, digits and . : - _ /',
      listed: (disks: string) => `Those of the list: ${disks}`,
      keep: (disk: string) =>
        `Not this one, it is not erased: ${disk}. As last read, it holds the system or data to keep. If the disks have other names since the installation, give its name from /dev/disk/by-id.`,
    },
    nothingToDo: 'Nothing to do in this stage for your design.',
    lines: (n: number) => `${n} line${n === 1 ? '' : 's'}`,
    show: 'Show',
    hide: 'Hide',
    commands: 'Commands',
    noScript:
      'Run these line by line, each on the server named above it. This is no script: read what a line says before you go on with the next.',
    every: {
      day: 'daily',
      week: 'weekly',
      twoWeeks: 'every two weeks',
      month: 'monthly',
      quarter: 'quarterly',
      halfYear: 'every six months',
      year: 'yearly',
    } satisfies Record<Interval, string>,
    script: {
      title: (host: string) => `Run the setup script on ${host}`,
      text: 'One script does everything below. Without options it only shows what would change. With `--apply` it keeps a backup of every replaced file and asks before it installs updates, reloads the network or reboots. Run it again after a reboot: it continues with what is left.',
      copy: '# copy it to the server',
      dryRun: '# on the server: show what would change',
      apply: '# make the changes',
      clusterTitle: (host: string) => `Run the cluster script on ${host}`,
      clusterText:
        'One script does everything below, for all servers, once each of them has its setup script applied. It asks for what the plan does not know, such as passwords; an empty answer leaves that part for later. It asks before it uses a disk and never erases one that holds data. Run it as often as you like: it continues with what is left.',
      singleTitle: (host: string) => `Run the storage & security script on ${host}`,
      singleText:
        'One script does everything below, once the setup script is applied. It asks for what the plan does not know, such as passwords; an empty answer leaves that part for later. It asks before it uses a disk and never erases one that holds data.',
      pbsTitle: 'Run the backup server script',
      pbsText:
        'One script for the Proxmox Backup Server: repositories, updates, the datastore, write-only access for the cluster, and the jobs below. Keep the token secret and the fingerprint it shows: the cluster script asks for them.',
      offsite: '# on the offsite backup server, afterwards',
      does: 'What it does',
      tickAll: (n: number) =>
        n === 1 ? 'The script ran: tick this step' : `The script ran: tick these ${n} steps`,
      allTicked: 'All of these steps are ticked.',
      byHand: 'Do it by hand',
    },
    hand: {
      title: 'By hand',
      text: 'What no script can do for you.',
    },
    checked: {
      title: 'Checked for you',
      text: 'Nothing to do by hand: StrataProx reads these from the servers and ticks them.',
      byHand: 'Check by hand',
    },
    byRound:
      'Empties it, switches it off and brings everything back, with buttons. By hand it goes with the commands below.',
    byRoundGo: 'Take it out for maintenance',
    withoutBackup: {
      failed: (names: string) =>
        `${names}: the last backup failed, only an older one is there. Save them as soon as they run on another server.`,
      gone: (names: string) =>
        `${names}: no backup, and out of reach while its server is off. Its old disks are the only copy, so keep them.`,
      later: (names: string) =>
        `${names}: no backup yet, but their disks are on a storage the other servers reach. Back them up as soon as they run there again.`,
      who: (names: string) =>
        `As last read, these have no backup, are in no job, or their last backup failed: ${names}. Back them up before you begin; one that may be lost needs none.`,
      go: 'Back them up',
    },
    embeds: {
      'network-matrix': 'Port and VLAN plan',
      'qdevice-guide': 'QDevice guide',
      'guest-backups': 'Without a backup',
    } satisfies Record<PlanEmbed, string>,
  },
  install: {
    title: 'Install Proxmox VE',
    question: 'How do you install it?',
    method: {
      auto: {
        label: 'Prepared ISO per server',
        description:
          'Each server installs itself without questions. Needs a Debian machine, or WSL on Windows, to build the ISOs.',
      },
      manual: {
        label: 'Original ISO',
        description:
          'The ISO from Proxmox, and you type in the values of the table. Works from any computer.',
      },
    },
    /** Where the self-hosted service sets up the servers (PLAN.md v2.0 item 6). */
    service: {
      open: 'Build it under “Set up the servers”',
    },
    tableCaption: 'Installer values per server',
    colServer: 'Server',
    colAddress: 'Management address',
    colGateway: 'Gateway',
    colDns: 'DNS',
    colBoot: 'Boot disks',
    tableNote:
      'Names and addresses come from Networking, boot disks from Storage. Change them in the design.',
    regionNote:
      'Keyboard, country and time zone of a new project are suggested from this browser. The keyboard is a guess from country and language: please check it.',
    fromBrowser: (values: string) => `Use this browser’s: ${values}`,
    keyboard: 'Keyboard layout',
    country: 'Country',
    countryHint: 'Another country also sets its time zone.',
    timezone: 'Time zone',
    timezoneHint: 'The time zones of the country come first.',
    otherZones: 'Other countries',
    regionUnknown:
      'The Proxmox VE installer does not know this value and would stop. Please choose one from the list.',
    mailto: 'Mail for root',
    mailtoHint: (fallback: string) => `Empty = ${fallback}.`,
    toolDocs: 'Automated installation',
    mediaDocs: 'Write the USB stick',
  },
  summary: {
    checklist: 'Progress',
    stepsOpen: (n: number) => (n === 1 ? '1 is open' : `${n} are open`),
    stepsDone: (done: number, total: number) => `${done} of ${total} steps done`,
    topology: 'Topology',
    openIssues: (n: number) => `Open issues (${n})`,
    noOpenIssues: 'No open critical issues or warnings.',
    acceptedRisks: (n: number) => `Accepted risks (${n}) — this design deviates from best practice`,
    acceptedAt: (date: string) => `Accepted ${date}`,
    checksPassed: (passed: number, total: number, info: number) =>
      `${passed} of ${total} best-practice checks passed · ${info} recommendation${info === 1 ? '' : 's'} in the design check.`,
  },
  network: {
    trafficTitle: 'Traffic & VLAN allocation',
    trafficDescription:
      'Which interface carries each traffic type, by server where they differ; addresses increment per server.',
    colTraffic: 'Traffic',
    colInterface: 'Interface',
    colCarrier: 'Physical carrier',
    colVlan: 'VLAN',
    colSubnet: 'Subnet',
    colAddresses: 'Server addresses',
    colMtu: 'MTU',
    fullMesh: (ports: string) => `Full mesh: ${ports}`,
    untagged: 'untagged',
    perGuestNic: 'per guest NIC',
    sharesAddress: (role: string) => `shares ${role} address`,
    addressesTitle: 'IP addresses',
    addressesDescription:
      'Every address in the plan. As CSV in the “Reserve IPs” step, to copy into your IPAM.',
    colAddress: 'IP address',
    colDevice: 'Device',
    colPort: 'Port',
    colNetwork: 'Network',
    suggested: 'suggested',
    portsTitle: 'Physical ports (per server)',
    colNic: 'NIC',
    colSpeed: 'Speed',
    colMemberOf: 'Member of',
    colPurpose: 'Purpose',
    meshLink: 'Direct server-to-server link (see cabling)',
    purpose: {
      frontend: 'VM bridge',
      storage: 'Storage / migration',
      cephCluster: 'Ceph cluster network',
      management: 'Management',
      corosync: 'Corosync (dedicated)',
      bridge: 'Further bridge',
      server: 'Network of the servers',
      unused: 'Unused',
    } satisfies Record<LinkPurpose, string>,
    cablingTitle: (mode: string) => `Mesh cabling — ${mode}`,
    cablingDescription:
      'Connect these ports directly with the cables of the order list; no switch in between.',
    colCable: 'Cable',
    colFrom: 'From',
    colTo: 'To',
    notesTitle: 'Notes on this layout',
  },
  checklist: {
    progress: 'Deployment progress',
    progressText: (done: number, total: number, percent: number) =>
      `${done} / ${total} steps · ${percent}%`,
    progressLabel: 'Checklist progress',
    confirmReset: 'Untick all steps and delete the test results and the dates of the routines?',
    reset: 'Reset progress',
  },
  qdevice: {
    tone: {
      required: 'Needed for your 2-server cluster',
      recommended: 'Recommended for your even server count',
      discouraged: 'Not recommended for your odd server count',
      'not-applicable': 'Not applicable to a single server',
    } satisfies Record<QDeviceApplicability, string>,
    /** Text before the witness name, e.g. "2 nodes + QDevice = 3 votes · quorum 2 · witness ". */
    votes: (nodes: number, total: number, quorum: number) =>
      `${nodes} servers + QDevice = ${total} votes · quorum ${quorum} · witness `,
    docs: 'Proxmox docs',
    changeSettings: 'Change QDevice settings',
    on: 'on',
  },
  /** The page with the order list. */
  order: {
    count: (n: number) =>
      n === 0
        ? 'The design needs nothing that has to be ordered.'
        : n === 1
          ? '1 line to order.'
          : `${n} lines to order.`,
    running: 'This cluster is running, so its parts count as already there.',
    runningChange: 'What a change needs stands here as soon as one is open.',
    /** Something has failed: the design stays, so nothing in it says what to buy. */
    repair: {
      disk: 'One disk of the same kind, at least as large as the one that failed.',
      server:
        'A server like the one that failed, if it cannot be repaired. Its parts stand below, under “Already there or not needed”.',
    },
    likeFor: (model: string, size: string) =>
      `New disk of the same size: ${size}, such as ${model}`,
    like: (model: string, size: string, disk: string) => `like ${disk}: ${model}, ${size}`,
    show: 'Show the list',
    fileName: 'quotation-request',
    fileNameAgreed: 'order-agreed',
    fileNamePrices: 'prices',
    fileNameRest: 'rest',
    open: (n: number) => (n === 1 ? '1 thing is still open' : `${n} things are still open`),
    openText: 'To be decided or asked before anybody orders.',
    decide: 'Decide',
    inEach: (each: number) => `${each} in each server`,
    model: 'Model (optional)',
    modelAria: (item: string) => `Model for: ${item}`,
    enterPrices: 'Enter prices',
    wholeServer:
      'Do you buy the servers complete? Then one price at “Proxmox VE server” is enough, and its parts stay empty.',
    price: 'Price each',
    pricePerYear: 'Per year, each',
    priceAria: (item: string) => `Price of one: ${item}`,
    cost: {
      title: 'What it costs',
      text: 'The prices you enter above, for you and the summary on one page. They are not on the order document, in the package for the new team or in a shared link; the project file and the ZIP with all files hold them. StrataProx adds no VAT: enter all of them without it, or all with it.',
      vat: 'VAT',
      vatIs: { open: 'Not said', without: 'Without VAT', with: 'With VAT' },
      currency: 'Currency',
      once: 'Paid once',
      notNeeded: 'Ordered, and no longer needed',
      perYear: 'Per year',
      listWithout: (sum: string) =>
        `plus ${sum} per year for the subscriptions, list price without VAT`,
      netIn: 'The subscriptions are in it at their list price, without VAT',
      double: 'The servers may be counted twice',
      doubleText:
        'The servers have a price, and some of their parts as well. If it is the price of the complete server, leave the prices of its parts empty.',
      listPrice: (sum: string) => `plus ${sum} per year for the subscriptions, list price in euros`,
      none: 'No price entered yet.',
      missing: (n: number, all: number, names: string) =>
        `${n} of ${all} lines have no price yet${names ? `: ${names}` : ''}.`,
      page: 'To the summary on one page',
    },
    arrivals: {
      title: 'What has arrived',
      state: (all: number, came: number) =>
        came === 0
          ? 'Nothing of it yet. Enter what comes, also when it is only a part.'
          : came >= all
            ? 'All of it is there.'
            : `${came} of ${all} pieces are there.`,
      came: 'Arrived',
      cost: 'Paid for one',
      all: 'all there',
      missing: (n: number) => `${n} still to come`,
      agreed: (price: string) => `agreed: ${price}`,
      allCame: 'All of it has arrived',
      agreedSum: 'As agreed',
      sum: 'With what was paid',
      still: 'Still to come',
      noPrice: (n: number) => (n === 1 ? '1 line has no price.' : `${n} lines have no price.`),
    },
    asOthers: 'The same as the others',
    asPlanned: 'As designed',
    aside: {
      sentFor: (name: string) => `Ordered for the change “${name}”, and still on its way:`,
      cost: (sum: string) => `Together ${sum}, by the prices entered.`,
      title: 'Beside the design',
      disks:
        'The last read found these disks failing or nearly worn out. Order a replacement in time:',
      replace: 'Plan the replacement under “Change”',
      sent: (name: string, day: string) =>
        `Ordered for the change “${name}”, which was cancelled on ${day}. Cancelling it did not cancel the order:`,
      settled: 'It has arrived, or is cancelled',
    },
    nothing: 'Nothing to order',
    filesAbove:
      'The files for Excel and Word stand beside the list of the change above; what you enter here goes into them.',
    inChange: (name: string) => `What “${name}” needs`,
    inChangeText: 'What the design has more of than the cluster that runs.',
    inChangeNone: (name: string) => `“${name}” needs nothing that has to be bought.`,
    ofCluster: 'The cluster that runs',
    isOrdered: 'Ordered',
    more: (n: number) =>
      n === 1
        ? 'Since you ordered, the design needs more of 1 part'
        : `Since you ordered, the design needs more of ${n} parts`,
    allOrdered: 'All of it is ordered or already there',
    less: (n: number) =>
      n === 1
        ? 'Ordered, and the design no longer needs it'
        : `Ordered, and the design no longer needs ${n} of it`,
    moreText:
      'Another size, class or tier counts as missing: what was ordered is not it. These files hold only what is missing.',
    runningNone: 'Nothing has to be bought for the cluster as it runs.',
    allThere: 'Everything is there already',
    have: 'We have it already',
    serversThere: 'Already there, with all that is in them:',
    orderIt: 'Order it',
    there: (n: number) => `Already there or not needed (${n})`,
    thereText: 'These are not on the order.',
    cablesText: 'Cables of the same kind and length are one line, whatever they are for.',
    serverCables: 'Choose the cables of the servers',
    deviceCables: 'Cables of the other devices',
    deviceCablesText: 'Backup server, storage, remote maintenance, between the switches',
    speedAria: (name: string) => `Speed: ${name}`,
    ownText: 'What the design does not know.',
    add: 'Add a line',
    newItem: 'New line',
    reason: 'What it is for (optional)',
    reasonAria: (item: string) => `What it is for: ${item}`,
    countAria: (item: string) => `Count: ${item}`,
    removeAria: (item: string) => `Remove ${item}`,
    added: (item: string) => `Added: ${item}`,
    exact: 'Exactly this, no equivalent',
    document: 'Order document',
    documentRest: 'Only what is missing in the order that is out; the names of the files say so.',
    documentSent:
      'All of it is ordered. These files hold the whole list again, for your own papers: do not send them a second time.',
    documentText:
      'For the sales department or a supplier, who need no StrataProx to read it: no server names or IP addresses, but empty columns for article number and price. All fields are optional.',
    sharedNote: 'The same as on the Documentation page, like the language.',
    dealer: 'To (the supplier)',
    words: 'What the words mean',
    wordList: [
      [
        'SFP+, SFP28',
        'Slots in a switch or a network card, for 10 and 25 GbE. A cable with a plug for them goes in, or a module.',
      ],
      ['RJ45', 'The usual network socket. At 10 GbE it is also called 10GBASE-T.'],
      [
        'DAC cable',
        'A short copper cable with both plugs fixed to it, from slot to slot. It needs no modules.',
      ],
      [
        'Transceiver',
        'The module that goes into a slot, so that a fibre or an RJ45 cable can be plugged in.',
      ],
      [
        'Stacking, MLAG, MC-LAG',
        'Two switches work as one: a server is plugged into both, uses both cables at once and goes on if one fails. Both have to be able to do it with each other.',
      ],
      [
        'HBA',
        'A card that connects disks or a storage system directly, without a RAID of its own.',
      ],
      [
        'PDU',
        'The strip of sockets in a rack. C13 and C19 are its sockets for 10 and 16 A, C14 is the plug that goes in.',
      ],
    ] as [string, string][],
    orders: 'Customer (who orders)',
    priceWas: (sum: string) => `${sum} was for another size: does it still hold?`,
    lineTotal: (sum: string) => `${sum} together`,
    contact: 'Contact',
    contactHint: 'For questions, with phone number or email.',
    deliverBy: 'Deliver by',
    address: 'Delivery address',
    note: 'Note',
    excelAgreed: 'Excel as an order, at these prices',
    excelPrices: 'Excel with the prices, for your own company',
    excel: 'Download Excel',
    word: 'Download Word',
    changeNote: 'Customer, delivery address and date are entered here:',
    suggestions: [
      {
        item: 'Warranty and support',
        reason: 'for all servers, next business day',
      },
      { item: 'Spare disk', reason: 'the same as those in the servers, in reserve' },
      { item: 'Installation on site', reason: 'mounting and cabling' },
    ],
  },
  operation: {
    agreed: {
      text: 'Agreed at the handover. It goes from here once it is settled there.',
      title: (n: number) =>
        n === 1
          ? '1 point agreed at the handover is due'
          : `${n} points agreed at the handover are due`,
      later: 'Agreed at the handover, for later',
      go: 'To the handover',
    },
    firewallOn: 'The firewall is on, on every server.',
    firewallOff: (servers: string) => `The firewall is off: ${servers}`,
    firewallStopped: (servers: string) =>
      `The firewall is switched on, but does not run: ${servers}`,
    zfsOkBut: (hosts: string) =>
      `Every ZFS pool of the servers that run is online and without errors. Those of ${hosts} nobody can read while it is off.`,
    zfsOk: 'Every ZFS pool is online and without errors.',
    /** Only the disks Proxmox VE is on have ZFS. */
    guestsAway: (gone: number, there: number) =>
      there === 0
        ? `None of the ${gone} guests was found on the servers`
        : `${gone} guests are no longer on the servers; ${there} were found`,
    uncoveredAccepted: (n: number) =>
      n === 1
        ? '1 guest is in no backup job: accepted in the design check.'
        : `${n} guests are in no backup job: accepted in the design check.`,
    zfsSystem: 'The system disks are online and without errors (ZFS).',
    systemPool: (pool: string) => `${pool} (the system disks)`,
    zfsBad: (host: string, pools: string) =>
      `${host}: ZFS pool with a missing disk or errors: ${pools}`,
    /** What StrataProx looks at before it completes a task by itself. */
    proof: {
      'operate.updates':
        'no server has an update waiting or a restart open, and each has looked for updates in the last days',
      'operate.backup-check':
        'every guest is in a backup job, its last backup is less than two days old, and every job of the last seven days ended well',
      'operate.pbs-check':
        'its datastores have room, a job checks the backups, and all its jobs ended well',
      'operate.ceph-health':
        'Ceph is HEALTH_OK, every OSD takes part, and there is still the room to recover from a failure',
      'operate.disk-health':
        'every SSD says it is healthy, without errors or a worn-out life, and every ZFS pool is online without errors. Disks behind a RAID controller do not tell, nor does one that has never been asked, so with one of them the task stays with you',
      'operate.capacity':
        'the RAM of the running guests fits on the servers without the largest one',
    } satisfies Record<Exclude<Provable, 'operate.firewall-on'>, string>,
    proofText: (what: string) => `StrataProx completes this by itself when a read shows: ${what}.`,
    byHandText: 'StrataProx could complete this from a read, but you do it by hand.',
    calendar: 'Calendar file (.ics)',
    calendarName: 'tasks',
    calendarHint:
      'For Outlook, Google and other calendars: every task on its day, with a reminder at nine. It holds the titles and who is responsible, not the instructions. Download it again after you change a task.',
    calendarText: 'How it is done stands in StrataProx, on the page Operation.',
    task: {
      undo: 'Undo',
      reallyDone: 'The last read says something else. Record it as in order all the same?',
      recorded: (day: string) => `Recorded for ${day}.`,
      undoRead:
        'A read of the servers recorded it. If the next read shows it again, it comes back; to decide yourself, choose “Change the task”.',
      byHand: 'Only I complete it, not a read of the servers',
      own: 'own task',
      once: 'once',
      add: 'Add a task',
      change: 'Change the task',
      how: 'How to do it',
      nothing: 'No instructions were written down.',
      record: 'Another day, or something went wrong',
      firstGuest: 'with the first VM or container',
      noneWaited: (day: string) => `on ${day} no update waited, as read`,
      lastBy: (day: string, who: string) => `last done ${day} by ${who}`,
      first: (day: string) => `due ${day}`,
      responsible: (who: string) => `Responsible: ${who}`,
      wentWrong: (day: string) => `Something was wrong on ${day}:`,
      day: 'Day',
      by: 'Done by',
      result: 'Result',
      results: { ok: 'In order', problem: 'Something was wrong' },
      logNote: 'Note',
      whatWrong: 'What was wrong?',
      repeats: 'Repeats',
      who: 'Responsible',
      note: 'Own note',
      noteHint: 'Stands with the task and in the documentation.',
      title: 'What is to be done?',
      titlePlaceholder: 'e.g. Renew the certificate',
      firstDay: 'First time on',
      onDay: 'On',
      needsDay: 'A task that is done once needs its day.',
      text: 'Instructions',
      commands: 'Commands',
      commandsHint: 'Shown to copy. StrataProx never runs them.',
      save: 'Save',
      cancel: 'Cancel',
      delete: 'Delete',
      deleteConfirm: (task: string) =>
        `Delete the task “${task}”? What was recorded about it stays in the log.`,
      reset: 'Back to the default',
      switchOff: 'Switch off',
      switchOn: 'Switch on',
      offTitle: (n: number) => `Switched off or over (${n})`,
    },
    log: {
      noUpdates: 'No update waits on any server',
      noUpdatesNote:
        'A read of the servers showed it. Who installed the last ones, nobody has noted.',
      byRead: 'A read of the servers showed it.',
      title: 'Log',
      text: 'What was done, by whom and with what result. It can be a chapter of the documentation.',
      task: 'Task',
      all: (n: number) => `Show all ${n}`,
      less: 'Show fewer',
      delete: (task: string, day: string) => `Delete the entry “${task}” of ${day}`,
      forget: (who: string) => `Take the name “${who}” out`,
      forgetConfirm: (who: string) =>
        `Take “${who}” out of every entry of this list? What was done stays. Older versions of the project still have the name.`,
      deleteConfirm: (task: string, day: string) =>
        `Delete the entry “${task}” of ${day}? The task then counts from the entry before it.`,
    },
    title: 'Operation',
    sections: 'Pages of the operation',
    todayText: 'How the cluster is, what is wrong and what is due.',
    tasksText: 'What comes round again, what is done once, and what was done when.',
    now: 'To do now',
    loss: 'Backup & loss',
    lossText: 'Whether everything would come back, and the way back.',
    getBack: 'Get something back',
    choose: 'Choose',
    lastRead: 'What the last read tells',
    notKnown: (n: number) => (n === 1 ? '1 thing is not known' : `${n} things are not known`),
    inOrder: (n: number) => (n === 1 ? '1 thing is in order' : `${n} things are in order`),
    verdict: {
      asOf: (at: string) => `As read on ${at}`,
      says: {
        unknown: (alone: boolean) => `How the ${alone ? 'server' : 'cluster'} is now is not known`,
        stands: (alone: boolean): string =>
          alone
            ? 'The server cannot be controlled'
            : 'The cluster has no majority: nothing can be started or changed',
        now: (alone: boolean) => `The ${alone ? 'server' : 'cluster'} has a fault that cannot wait`,
        today: (alone: boolean) =>
          `The ${alone ? 'server' : 'cluster'} runs, but something needs you today`,
        week: (alone: boolean) => `The ${alone ? 'server' : 'cluster'} runs. Nothing is urgent`,
        mostly: (alone: boolean) =>
          `The ${alone ? 'server' : 'cluster'} runs. What could be read is in order`,
        good: (alone: boolean) =>
          `The ${alone ? 'server' : 'cluster'} runs, and no fault was found on it`,
      },
      counts: {
        now: (n: number) => `${n} to look at now`,
        today: (n: number) => `${n} to look at today`,
        week: (n: number) => `${n} to look at this week`,
      },
      due: (n: number) => (n === 1 ? '1 task is due' : `${n} tasks are due`),
      /** `since`: a day; null = yesterday. */
      news: (n: number, since: string | null) =>
        `${n === 0 ? 'nothing' : n} new since ${since ?? 'yesterday'}`,
      fresh: 'New',
    },
    glance: {
      noBackups: 'without backups, as accepted',
      unread: (n: number) => (n === 1 ? '1 more not read yet' : `${n} more not read yet`),
      online: (n: number, all: number) => `${n} of ${all} servers online`,
      ready: (open: number, all: number) =>
        open === 0 ? 'ready for a loss' : `${open} of ${all} points open for a loss`,
      wrong: (n: number) => (n === 1 ? '1 thing is wrong' : `${n} things are wrong`),
      levels: { good: 'in order', warn: 'something to do', bad: 'urgent', unknown: 'not known' },
      read: (at: string) => `read on ${at}`,
      neverRead: 'not read yet',
      unknown: 'not known yet',
      updates: (n: number, all: number) =>
        n === 0
          ? 'all servers are up to date'
          : `something to install on ${n} of ${all} ${all === 1 ? 'server' : 'servers'}`,
      wereUpToDate: 'up to date at the last read',
      comparing: 'not compared yet',
      attacked: (n: number) =>
        n === 1 ? '1 vulnerability is used in attacks' : `${n} vulnerabilities are used in attacks`,
      repair: (n: number) =>
        n === 0 ? 'nothing to update' : n === 1 ? '1 package to update' : `${n} packages to update`,
      devices: (n: number) =>
        n === 1 ? '1 device to look after again' : `${n} devices to look after again`,
      notLooked: 'nobody looks for vulnerabilities',
    },
    against: 'Servers vs. design',
    againstText:
      'Whether the servers are set up as the design says. Everything StrataProx shows and plans builds on it.',
    result: 'Result',
    readText:
      'Reading changes nothing. The servers also ping each other, which shows whether large packets get through.',
    readBefore: (change: string) => `The servers were read before “${change}” was finished`,
    readBeforeText: 'So what you changed shows as a difference. Read them again first.',
    duringChange: (name: string) => `A change is open: ${name}`,
    withEdits: 'The design has edits that are not on the servers yet',
    asItRuns:
      'The servers are therefore compared with the cluster as it runs, not with the new design.',
    toChange: 'To the change',
    export: 'Pass on & hand over',
    waiting: (n: number) => (n === 1 ? '1 thing to do' : `${n} things to do`),
    notBuilt: 'The cluster does not seem to be built yet',
    notBuiltText:
      'What is here begins once it runs. Until then the deployment plan leads from step to step.',
    today: 'Today',
    onceOpen: (n: number, titles: string) =>
      `${n === 1 ? '1 thing' : `${n} things`} to do once ${n === 1 ? 'is' : 'are'} still open: ${titles}${n > 4 ? ' …' : ''}`,
    awaySince: (host: string, guests: string) =>
      `${host} is back after an outage, and these run on another server since: ${guests}. They may stay there; if ${host} is to carry them again, migrate them in the web interface.`,
    moveLate: (day: string, names: string) =>
      `Planned to move here on ${day}, and not done: ${names}`,
    moveBare: (names: string) => `Moved here, and in no backup job yet: ${names}`,
    nothingDue: 'No task is due.',
    brokenNow: 'Broken',
    open: {
      title: 'Still open',
      unknown: (n: number) => (n === 1 ? '1 thing is not known' : `${n} things are not known`),
      /** `before`: a change is open, and the page of the design rates what comes after it. */
      design: (critical: number, warnings: number, before = false) =>
        `${before ? 'The cluster as it runs, without the open change,' : 'The design check'} has ${[
          critical > 0 ? `${critical} critical ${critical === 1 ? 'finding' : 'findings'}` : '',
          warnings > 0 ? `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}` : '',
        ]
          .filter(Boolean)
          .join(' and ')}`,
      against: (n: number) =>
        `${n === 1 ? '1 thing' : `${n} things`} of the design ${n === 1 ? 'is' : 'are'} not like that on the servers`,
      loss: (n: number, of: number) =>
        `Ready for a loss: ${n} of ${of} points ${n === 1 ? 'is' : 'are'} open`,
    },
    /** After a read that failed. */
    doubt: {
      title: (at: string) => `This was so on ${at}`,
      text: (at: string) =>
        `The attempt to read on ${at} failed. How the cluster is now is not known.`,
    },
    /** Begun and not finished. */
    rounds: {
      titles: {
        updates: 'Updates are being installed',
        maintenance: 'A server is out for maintenance',
        nicNames: 'Network cards are being renamed',
        restore: 'A restore is being tested',
        change: 'A change is open',
        waits: 'Another change waits',
        moves: 'VMs are moving here',
      },
      since: (at: string) => `since ${at}`,
      at: {
        updates: (host: string) =>
          `It is the turn of ${host}. Its guests may be elsewhere, and Ceph may be told not to repair.`,
        maintenance: (host: string) =>
          `${host} is out for the work on it. Its guests may be elsewhere or off, and Ceph may be told not to repair.`,
        nicNames: (host: string) => `It is the turn of ${host}. Its guests may be elsewhere.`,
        restore: (guest: string, begun?: false) =>
          begun === false
            ? `${guest}: the test has begun, nothing is restored yet.`
            : `The copy of ${guest} is still there.`,
        change: (name: string) => name,
        waits: (name: string) => name,
        moves: (n: string) => `${n.replace('/', ' of ')} VMs have moved and are confirmed.`,
      },
      halfway: (names: string) =>
        `Off on the old platform, and not running here yet: ${names}. Finish it, or switch the old one on again.`,
      go: 'Go on',
      after: (name: string) => `Its turn comes after “${name}”.`,
      toOpen: 'Show the order',
    },
    undated: (n: number) =>
      n === 1
        ? '1 task has no date yet, so nobody knows whether it is due. Record when it was last done.'
        : `${n} tasks have no date yet, so nobody knows whether they are due. Record when they were last done.`,
    neverRead: 'StrataProx has not read the servers yet, so it cannot say how the cluster is.',
    oldRead: 'The last read is more than two days old. How the cluster is now may differ.',
    toRead: 'Read the servers',
    wrong: (n: number) => (n === 1 ? '1 thing is wrong' : `${n} things are wrong`),
    wrongOf: (servers: number, backups: number) =>
      `${servers} on the servers, ${backups} with the backups`,
    memory: {
      title: 'Swap and RAM at their worst',
      unread:
        'The servers do not tell it: Proxmox VE has not recorded it yet, or the last read is of an older collector script.',
      text: 'What Proxmox VE recorded before the last read. The cache of ZFS counts as free, as it gives way.',
      server: 'Server',
      what: 'What',
      swap: 'Most swap',
      ram: 'Least free RAM',
      day: 'In 24 hours',
      month: 'In 30 days',
      of: (n: string, total: string) => `${n} of ${total} GB`,
    },
  },
  docs: {
    eyebrow: 'Documentation',
    title: 'Documentation',
    intro: 'The plan as a document for others: choose how much it tells, then export it.',
    /** For a cluster that runs already. */
    running: {
      introBuilt:
        'Your cluster as a document for others: choose how much it tells, then export it. It describes the installation as it was set up.',
      intro:
        'Your cluster as a document for others: choose how much it tells, then export it. It describes the cluster as designed, names first what was read otherwise on the servers, and holds what you confirm here.',
      levels: {
        page: 'For whoever decides, on one page: what it is, what happens when something fails, and what it costs once prices are entered.',
        overview: 'For a customer or management: the installation in plain words.',
        design: 'For an IT team: the overview plus network, addresses, ports and checks.',
        full: 'For whoever runs it: also the routines. The steps to set up a server can be added.',
        emergency:
          'To print and hang up: where to sign in, what to do for each failure, switching everything off and on.',
      } satisfies Record<ReportLevel, string>,
      open: (n: number) => `The cluster has ${n} open ${n === 1 ? 'warning' : 'warnings'}`,
      contentsNote: (names: string) => `Not in this document: ${names}. Tick what you need.`,
    },
    questions: {
      nav: 'Not confirmed',
      title: (n: number) =>
        `${n} ${n === 1 ? 'question' : 'questions'} open for the chosen chapters`,
      done: 'Everything is confirmed',
      intro:
        'The servers do not tell these. Your answer goes into the document; without one, it says “not confirmed” there. Only what the chosen chapters mention is asked.',
      setting: 'Go to setting',
      planned: (value: string) => `In the design: ${value}`,
      seen: 'Known from the last read.',
    },
    help: {
      title: 'Who helps',
      intro:
        'Whom to call when something fails, and where things are. It stands on the emergency sheet and on the page “Emergency”, in no other document. What you leave empty is a line to write on.',
      name: 'Name',
      phone: 'Phone',
      role: 'Who that is',
      rolePlaceholder: 'e.g. Internet provider',
      add: 'Add someone',
      remove: (role: string) => `Remove: ${role}`,
      placesTitle: 'Where it is kept',
      placesHint:
        'Only the place, such as “safe, 2nd floor”. Never a password: the sheet hangs next to the servers.',
      none: 'Nobody has been entered yet. In an emergency you would look for the numbers first.',
      enter: 'Enter who helps',
      change: 'Change',
    },
    approval: {
      title: 'Checked and approved',
      intro:
        'Have you checked everything, and do you stand for it? Then the documents say so with your name, instead of “without warranty”.',
      notTheChange: (name: string) =>
        `This is about the cluster as it runs. It does not approve the open change “${name}”. Once that is finished, the design is another one: then it is to be checked and approved again.`,
      notYet: 'Not approved yet',
      given: (who: string, on: string) => `Approved by ${who} on ${on}`,
      ended: (who: string, on: string) => `The approval by ${who} of ${on} no longer counts`,
      changed: (what: string) =>
        `The design has changed since: ${what}. The documents say “without warranty” again until somebody has checked the plan anew.`,
      takeBack: 'Take the approval back',
      open: (n: number) => (n === 1 ? '1 thing is still open:' : `${n} things are still open:`),
      broken: (n: number) =>
        n === 1
          ? 'Wrong on the servers at the last read:'
          : `${n} things were wrong on the servers at the last read:`,
      openText: 'You can approve the plan all the same.',
      name: 'Your name',
      company: 'Company',
      confirm: 'I have checked this plan and take responsibility for it.',
      approve: 'Approve the plan',
      again: 'Approve it again',
      note: 'It ends by itself as soon as the design changes. The complete plan keeps its warning to check every command, and StrataProx itself still comes without warranty.',
    },
    sectionsNav: 'Sections of this page',
    chaptersNav: 'Chapters of the document',
    onPage: 'On this page',
    inDocument: 'In the document',
    levelNav: 'Level of detail',
    level: 'How much should the document tell?',
    levels: {
      page: 'For whoever decides, on one page: what it is, what happens when something fails, and what it costs once prices are entered.',
      overview: 'For a customer or management: the solution in plain words, without commands.',
      design: 'For an IT team: the overview plus network, addresses, ports and checks.',
      full: 'For whoever builds it: everything, with every step, command and script.',
      emergency:
        'To print and hang up: where to sign in, what to do for each failure, switching everything off and on.',
    } satisfies Record<ReportLevel, string>,
    contents: 'Chapters',
    chosen: (n: number, all: number) => `${n} of ${all}`,
    contentsNote: 'Each level remembers its own chapters. Chapters without content are not listed.',
    costsNote: 'Prices appear only in the chapter “Licence costs”.',
    security: 'Security concept',
    framework: 'References to a standard or law',
    frameworkHint:
      'Adds a column that names the matching section. The document never claims that a standard or law is met.',
    frameworks: {
      none: 'None',
      iso27001: 'ISO 27001',
      grundschutz: 'BSI IT-Grundschutz',
      nis2: 'NIS2 (EU)',
      dsv: 'Data protection (CH)',
    },
    titlePage: 'Title and introduction',
    customer: 'Customer or recipient',
    company: 'Prepared by',
    introduction: 'Introduction',
    introductionHint:
      'Optional, e.g. the goal of the project. It stands at the start of the document.',
    language: 'Language',
    exportTitle: 'Other formats',
    word: 'Word',
    wordText: 'A .docx with Word’s own heading styles, so your template can be applied.',
    pdfText: 'Opens the print dialog. Choose “Save as PDF” there.',
    changeOpen: (name: string) => `The document shows the cluster before the change “${name}”`,
    changeOpenText: 'As soon as you finish the change, it shows the target.',
    changeWaitsText: (names: readonly string[]) =>
      `${names.map((n) => `“${n}”`).join(' and ')} ${names.length === 1 ? 'waits' : 'wait'} meanwhile and may be on the servers in part: the document says so at its beginning.`,
    printOrPdf: 'Print or PDF',
    copy: 'OneNote, Outlook, Teams',
    copyText: 'Copies headings, lists and tables to paste. Copy the diagram separately.',
    copyFormatted: 'Copy formatted',
    copyDiagram: 'Copy diagram',
    copied: 'Copied',
    markdown: 'Markdown',
    markdownText: 'For a wiki or Git. The picture is linked as a file, which is in the ZIP.',
    downloadMarkdown: 'Download .md',
    diagramSaved: 'This browser does not allow copying pictures, so the diagram was downloaded.',
    failed: 'That did not work in this browser.',
    preview: 'Preview',
    open: (critical: number, warnings: number) =>
      `The plan still has ${[
        critical ? `${critical} critical point${critical === 1 ? '' : 's'}` : '',
        warnings ? `${warnings} warning${warnings === 1 ? '' : 's'}` : '',
      ]
        .filter(Boolean)
        .join(' and ')}`,
    openText:
      'The overview names only what is broken or not on the servers, not the other warnings. Solve or accept them before you hand it out.',
  },
  export: {
    handover: {
      title: 'Hand over the installation',
      text: 'What is left before you hand it over. StrataProx reads most of it from the project.',
      notYet: 'Nothing is installed yet. The list opens once the first step on a server is done.',
      ready: 'Nothing is left: the installation can be handed over.',
      handedOver: (day: string) =>
        `Nothing is left: the installation was handed over, with the record signed on ${day}.`,
      complete: 'ready',
      left: (n: number) => `${n} left`,
      isDone: 'done',
      isOpen: 'open',
      isLater: 'later',
      after: (what: string) => `Comes after “${what}”.`,
      go: 'Go there',
      whatIsOpen: 'What is open',
      doHere: 'Do it here',
      tick: 'It is filed',
      untick: 'Take back',
      getRecord: 'Download the record',
      resolve: 'Resolve or accept them',
      repair: 'To the repairs, on Today',
      testsRest: (done: number, all: number) =>
        `${done} of ${all} passed. The others have a result and are open points above.`,
      getSigned: 'Download the signed text',
      getToday: 'Download one of today, unsigned',
      scanFile: '6-signed-record',
      points: {
        show: 'Show',
        more: 'Another open point, which StrataProx does not know',
        add: 'Add it',
        who: 'Who',
        until: 'By when',
        settled: 'It is settled',
        accepted: 'accepted',
        unchecked: 'Not checked yet:',
        past: 'This day is over: enter one that is still to come.',
        forAll: (n: number) => `Enter it for the ${n} that lack it`,
      },
      recordFile: 'handover-record',
      package: 'Package for the new team',
      packageText:
        'One ZIP with every document as Word, the emergency sheet to print, the record, the project file, and addresses and switch ports as tables. No setup scripts and no passwords.',
      packageConfiguration: 'The configuration files of the servers are in it too, as planned.',
      packageEarly: 'It holds what is known now. Download it again once the record is signed.',
      getPackage: 'Download the package',
      signOpen: (what: string) =>
        `This is still open, and whoever signs should know it:\n\n${what}\n\nSign all the same?`,
      signPoints: (n: number) =>
        n === 1
          ? '1 open point, as it stands in the record'
          : `${n} open points, as they stand in the record`,
      isSigned: 'It is signed',
      signedOn: (day: string) => `Signed on ${day}.`,
      unsign:
        'Take the signature back? StrataProx then forgets the signed text, and the next one that is signed is that of its own day. Download the signed text first if you want to keep it.',
      movedDraft: (at: string) =>
        `The project has changed since this record was downloaded (${at}). What gets signed is the downloaded one: download it again if it is not signed yet.`,
      movedSigned: (at: string) =>
        `The project has changed since the signed text was made (${at}). The signed one stays as it is; “of today” shows how it is now.`,
      items: {
        change: {
          title: 'Open change',
          done: 'None.',
          open: () => 'Finish it first: until then, the documents show the cluster before it.',
        },
        steps: {
          title: 'Steps of the plan',
          done: 'All steps before the tests are ticked.',
          open: (done: number, total: number) =>
            `${done} of ${total} are ticked; the tests are counted on their own.`,
        },
        ready: {
          title: 'Kept outside the cluster',
          done: 'Rescue file, passwords and emergency sheet are at another place.',
          open: (done: number, total: number) =>
            `${done} of ${total} are confirmed. The list below says which, such as the rescue file, the passwords and the emergency sheet on paper.`,
        },
        once: {
          title: 'Once, before people work on it',
          done: 'All is done.',
          open: (done: number, total: number) => `${done} of ${total} are done.`,
        },
        tests: {
          title: 'Tests',
          done: 'All passed.',
          open: (done: number, total: number, running?: boolean) =>
            running
              ? `${done} of ${total} passed. Each stops something on purpose: do them in a maintenance window. The record says which were not done.`
              : `${done} of ${total} passed.`,
        },
        broken: {
          title: 'What is open, and who sees to it',
          done: 'Each has somebody and a day. The record names them.',
          open: (done: number, total: number) =>
            `${done} of ${total} have somebody and a day. What is repaired goes by itself with the next read.`,
        },
        findings: {
          title: 'Open warnings',
          done: 'Each is resolved, accepted, or somebody sees to it until a day.',
          open: (n: number) =>
            n === 1
              ? '1 is open: resolve it, accept it, or enter who sees to it and until when.'
              : `${n} are open: resolve them, accept them, or enter who sees to them and until when. What another line of this page names is not counted again here.`,
        },
        routines: {
          title: 'Routines',
          done: 'Each was done once.',
          open: (done: number, total: number) =>
            `${done} of ${total} were done once. Show the new team how.`,
        },
        deployment: {
          title: 'Access of StrataProx',
          done: 'No deployment is open.',
          open: (done: number): string =>
            done > 0
              ? 'The deployment is still open. Ending it removes its key from the servers.'
              : 'It is under way: finish it first. Ending it then removes its key from the servers.',
        },
        record: {
          title: 'Handover record',
          done: 'Signed.',
          open: () =>
            'With the test results, the open points and lines to sign. Print it and have both sides sign it, then tick it here. If you look after it yourself, your own signature is enough.',
        },
        filed: {
          title: 'Documentation filed',
          done: 'Filed.',
          open: () =>
            'File the package below with the signed record, and keep passwords and keys in your vault.',
          outdated: (change: string) =>
            `The change “${change}” came after what was filed. Download the package below again, file it, and print the emergency sheet anew.`,
          again: 'It is filed again',
        },
      },
    },
    passOn: {
      title: 'Pass on the plan',
      text: 'At any time: the files fit what the project is now.',
      who: 'Who is it for?',
      to: {
        customer: {
          label: 'Customer or management',
          short: 'The solution in plain words, as Word or PDF.',
        },
        sales: {
          label: 'Sales or supplier',
          short: 'What to order, as Excel or Word.',
        },
        installer: {
          label: 'Whoever installs it',
          inUse: 'Whoever works on it',
          short: 'All files, and the complete document.',
        },
        colleague: {
          label: 'A colleague with StrataProx',
          short: 'The project itself, as a link or a file.',
        },
        backup: {
          label: 'Yourself, as a backup',
          short: 'The project file, to open it again later.',
        },
      },
      nothingToOrder: 'There is nothing to order.',
      customerText: (chapters: string) =>
        `A document without IP addresses and commands. In it: ${chapters}.`,
      word: 'Download Word',
      look: 'Look at it first, or print a PDF',
      salesText:
        'Written for people without StrataProx: counts and parts, with empty columns for article number and price.',
      salesOpen: (n: number) =>
        n === 1
          ? '1 part is not decided yet; the document says so.'
          : `${n} parts are not decided yet; the document says so.`,
      toOrder: 'Look at the order list, add a contact and a delivery address',
      toChange: 'Look at the change and what it needs',
      documentText: 'The same plan as one document, with every step, command and address.',
      documentInUse: 'The documentation as one Word document, with every address and routine.',
      linkText:
        'The project travels in the link itself: nothing is uploaded, and whoever has the link can read it.',
      fileInstead:
        'Or the project file. Unlike the link, it always holds everything, with all names: the data read from the servers, the VMs, the ticks and the log. “Leave out names” does not count for it.',
      fileText:
        'Everything you entered, incl. accepted risks, ticks and the log. To open it again: Projects → New project → A project file.',
      file: 'Download project file',
      zipText:
        'One folder per stage and server with the scripts and configuration files (answer files once they are made), plus the plan as README.md, the collector and the project file.',
      zipInUse:
        'The complete documentation, the emergency sheet, addresses and switch ports, the collector and the project file. The scripts for new servers are left out: here they would overwrite the network.',
      zipChange: (name: string) =>
        `The documentation of the cluster as it runs, the emergency sheet and the project file, and in a folder of its own the plan of the change “${name}”. Setup scripts only for servers that this change adds or installs again.`,
      zipCount: (n: number) => `${n} file${n === 1 ? '' : 's'}`,
      zip: 'Download all files (ZIP)',
      language: 'Language of the files',
      languageShared: 'For every document of this project.',
      languageScripts:
        'For every document of this project. Scripts print their messages in this language too.',
    },
  },
};

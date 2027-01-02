// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Project menu and variant comparison (PLAN.md v1.5 item 6). */
export const projects = {
  menu: 'Projects',
  menuTitle: 'Open, create or compare projects',
  list: 'Recent projects',
  all: (n: number) => `All projects (${n})`,
  start: {
    title: 'New project',
    text: 'Your other projects stay as they are.',
    welcome: 'Welcome to StrataProx',
    customers: 'Do you look after several customers?',
    toCustomers: 'Add them first',
    /** On the website, at once: what it can do and what not. */
    webOnly:
      'Here in the browser it plans and makes the documents and commands. Reading, installing and watching servers needs the self-hosted StrataProx, which is free as well.',
    webGet: 'How to get it',
    welcomeText:
      'It plans Proxmox VE clusters, sets them up with you and looks after them. Everything belongs to a project; choose how your first one starts.',
    newName: 'New Proxmox VE project',
    question: 'Choose how to start',
    back: 'All projects',
    /** After “New project” in the top bar. */
    notYet: 'not created yet',
    fileName: 'Name of the project',
    fileNameHint: 'Empty: as it is called in the file.',
    backTo: (name: string) => `Back to “${name}”`,
    ways: {
      new: {
        title: 'A new cluster',
        text: 'You plan everything, from the network to the backup, also for VMs from VMware or Hyper-V.',
      },
      running: {
        title: 'A running cluster',
        text: 'StrataProx reads it and shows how it is built and what is missing. It changes nothing.',
      },
      sample: {
        title: 'Nothing yet, just looking',
        text: 'Open a finished sample and try everything with it.',
      },
      file: {
        title: 'A project file',
        text: 'Exported from StrataProx, or written by the collector script.',
      },
    },
    next: {
      new: {
        title: 'A new cluster',
        text: 'You can change these answers later. After that comes how many servers there are; the rest has a safe default.',
        go: 'Start the design',
      },
      sample: {
        title: 'Choose a sample',
        text: 'It opens as a project of its own. Change or delete it as you like.',
      },
      file: { title: 'Load the file', text: 'StrataProx tells by itself which kind it is.' },
    },
    name: 'Name of the project',
    nameHint: 'You can change it any time.',
    drop: 'Drop the file here',
  },
  page: {
    title: 'Projects',
    compare: 'Compare',
    choose: 'Choose two projects to compare.',
    chooseOther: 'Now choose the other one.',
    pick: 'Choose',
    chosen: 'Chosen',
    find: 'Find by name or number',
    notFound: (name: string) => `No project has “${name}” in its name or number.`,
    states: { planned: 'Planned', building: 'Being set up', running: 'Running' },
    change: (name: string) => `Change: ${name}`,
    goOn: 'Go on',
    save: 'Save',
    cancel: 'Cancel',
    rename: (name: string) => `Rename ${name}`,
    duplicate: (name: string) => `Duplicate ${name} as a variant`,
    export: (name: string) => `Export ${name} as a file`,
    reset: (name: string) => `Reset ${name} to the defaults`,
    score: (score: number) => `Design ${score} of 100`,
    steps: (done: number, total: number) => `${done} of ${total} steps done`,
    problemsThen: (n: number) =>
      n === 1 ? '1 thing was wrong at the last read' : `${n} things were wrong at the last read`,
    neverDone: (n: number) =>
      n === 1 ? '1 task has never been done' : `${n} tasks have never been done`,
    problems: (n: number) => (n === 1 ? '1 thing is wrong' : `${n} things are wrong`),
    due: (n: number) => (n === 1 ? '1 task is due' : `${n} tasks are due`),
    kept: (n: number) => (n === 1 ? '1 kept state' : `${n} kept states`),
    keptText: 'Clusters as they were before a change, to look something up or to compare.',
    keptOf: (name: string) => `Kept state of ${name}`,
    unsentOf: (name: string) => `Work on ${name} that could not be stored`,
    unsentText:
      'It is the newest state of this browser, and the project it belongs to was changed or deleted elsewhere. Take out of it what you need, or go on with it.',
    keptTile: 'As it was before the change. Nothing here says how the cluster is now.',
    well: 'All is well',
    notDue: 'No task is due',
    mostWell: 'Nothing wrong found, but not everything could be read',
    readAt: (at: string, old: boolean) =>
      old ? `Last read ${at}: too old to say how it is` : `Last read ${at}`,
    neverRead: 'The servers were not read yet',
  },
  open: 'Open',
  current: 'open now',
  changed: (date: string) => `changed ${date}`,
  create: 'New project',
  duplicate: 'Duplicate as variant',
  duplicateName: (name: string) => `${name} – variant`,
  compare: 'Compare projects…',
  compareNeedsTwo: 'Needs two projects: duplicate this one as a variant first.',
  remove: (name: string) => `Delete ${name}`,
  removeConfirm: (name: string) =>
    `Delete the project "${name}"? It is gone from this browser; export it first if you may need it.`,
  stored: 'Saved in this browser only. Export a project to keep or share it.',
  /** Older versions and deleted projects, as the self-hosted service keeps them. */
  versions: {
    menu: 'Versions of this project',
    save: 'Save a version now',
    saveName: 'Name of the version',
    savePlaceholder: 'e.g. Before the new switches',
    savedAs: (name: string) => `Kept as “${name}”. You find it in this list.`,
    by: (name: string) => `by ${name}`,
    compare: 'Compare with now',
    title: (name: string) => `Versions of “${name}”`,
    close: 'Close',
    intro:
      'StrataProx keeps the newest versions of each project, then one for every ten minutes, every hour and every day, for 30 days. Those before a reset, a restore, the end of a change or a read of other servers stay longer, and those you save with a name longest. Restoring one makes it the current version; the version it replaces stays in this list, so restoring can be undone.',
    loading: 'Loading…',
    none: 'No older versions yet: they come with the next changes.',
    named: (name: string) => `named “${name}” then`,
    byRead: 'Servers updated by a read',
    withChange: (change: string) => `with the open change “${change}”`,
    marked: 'Before a reset, a restore, the end of a change or other servers',
    openCopy: 'Add as a copy',
    restore: 'Restore',
    restoreConfirm: (at: string, label: string) =>
      `Make the version${label ? ` “${label}”` : ''} of ${at} the current one? The current version stays in the list.`,
    restored: (at: string) => `The version of ${at} is the current one now.`,
    changedMeanwhile:
      'The project was changed in another browser meanwhile. It now shows that version; nothing was restored.',
    viewOnly: 'Nothing was restored: you may only look at this project.',
    copyName: (name: string, at: string) => `${name} (${at})`,
    copied: (name: string, customer: string) =>
      customer
        ? `“${name}” was added to the projects of ${customer}.`
        : `“${name}” was added to your projects.`,
    deletedTitle: 'Deleted projects',
    noneDeleted: 'None. StrataProx keeps the last 50 deleted projects.',
    deletedAt: (at: string) => `deleted ${at}`,
    bringBack: 'Bring back',
    broughtBack: (name: string) => `“${name}” is back, with everything in it.`,
    unreachable: 'StrataProx cannot be reached. Try again in a moment.',
  },
  /** Projects kept by the self-hosted service (PLAN.md v2.0, decision (a)). */
  /** Whose the projects are; only where several customers are looked after. */
  numbers: {
    customers: 'Customer number',
    projects: 'Project number',
    both: 'Customer number and project number',
    of: (code: string) => `No. ${code}`,
    hint: 'Filled in by StrataProx. Type your own if you have numbers already.',
    wrong: (max: number) => `Up to ${max} digits or letters, and hyphens in between.`,
    change: (name: string) => `Change the name or number of ${name}`,
  },
  customers: {
    title: 'Customers and projects',
    forWhom: 'For which customer?',
    choose: 'Choose …',
    others: 'Projects',
    own: 'Our own',
    add: 'New customer',
    name: 'Name of the customer',
    nameHint: 'Their projects, connections, reports and the rights to see them belong together.',
    known: 'There is a customer with this name already.',
    create: 'Add the customer',
    cancel: 'Cancel',
    projects: (n: number) => (n === 0 ? 'no project' : n === 1 ? '1 project' : `${n} projects`),
    needs: (n: number) => (n === 1 ? '1 project needs you' : `${n} projects need you`),
    noProject: 'No project yet.',
    newProject: 'New project',
    overview: 'Overview',
    rename: 'Name',
    save: 'Save',
    saved: 'Saved.',
    move: 'Move to another customer',
    moveTo: (project: string) => `Whose is “${project}”?`,
    moveText:
      'Whoever has rights for the new customer sees it from then on, and the others no more. Its connections go along.',
    moved: (project: string, customer: string) => `“${project}” belongs to ${customer} now.`,
    connections: 'Connections',
    noConnections: 'None. They are made on the page Connections of a project.',
    people: 'Who has access',
    peopleText: 'Administrators see everything. Change the others under Settings → People.',
    onlyAdmins: 'Only administrators.',
    toPeople: 'To the people',
    mail: {
      title: 'Report for this customer',
      text: 'After the nightly read: what is wrong and what is due in their projects, and nothing about anybody else. It goes out besides the email for your own team.',
      to: 'Goes to',
      nobody: 'Nobody yet.',
      language: 'Language',
      noServer: 'First set up the mail server under Settings → Email.',
      toServer: 'To the mail server',
    },
    leave: {
      title: 'This customer leaves',
      text: 'Give them their documents first. Then everything of theirs can go for good.',
      handOver: 'Projects → open → Documentation → Pass on & hand over',
      go: 'Delete everything of theirs',
      list: (projects: number, deleted: number, servers: number, files: number, snippets: number) =>
        `Deleted for good: ${projects} ${projects === 1 ? 'project' : 'projects'} with all versions${deleted ? `, ${deleted} deleted before` : ''}, ${servers} ${servers === 1 ? 'connection' : 'connections'} with everything that was read${files ? `, ${files} ${files === 1 ? 'file' : 'files'}` : ''}${snippets ? `, ${snippets} ${snippets === 1 ? 'snippet' : 'snippets'}` : ''}, and the report by email. It cannot be brought back.`,
      first: (hosts: string) =>
        `The key of StrataProx stays on their servers: ${hosts}. Take it off first, as long as the connection is there: Settings → Connections → “Remove, also on the server”.`,
      people: 'These people have no other customer. Remove them, too:',
      type: (name: string) => `Type “${name}” to confirm`,
      confirm: 'Delete for good',
      running: 'A deployment of theirs is still open. End it first.',
      done: (name: string) => `${name} is gone from StrataProx.`,
      keys: (hosts: string) =>
        `The key of StrataProx is still on: ${hosts}. With it StrataProx could only read, and it reads no more. Whoever looks after these servers takes it off with: bash /root/strataprox-reader.sh --remove`,
    },
  },
  /** What differs between two versions (engine/whatChanged.ts). */
  openNamed: (name: string) => `Open the project “${name}”`,
  openCustomer: (name: string) => `To the customer “${name}”`,
  whatChanged: {
    portsOf: (host: string) => `Ports of ${host}`,
    withoutCable: (host: string) => `Without a cable on purpose, on ${host}`,
    cableOf: (port: string) => `Cable of ${port}`,
    title: 'What changed',
    every: 'Every setting that differs',
    differs: 'differs',
    after: 'What changed after it',
    hide: 'Hide',
    then: (who: string, what: string) => `Then${who && `, by ${who}`}: ${what}`,
    nothing: 'Nothing that counts.',
    more: (n: number) => `and ${n} more`,
    other: 'Something else',
    parts: {
      ...{ riskAcceptances: 'Accepted risks', checklistState: 'Ticks in the plan' },
      ...{ testResults: 'Results of the tests', routinesDone: 'Tasks that are done' },
      ...{
        recordSigned: 'Handover record',
        handover: 'Open points of the handover',
        taskLog: 'Log of the tasks',
      },
      approval: 'Approval of the documents',
      ...{ servers: 'What was read from the servers', guests: 'VMs and containers' },
      ...{
        change: 'The open change',
        asRuns: 'The design as it runs',
        history: 'Finished changes',
      },
      ...{ follows: 'Connection to the cluster', followsBackup: 'Connection to the backup server' },
      ...{ devices: 'Devices beside the cluster', backupServer: 'What the backup server says' },
      ...{
        prepared: 'Prepared changes',
        updateRound: 'Round of updates',
        leftRound: 'Guests away from their server',
        nicRound: 'Names of the network cards',
      },
      ...{ restoreTests: 'Tests of the backups', ready: 'Ready for a loss' },
      ...{ deployed: 'End of the deployment', rebuild: 'Set up again after a loss' },
      ranWith: 'Scripts that ran',
      ...{ moves: 'VMs that move here', services: 'Services' },
    },
    /** Device by device (engine/changedDevices.ts). */
    devices: {
      ports: (name: string) => `${name}: ports`,
      bridge: (name: string) => `Port of ${name}`,
      bridgeName: 'Name of the bridge',
      cableOf: (port: string) => `Cable of ${port}`,
      bonds: 'Bonds',
      vlansOf: (port: string) => `VLANs on ${port}`,
      plain: 'untagged',
      rows: (name: string) => `${name}: order of the ports`,
      ...{ oneRow: 'one row', fromTop: 'from the top left', fromBelow: 'from the bottom left' },
      port: (name: string, port: string) => `${name}, port ${port}`,
      untagged: 'untagged',
      tagged: 'tagged',
      cables: 'Cables',
      moved: (n: number) => `${n} in another place`,
      many: (n: number) => `${n} changed`,
      ...{ otherDevice: 'Name of a device', otherDevices: 'Your own devices' },
      actsWith: (name: string) => `${name} acts as one with`,
      units: (n: number) => `${n} U`,
      inRack: (rack: string, from: number, to: number) =>
        from === to ? `${rack}, unit ${from}` : `${rack}, units ${from}–${to}`,
      noRoom: 'no room in the rack',
      places: 'Places in the rack',
      feeds: (name: string) => `${name}: power supplies`,
      ups: 'UPS',
      outlets: (n: number) => (n === 1 ? '1 outlet' : `${n} outlets`),
      watts: (name: string) => `${name}: power`,
      room: (name: string) => `${name}: room`,
    },
    order: {
      model: (what: string) => `Model: ${what}`,
      there: (what: string) => `Already there: ${what}`,
      price: (what: string) => `Price: ${what}`,
      other: 'Order list: delivery, own lines and the like',
      changed: 'changed',
    },
    withModule: ' with an RJ45 module',
    guest: (name: string) => `VM or container ${name}`,
    switchOf: (port: string) => `Switch of ${port}`,
    areas: {
      manager: 'Proxmox Datacenter Manager',
      'network.switch': 'Switches between the servers',
      'network.jacks': 'Sockets of the servers and switches (RJ45 or SFP+)',
      'network.portVlans': 'Default VLAN and tagged VLANs of ports',
      'network.vlanNames': 'What VLANs are for',
      'network.devicePorts': 'Ports of the backup server and the NAS',
      'network.serverNets': 'Further networks of the servers',
      'network.portSwitch': 'Which switch a port goes to',
      'network.nodeSwitches': 'Which switch a port of a single server goes to',
      'network.cables': 'Cables',
      'network.sockets': 'Sockets at the back of the servers',
      'network.noCable': 'Ports without a cable, on purpose',
      'network.nodePorts': 'Servers with other ports',
      'network.storageFirst': 'Which port carries what',
      'network.nodeNicNames': 'Names of the network cards',
      'network.naming': 'Names of servers and devices',
      'network.addressing': 'Addresses',
      'network.devices': 'Your own devices with an address',
      'network.vlanColors': 'Colours of the VLANs',
      'storage.ceph': 'Ceph',
      'network.storageApart': 'Ports of the storage',
      'network.jackOn': 'Which switch a device is plugged into',
      'network.jackKept': 'Which switch a device is plugged into',
      'network.oneCorosyncLink': 'One Corosync link only',
      'network.oob': 'Remote maintenance',
      'backup.joined': 'Guests taken into the backup job',
      'backup.datastore': 'Datastore of the backup server',
      'backup.pbsStorage': 'Name of the backup storage',
      'backup.uplink': 'Switch of the backup server',
      'backup.veeamAddress': 'Address of the Veeam server',
      'backup.subscription': 'Subscription of Proxmox VE',
      'backup.features': 'Backup: special features',
      'storage.mainName': 'Name of the storage for new VMs',
      'storage.mainNodes': 'Servers with the storage for new VMs',
      'storage.mainContent': 'What the storage for new VMs holds',
      'storage.sanPortSpeed': 'Speed of the SAN ports',
      'storage.sharedFileProtocol': 'Protocol of the NAS',
      'storage.sharedUplink': 'Switch of the NAS or SAN',
      'storage.sharedAddresses': 'Addresses of the NAS or SAN',
      'storage.zfs': 'ZFS disks',
      'storage.local': 'Local disks',
      'cluster.qdeviceUplink': 'Switch of the QDevice',
      'cluster.compute': 'Hardware of the servers',
      'notifications.mails': 'Who gets which message',
      'install.mailto': 'Mail address at the installation',
      'power.watts': 'Power of the devices',
      'power.rooms': 'UPS of each room',
      'backup.jobs': 'Backup jobs',
      'rooms.switches': 'Which room something stands in',
      'rooms.names': 'Names of the rooms',
      'racks.own': 'Own things in the rack',
      'switchFaces.own': 'Your own devices on the switches',
      'switchFaces.faces': 'Ports of the switches',
      'rooms.storage': 'Which room something stands in',
      'rooms.moreSwitches': 'Which room something stands in',
      'rooms.backup': 'Which room something stands in',
      'rooms.qdevice': 'Which room something stands in',
      'rooms.oob': 'Which room something stands in',
      'rooms.router': 'Which room something stands in',
      'windows.maxPerServer': 'Windows VMs at most at once on one server',
      'rooms.both': 'A second room',
      ...{ meta: 'About the project', cluster: 'Servers and cluster', network: 'Network' },
      ...{ storage: 'Storage', backup: 'Backup', install: 'Installation' },
      ...{ operations: 'Tasks', security: 'Security', notifications: 'Notifications' },
      ...{ rooms: 'Rooms', report: 'Documents', migration: 'Move from another platform' },
      ...{ windows: 'Windows licences', power: 'Power and UPS', monitoring: 'Monitoring' },
      ...{ order: 'Order list', racks: 'Racks', switchFaces: 'Switches' },
    },
  },
  sync: {
    otherIn: (name: string) =>
      `${name} is signed in now in this browser. This tab showed the work of somebody else before, and was loaded again. What you do here is logged under ${name}.`,
    otherInTitle: 'Another person is signed in',
    arrived: (name: string) =>
      `“${name}”, which was made while StrataProx did not answer, is stored now. You find it under Projects.`,
    wentAway:
      'The project you had open last is not among yours any more: somebody deleted it, or it is no longer shared with you. Look under “Deleted projects”.',
    dropMine: 'Close this, and your own values are gone for good? They are in no older version:',
    stored:
      'Kept by StrataProx: you see the same projects in every browser you sign in with. Older versions of each are kept.',
    yours: 'What you may look at. An administrator decides what that is.',
    removeConfirm: (name: string) =>
      `Delete the project "${name}"? It is gone for every browser; StrataProx keeps a copy: you find it under “Deleted projects”.`,
    variant: (name: string) => `${name} (from this browser)`,
    offline:
      'StrataProx cannot be reached. Your changes are kept in this browser and sent when it is back.',
    conflict: (name: string, variant: string, who: string) =>
      `${who} has changed “${name}” meanwhile. It now shows that version; your changes are kept as “${variant}”.`,
    deleted: (name: string, variant: string) =>
      `Somebody deleted “${name}” meanwhile. Your changes were not stored yet, so they are kept as “${variant}”, among your projects.`,
    gone: (name: string) =>
      `Somebody deleted “${name}”, which was open here. You find it under “Deleted projects”.`,
    purged: (name: string) => `“${name}”, which was open here, was deleted for good.`,
    missing: (name: string) =>
      `StrataProx has “${name}” no more, though nobody deleted it. It is still in this browser: move it in to keep it there again.`,
    closed: (name: string) =>
      `You no longer have access to “${name}”, which was open here. An administrator can tell you why.`,
    cancelled: (name: string, change: string, who: string) =>
      `${who} has cancelled the change “${change}” of “${name}”: the project is as it was before it. What was in it is under Projects → “Versions of this project”.`,
    waits: (user: string, n: string) =>
      `Before you signed in, ${user} worked in this browser, and ${n === '1' ? 'a project was' : `${n} projects were`} not stored in StrataProx yet. That waits here until ${user} signs in again in this browser. You do not see what it is.`,
    notSaved: (name: string) => `You may only look at “${name}” now. This was not saved any more:`,
    notSavedText: 'What you had written',
    renumbered: (name: string, from: number, to: number) =>
      `Your “${name}” has the number ${to} now: ${from} was taken at the same moment.`,
    lost: (names: string, who: string) =>
      `${who} removed ${names} at the same moment, so what you changed there is gone.`,
    removed: (what: string, mine: string, who: string) =>
      `${what}: ${who} removed ${mine || 'what you had open'}`,
    somebody: 'Somebody',
    theirs: (who: string) => `${who} has just changed this project:`,
    wentBack: (who: string, at: string) =>
      `${who} has gone back to the version of ${at}. That changed:`,
    atOnce: (who: string, name: string) => `${who} and you changed “${name}” at the same time`,
    merged: (who: string, name: string) =>
      `${who} and you changed “${name}” at the same time. Both count. ${who} changed:`,
    clash: (who: string) => `You both changed this. What ${who} entered counts now:`,
    clashLine: (what: string, theirs: string, mine: string) =>
      theirs && mine ? `${what}: ${theirs} (you: ${mine})` : what,
    takeMine: 'Use mine',
    tookMine: 'Yours counts now.',
    here: (names: string) =>
      `${names} also ${names.includes(',') ? 'have' : 'has'} this project open`,
    hereToo: (names: string) => `also here: ${names}`,
    older: (name: string, variant: string) =>
      `StrataProx went back to an older version of “${name}”, for example from a backup. The newer one of this browser is kept here as “${variant}”.`,
    repaired: (name: string, variant: string) =>
      variant
        ? `The copy of “${name}” in this browser was damaged. It shows the version of StrataProx again; what was open meanwhile is kept here as “${variant}”.`
        : `The copy of “${name}” in this browser was damaged. It shows the version of StrataProx again.`,
    outdated: 'StrataProx was updated',
    outdatedText:
      'This page is still the old one, so it no longer saves your changes to StrataProx. Load it again; what you changed stays in this browser and is then sent.',
    reload: 'Load the page again',
    failed: 'The projects could not be matched with StrataProx',
    failedText: (reason: string) =>
      `It tries again by itself. Until then your changes are only in this browser. Reason: ${reason}`,
    refused: (names: string) => `StrataProx does not take: ${names}`,
    refusedText:
      'Something in it is out of range, or it is too large. Undo the last change. Until then your changes are only in this browser.',
    unreadable: (names: string) => `This page cannot read: ${names}`,
    unreadableText:
      'They were saved by a newer StrataProx, or are damaged. The other projects work as usual.',
    noticeTitle: 'Changed elsewhere',
    waitsTitle: 'Somebody else worked in this browser',
    dismiss: 'Got it',
    localTitle: (n: number) =>
      n === 1 ? 'A project only in this browser' : `${n} projects only in this browser`,
    localText:
      'Other browsers do not see them. Move them in to keep them in StrataProx, or delete what you no longer need.',
    localStays:
      'Other browsers do not see them. You may not make projects for this customer, so they cannot be moved in.',
    onlyHere: 'only in this browser',
    show: 'Show on the Projects page',
    moveInAll: (n: number) => `Move all ${n} in`,
    moveIn: 'Move in',
    discard: 'Delete',
    discardConfirm: (name: string) =>
      `Delete "${name}" from this browser? StrataProx never had it, so it is gone for good.`,
  },
  /** One deployment per project (PLAN.md v2.0 item 5). */
  deployments: {
    open: 'deployment open',
    removeWarning:
      'Its deployment is still open. Its servers keep the deployment key until you end it: open the project and end it first, or end it later under Projects → “Deployments without a project”.',
    title: 'Deployments without a project',
    intro:
      'Their project was deleted, or they were started before StrataProx kept the projects. Nothing of them shows in a project; end them here. Ending removes the deployment key from their servers, which needs the passphrase; without it, the key stays there.',
    started: (name: string, at: string) => `“${name}”, started ${at}`,
    servers: (hosts: string) => `Servers: ${hosts}.`,
    running: (n: number) =>
      n === 1
        ? 'A script is still marked as running; ending stops waiting for it.'
        : `${n} scripts are still marked as running; ending stops waiting for them.`,
    passphrase: 'Passphrase',
    unlock: 'Unlock',
    end: 'End and remove the key',
    force: 'End without the servers that do not answer',
    forget: 'End without removing the key',
    confirm: (name: string) =>
      `End the deployment of “${name}”? Its key and the output of all its runs are deleted.`,
    ended: (name: string) => `The deployment of “${name}” is ended.`,
    endedWithout: (name: string, hosts: string) =>
      `The deployment of “${name}” is ended. Its key may still be on: ${hosts}. That does not matter for a server you reinstall; on any other, run “bash /root/strataprox-deploy.sh --remove” there as root.`,
    left: (hosts: string) =>
      `The key could not be removed from: ${hosts}. The deployment is kept; end it without them if they are gone.`,
  },
  nameLong: (n: number) => `At most 80 characters; this has ${n}.`,
  nameNone: 'A project needs a name.',
  failed: 'That did not work',
  failedBody: (reason: string) => `Nothing was changed. Reason: ${reason}`,
  imported: (name: string) => `“${name}” was added to your projects and opened.`,
  /** A running cluster as a new project (PLAN.md v1.29). */
  /** Sets a lost cluster up again (PLAN.md, “Rebuild after a loss”). */
  rebuild: {
    title: 'Set it up again after a loss',
    section: 'After a loss',
    all: 'The whole cluster is gone?',
    sectionText:
      'The whole cluster is gone? Start from a night when everything was well. If only one server or disk failed, use the page “Change”.',
    intro:
      'When the cluster is gone, for example after an attack or a fire: StrataProx makes a new project from this design and the state of a night you choose. This project and your backups stay as they are.',
    back: 'Back',
    name: (lost: string) => `${lost} again`,
    guide: 'In three steps',
    steps: {
      night: 'Choose the state to go back to',
      look: 'See what comes back',
      create: 'Make the new project',
    },
    now: {
      night: {
        title: 'Now: choose the last good night',
        text: 'After an attack, take one from before it began. If you do not know when that was, rather take an earlier one.',
      },
      look: {
        title: 'Now: see what comes back',
        text: 'And what does not: some things StrataProx never had.',
      },
      create: {
        title: 'Now: name the new project and make it',
        text: 'Then set it up like a new cluster, step by step.',
      },
    },
    locked: { look: 'Opens once a state is chosen.', create: 'Opens after step 2.' },
    nightText:
      'StrataProx cannot tell when an attack began. It suggests the night before servers or many guests were gone; you decide.',
    loading: 'Looking up the nights …',
    failed: 'The nights could not be loaded. Try again.',
    onlyLast:
      'There are no nights to choose from here. The project still has the last read of its servers.',
    onlyDesign:
      'The servers of this project were never read. The new project then has only what is in the design.',
    last: (at: string) => `Last read: ${at}`,
    design: 'Only the design',
    suggested: 'suggested',
    had: (servers: number, guests: number) =>
      `${servers === 1 ? '1 server' : `${servers} servers`}, ${guests === 1 ? '1 guest' : `${guests} guests`}`,
    serversGone: (hosts: string) => `Did not answer any more: ${hosts}`,
    guestsGone: (n: number, names: string) =>
      `${n === 1 ? '1 guest was' : `${n} guests were`} gone: ${names}`,
    guestsNew: (n: number, names: string) =>
      `${n === 1 ? '1 new guest' : `${n} new guests`}: ${names}`,
    older: (n: number) => (n === 1 ? 'Show 1 older night' : `Show ${n} older nights`),
    take: (day: string) => `Take ${day}`,
    goOn: 'Go on',
    returns: {
      title: 'This comes back',
      design: (servers: number) =>
        `The design of ${servers === 1 ? 'the server' : `the ${servers} servers`}: network, storage, backup and settings`,
      guests: (n: number) =>
        n === 1
          ? '1 VM or container in the list. Its data comes from the backups.'
          : `${n} VMs and containers in the list. Their data comes from the backups.`,
      bare: (names: string) =>
        `No backup, as last read: ${names}. They come back empty, without what was in them.`,
      added: (n: number, names: string) =>
        `${n === 1 ? '1 of them was' : `${n} of them were`} not in this project: ${names}`,
      gone: (n: number, names: string) =>
        `Left out, as ${n === 1 ? 'it was' : 'they were'} deleted before: ${names}`,
      taken: (what: string) => `Set as it was that night. ${what}`,
      access:
        'The users, permissions and firewall rules of that night. They come with the guests, and the firewall stays off until you switch it on.',
    },
    look: {
      title: 'Look at this in the new project',
      text: 'Here that night was different from the design, or the design cannot show it.',
    },
    unread: (hosts: string) =>
      `Not read that night: ${hosts}. For them the new project has only what is in the design.`,
    never: {
      title: 'StrataProx never had this',
      text: 'It has to come from somewhere else, or be set up by hand:',
      lines: [
        'the data of the VMs and containers: only from the backups',
        'passwords, second factors, keys, certificates and the values of API tokens',
      ],
      access:
        'users, permissions and firewall rules made in Proxmox VE: that read does not have them',
    },
    createText: (lost: string) =>
      `“${lost}” stays as it is, with all its nights. If a deployment of it is still open, end that first: two cannot set up the same servers.`,
    create: 'Make the project',
    guests: {
      title: 'Bring the guests back',
      text: (at: string) =>
        `Last, once the cluster, its storage and the backup server are set up. Each guest gets its newest backup from before ${at}.`,
      textNewest:
        'Last, once the cluster, its storage and the backup server are set up. Each guest gets its newest backup.',
      back: (n: number, all: number) =>
        n === all ? `All ${all} guests are back` : `${n} of ${all} guests are back`,
      unread: 'No guests were read yet',
      missing: (names: string) => `Still missing: ${names}`,
      differs: (names: string) => `Different from that night: ${names}`,
      then: 'Once they all run, run the backup server’s script again and say so: until then it deletes no old backup.',
      toServers: 'To the servers',
      toList: 'To the list of guests',
      noScript:
        'StrataProx has no script for them, as this design has no Proxmox Backup Server. Restore them by hand from your backups.',
      byHand: (host: string) =>
        `Run this script on ${host}: first as it is, to see which backup each guest gets, then with --apply. It starts no guest, and touches none that is there.`,
    },
    note: {
      title: (lost: string, at: string) => `Sets “${lost}” up again, as it was on ${at}`,
      titleDesign: (lost: string) => `Sets “${lost}” up again`,
      text: 'Before the first script runs:',
      lines: [
        'After an attack: find out how it began, and keep the new servers off the old network until then.',
        'Also then: new installation files from Proxmox, and new passwords and keys everywhere, for StrataProx too. Leave the old disks alone if someone still has to look into it.',
        'Have the key of the encrypted backups at hand. Without it they cannot be read.',
        'Other hardware? Change the servers, network cards and disks in the design first.',
      ],
    },
  },
  /** What would be missing if the cluster were lost today. */
  ready: {
    title: 'Ready for a loss?',
    text: 'What you would need tomorrow if the whole cluster were gone tonight. StrataProx checks what it can; the rest you confirm.',
    nothingOpen: 'Nothing is open, but there are no backups',
    noBackupText:
      'With what is here the servers can be set up again, but not the guests: their data would be gone. You accepted that risk.',
    allReady: 'You are ready',
    allReadyText: 'Everything a rebuild needs is there. Look again after larger changes.',
    open: (n: number, all: number) => `${n} of ${all} things ${n === 1 ? 'is' : 'are'} open`,
    openText: 'Best from top to bottom: the first ones weigh the most.',
    inOrder: (n: number) => (n === 1 ? '1 thing is in order' : `${n} things are in order`),
    acceptedRisks: (n: number) =>
      n === 1
        ? '1 thing is missing, as an accepted risk'
        : `${n} things are missing, as accepted risks`,
    states: {
      ok: 'in order',
      missing: 'missing',
      old: 'out of date',
      unknown: 'not known',
      later: 'later',
    },
    takeBack: 'Take back',
    act: {
      reads: 'Choose the server',
      read: 'Read the servers',
      look: 'Look at it',
      setting: 'To the setting',
      key: 'Printed and put away',
      fileThere: 'It is on another computer',
      file: 'Download the rescue file',
      guests: 'Every guest is in a job',
      notes: 'It is written down',
      guide: 'How to rehearse',
      sheet: 'It hangs there',
      self: 'Set up the backup',
      offsite: 'There is one',
      noOffsite: 'There is none',
      sheetGo: 'To the sheet',
      rehearsal: 'Rehearsed today',
    },
    items: {
      reads: {
        title: 'A state to go back to',
        ok: (at: string) => `Last read on ${at}.`,
        missing:
          'This project follows no server, so StrataProx keeps no nights. Choose one, and it reads the cluster every night.',
        byHand:
          'Read the servers now and then: a rebuild starts from the last read. A self-hosted StrataProx does it every night.',
        old: (at: string) => `Last read on ${at}, and not since.`,
      },
      guests: {
        title: 'A backup of every VM and container',
        noGuests: 'There is no VM or container yet. This is looked at with the first one.',
        ok: 'Every guest is in a backup job, and the last ones ended well.',
        notTold:
          'Every guest is in a backup job. Whether the last backups ended well is not known: the last read does not say.',
        missing: 'No read tells whether every guest is backed up.',
        unusable: (names: string) =>
          `No backup you could restore from, because it is missing, too old or damaged: ${names}`,
        without: (names: string) => `Without a backup, and gone after a loss: ${names}`,
        byHand: (names: string) =>
          `In no backup job. There is a backup, but no new one comes by itself: ${names}`,
        failed: (names: string) => `The last backup failed on ${names}.`,
        none: 'This design has no backups. After a loss, all data would be gone.',
        accepted: (at: string) =>
          `No backup, on purpose: the risk was accepted on ${at}. After a loss, all data would be gone.`,
        looked: (at: string) =>
          `Seen in your backup solution on ${at}. StrataProx asks again after a quarter.`,
        veeam: 'StrataProx cannot see the jobs of Veeam. Look there whether every guest is in one.',
        other:
          'StrataProx cannot see the jobs of your backup solution. Look there whether every guest is in one.',
      },
      offsite: {
        title: 'Backups that survive the loss',
        ok: 'A copy of the backups is at another place.',
        missing:
          'All backups are where the cluster is. A fire or an attack can take both. A copy at another place, which nobody can delete from the cluster, survives.',
        unknown: 'No read tells whether a copy of the backups is at another place. Is there one?',
        sameBuilding:
          'The copy is in the same building: a fire or water can take both. A copy in another building survives.',
        copyFailed:
          'The backup server copies to another place, but the last copy failed or is too old. Look at its sync job.',
        inCluster:
          'The backup server is a VM of this cluster: it would be lost together with it, and all backups too.',
        none: 'There are no backups to copy.',
        accepted: (at: string) => `Without, on purpose: the risk was accepted on ${at}.`,
      },
      key: {
        title: 'The key of the backups, on paper',
        ok: (at: string) => `Confirmed on ${at}. Print it again if the key is ever changed.`,
        missing: (storage: string) =>
          `Without it, no encrypted backup can be read, and StrataProx never has it. On a server: \`proxmox-backup-client key paperkey /etc/pve/priv/storage/${storage || '<STORAGE>'}.enc --output-format text\`.${storage ? '' : ' <STORAGE> is the name of your backup storage.'}`,
      },
      self: {
        title: 'The backup of StrataProx itself',
        ok: 'StrataProx backs itself up every night, and a loss of its disk does not take the backups along.',
        here: 'StrataProx backs itself up, but only onto its own disk. If that is lost, so are the backups. A copy on another computer survives.',
        missing:
          'If StrataProx is lost too, every project and every kept night is gone. It can back itself up every night, with a copy on another computer.',
        old: 'The last backup of StrataProx, or its copy, did not work.',
        later:
          'StrataProx is set up to back itself up every night. The first night is still to come.',
      },
      file: {
        title: 'A rescue file outside the cluster',
        ok: (at: string) => `Kept outside the cluster since ${at}.`,
        missing:
          'The design, the last read and the list of guests in one file. With it, any StrataProx can start the rebuild, also a new one. It has names and addresses in it, but no passwords.',
        old: (at: string) => `The last one is of ${at}. Download a new one.`,
        changed: 'The design was changed since the last one. Download a new one.',
      },
      notes: {
        title: 'Passwords, certificates and second factors',
        ok: (at: string) => `Confirmed on ${at}.`,
        missing:
          'StrataProx never has them. Write them down or save them outside the cluster, also the values of API tokens.',
        old: (at: string) => `Confirmed on ${at}, over a year ago. Does it still fit?`,
      },
      sheet: {
        title: 'The emergency sheet on paper',
        ok: (at: string) => `Printed on ${at}. Print it again when servers or addresses change.`,
        missing:
          'If everything is off, StrataProx is not there either. A sheet on paper next to the servers says where to sign in and what to do first.',
        old: (at: string) => `Printed on ${at}, more than a year ago. Is it still right?`,
      },
      rehearsal: {
        title: 'A rehearsal',
        noGuests:
          'Its turn comes with the first VM or container: only then is there something to restore.',
        ok: (at: string) => `Rehearsed on ${at}.`,
        missing:
          'Only a rehearsal shows whether it all works: set the cluster up again on spare machines, in a network of its own, and restore a few guests.',
        old: (at: string) => `Rehearsed on ${at}, over a year ago. Time for the next one.`,
      },
    },
  },
  importCluster: {
    title: 'Import a cluster',
    intro:
      'Turns a running Proxmox VE cluster or a single server into a new project: servers, networks, storage, backup and all guests. How the servers are set up does not change, and your other projects stay as they are.',
    guide: {
      title: 'In three steps',
      steps: {
        read: 'Read the cluster',
        check: 'Check what was recognised',
        create: 'Create the project',
      },
      now: {
        read: {
          title: 'Now: read the cluster',
          text: 'Choose one of the ways below. One server is enough, it knows the others.',
        },
        check: {
          title: 'Now: check what was recognised',
          text: 'Look at what is unclear and at the possible gaps. You can change everything later.',
        },
        create: {
          title: 'Now: name the project and create it',
          text: 'Then it opens, with a list of what is still to be looked at.',
        },
      },
      locked: {
        check: 'Opens once the cluster was read.',
        create: 'Opens after the check.',
      },
    },
    way: 'How should it be read?',
    ways: {
      live: {
        title: 'StrataProx reads it',
        text: 'The easiest way: the address of one server and its root password, used once.',
      },
      script: {
        title: 'With a script',
        text: 'You run the collector on one server and load its file here.',
      },
      file: { title: 'I have the file', text: 'Written by the collector script.' },
    },
    checkText: 'This is what the project will hold. It exists only here until you create it.',
    goOn: 'Looks right, go on',
    toOperation: 'To the Operation page',
    drop: 'Drop the file here: a project file, or one or more files of the collector script',
    liveText:
      'StrataProx signs in once with the root password of one server. The collector only reads, the other servers over the cluster’s own SSH. The password is used for this one connection and kept nowhere.',
    stay: 'Stay connected',
    stayText:
      'Then StrataProx can read the cluster again without a password, and does so every night. For that it leaves two things on this server: the collector, and a key that can start only the collector. You can take both away again at any time.',
    onceText: 'Nothing stays on the servers. To read them again, you enter the password again.',
    address: 'Address of one server of the cluster',
    showFingerprint: 'Show its fingerprint',
    readCluster: 'Read the cluster',
    readFailed: 'The collector did not finish:',
    notOurs: (name: string) =>
      `${name} is no file of StrataProx: neither a project nor a file of the collector script.`,
    broken: (name: string) =>
      `${name} is a project of StrataProx, but cut off or damaged. Save it as a file once more.`,
    dropHint: 'Drop to import: a project file or a file of the collector script',
    dropped: 'This is a file of the collector script',
    droppedText:
      'Make a new project of its cluster, or load it where it is meant for: the hardware of new servers in the design, the check after the setup, or the guests.',
    droppedNew: 'Make a new project of it',
    back: 'Back',
    loaded: (files: string) => `Loaded: ${files}`,
    clear: 'Remove',
    notRead: 'Not every server could be read',
    failed: 'No project can be made from this',
    errors: {
      none: 'No server in these files could be read.',
      mixed:
        'These files come from different clusters, or from servers that are in no cluster together. A project holds one cluster or one single server: load them one after the other.',
      tooMany: 'The cluster has more servers than a project can hold.',
      invalid: 'A value in the file does not fit the project. Please report this line:',
    },
    todo: 'What was taken over',
    counts: (found: number, unclear: number, missing: number) =>
      `${found} recognised · ${unclear} unclear · ${missing} not known`,
    create: 'Create the project',
    createHint: 'You can change everything afterwards. Nothing is changed on your servers.',
    check: 'Please check',
    checkHint:
      'A yellow triangle: your cluster differs from what the plan can show. A question mark: the servers do not tell.',
    gaps: 'Possible gaps',
    /** `null`: without the score, as the expert view has it. */
    gapsHint: (score: number | null) =>
      `What the design check finds on this cluster.${score === null ? '' : ` The design: ${score} of 100; what is not known counts as its worst answer until you say how it is.`}`,
    gapsCreated: 'The design check in the project shows the same, with links.',
    noGaps: 'Nothing found.',
    found: 'Recognised',
    foundHint: 'Taken over as it is on the servers.',
    areas: {
      cluster: 'Cluster',
      network: 'Network',
      storage: 'Storage',
      guests: 'Guests',
      backup: 'Backup',
    },
    states: { found: 'Recognised', unclear: 'Unclear', missing: 'Not known' },
    show: 'Show',
    showLabel: (text: string) => `Show in the design: ${text}`,
    created: (name: string) => `The project “${name}” was created and is open`,
    createdText:
      'Go through the open points below. “Show” leads to the field; your browser’s Back button brings you back here. The list is gone when you close or reload the page.',
    toWizard: 'Open the design',
    toGuests: 'Show the guests',
    again: 'Import another cluster',
  },
  share: {
    withoutNames: 'Leave out names',
    withoutNamesText:
      'For a forum or someone outside. Without customer, company and introduction, people, mail addresses, your names for the project, servers, devices, rooms and storages, texts of your own and accepted risks. IP addresses stay: the design means nothing without them.',
    holds: 'What the link holds',
    never:
      'Never in it: prices, who helps, the approval, the delivery address, who does which task, notes on tasks and tests, the log, and who accepted a risk.',
    contents: {
      design: (n: number) =>
        `The design of ${n === 1 ? '1 server' : `${n} servers`}, with IP addresses and networks`,
      called: (names: string) => `Your names, such as ${names}`,
      parties: (names: string) => `Customer and company: ${names}`,
      people: (names: string) => `Admins and mail addresses: ${names}`,
      intro: 'The introduction of the documents',
      change: (name: string) => `The open change${name && ` “${name}”`}, and the cluster before it`,
      risks: (n: number) =>
        n === 1 ? '1 accepted risk with its reason' : `${n} accepted risks with their reasons`,
      ticks: (n: number) => (n === 1 ? '1 ticked step' : `${n} ticked steps`),
      reads: (n: number) =>
        `What was read from ${n === 1 ? '1 server' : `${n} servers`}: serial numbers, MAC and IP addresses`,
      guests: (n: number) =>
        `${n === 1 ? '1 VM or container' : `${n} VMs and containers`} with names and addresses`,
    },
    place: 'Where does it open?',
    public: 'On the public website',
    publicText:
      'For anyone with a browser. The website does not receive the project: it stays in the part of the link that browsers never send.',
    here: (host: string) => `On this StrataProx (${host})`,
    hereText: 'Only for people who can reach this address and sign in.',
    onlyHereText: 'Only on this computer: nobody else can reach this address.',
    copy: 'Copy link',
    copied: 'Link copied',
    includeServers: 'Include the data read from the servers',
    includeServersDescription:
      'Serial numbers, MAC and IP addresses of your servers. Leave it off when the link leaves your team.',
    includeGuests: 'Include the VMs and containers',
    includeGuestsDescription:
      'Names, IP addresses and shared folders of your guests. Leave it off when the link leaves your team.',
    length: (n: number) => `${n.toLocaleString('en')} characters`,
    long: 'Longer than about 2,000 characters: some chat tools and mail programs cut such links. Send the project file instead if it does not arrive whole.',
    link: 'Link',
  },
  openLink: {
    called: (name: string, as: string) =>
      `There is a project “${name}” already; this one is called “${as}”.`,
    title: 'Open a shared project',
    reading: 'Reading the project from the link…',
    found: (name: string) => `This link holds the project “${name}”.`,
    explain:
      'It opens as a new project; your projects stay as they are. Nothing was sent anywhere: the project is in the link itself.',
    open: 'Open as a new project',
    cancel: 'Do not open',
    failed: 'This link cannot be opened',
    damaged:
      'The link is incomplete or damaged. It was probably cut off when it was copied or sent; ask for it again, or for the project file.',
    version:
      'The link was made by a newer version of StrataProx. Reload the page, or ask for the project file.',
    invalid: 'The link holds a project this version cannot read:',
  },
  compareView: {
    title: 'Compare',
    intro: 'Two projects, or an older version of one: what differs and what it means.',
    side: (letter: string) => `Project ${letter}`,
    version: 'Version',
    now: 'As it is now',
    swap: 'Swap A and B',
    open: (letter: string) => `Open ${letter}`,
    same: 'The two are the same.',
    meaning: 'What it means',
    nothingBig: 'The differences are in the details below.',
    speaksFor: (letter: string) => `Speaks for ${letter}`,
    noneFor: 'Nothing that stands out.',
    different: 'Just different',
    guests: 'VMs and containers in the project',
    added: (names: string) => `Only in B: ${names}`,
    removed: (names: string) => `Only in A: ${names}`,
    problems: 'Problems only one of them has',
    onlyIn: (letter: string) => `Only in ${letter}`,
    noProblems: 'None.',
    numbers: 'Side by side',
    showAll: 'Also show what is the same',
    sameNumbers: 'All of these are the same.',
    property: 'Property',
    differs: 'differs',
    back: 'All projects',
    words: {
      quorum: (more: number, less: number) =>
        `Keeps its majority when ${more === 1 ? 'one server fails' : `${more} servers fail at once`}; the other ${less === 0 ? 'loses it with the first one' : `only with ${less}`}.`,
      survives: {
        server: 'Everything keeps running when a server fails; in the other, some services stop.',
        switch: 'Everything keeps running when a switch fails; in the other, some services stop.',
        disk: 'Everything keeps running when a disk fails; in the other, some services stop.',
        site: 'Everything keeps running when a whole room fails; in the other, some services stop.',
      },
      keepsAll:
        'Nothing is lost when a server fails; in the other, guests lose what changed since the last replication.',
      ha: 'Its guests start again by themselves on another server after a failure (HA).',
      backup: 'Has backups; the other has none.',
      offsite: 'Keeps a copy of the backups at another place.',
      space: (more: string, less: string) => `More room for data: ${more} instead of ${less}.`,
      ram: (more: string, less: string) => `More RAM for guests: ${more} instead of ${less}.`,
      vcpus: (more: number, less: number) => `More vCPUs for guests: ${more} instead of ${less}.`,
      pve: (more: number, less: number) => `Newer Proxmox VE: version ${more} instead of ${less}.`,
      cheaper: (less: string, more: string) =>
        `Cheaper Proxmox subscriptions: ${less} a year instead of ${more}.`,
      cost: (a: string, b: string) => `Proxmox subscriptions a year: ${a} in A, ${b} in B.`,
      servers: (a: number, b: number) => `Servers: ${a} in A, ${b} in B.`,
      storage: (a: string, b: string) => `Storage: ${a} in A, ${b} in B.`,
      backupWith: (a: string, b: string) => `Backup with: ${a} in A, ${b} in B.`,
      guests: (a: number, b: number) => `VMs and containers in the project: ${a} in A, ${b} in B.`,
    },
    unreadable: 'This project could not be read.',
    health: 'Design check',
    score: 'Points of 100',
    findings: 'Critical · warnings · recommendations',
    ha: 'HA readiness',
    steps: 'Steps in the deployment plan',
    stepsDone: (done: number, total: number) => `${done} of ${total} done`,
    none: '—',
  },
  /** In the nightly report (lib/stalled.ts). */
  stalled: {
    round: (what: string, server: string, days: number) =>
      `${what}${server ? ` (${server})` : ''}: not going on for ${days === 1 ? 'a day' : `${days} days`}. A server may be empty, and Ceph told not to repair itself.`,
    change: (name: string, since: string, done: number, days: number) =>
      `Change “${name}”, begun on ${since}: ${done === 0 ? 'no step done yet' : done === 1 ? '1 step done' : `${done} steps done`}, nothing for ${days} days.`,
    waited: (name: string, what: string) =>
      `Change “${name}” waited until today${what ? `: ${what}` : ''}. Can it go on?`,
    moves: (names: string, days: number) =>
      `Moved ${days} days ago, and nobody has confirmed yet that they work: ${names}`,
  },
  change: {
    prepared: {
      after: (running: string) => `After “${running}”`,
      title: 'Prepare the next change',
      titleCount: (n: number) => (n === 1 ? 'Prepared: 1 change' : `Prepared: ${n} changes`),
      text: 'Think a change through before its time. Nothing happens to the cluster until you start it.',
      textWhile: (running: string) =>
        `Only one change runs on the servers at a time, now “${running}”. The next ones can be thought through meanwhile, also by somebody else. Each builds on the cluster as it will be afterwards.`,
      made: (day: string, by: string) =>
        by ? `Prepared on ${day} by ${by}` : `Prepared on ${day}`,
      empty: 'Nothing in it yet.',
      small: 'Only details differ.',
      more: 'more than a word',
      start: 'Start it now',
      open: 'Look at it and edit',
      remove: 'Delete it',
      removeConfirm: (name: string) =>
        `Delete the prepared change “${name}”? Nothing happens to the cluster.`,
      answerFirst: 'Answer the question below first.',
      clash: 'Meanwhile the same settings were changed in the cluster. Which value is to count?',
      asPrepared: (value: string) => `As prepared: ${value}`,
      asNow: (value: string) => `As it is now: ${value}`,
      settle: 'Take these values',
      broken:
        'It no longer goes together with the cluster as it is now. Delete it and prepare it once more.',
      fewer: 'A server has left since then. Check which servers are meant in it.',
      name: 'What do you want to do?',
      add: 'Prepare a change',
      back: 'Back to the cluster',
      one: 'Prepared change',
      basedOn: (running: string) =>
        `Builds on the cluster as it will be after “${running}”. Everything is saved by itself.`,
      basedOnNow: 'Builds on the cluster as it is now. Everything is saved by itself.',
      begin:
        'Edit the design to what the cluster should look like. Here you then see what it means.',
      steps: (n: number) =>
        n === 1 ? 'What there will be to do: 1 step' : `What there will be to do: ${n} steps`,
      stepsText: 'The commands come when it is started: only then is it certain what they are for.',
      bar: (name: string) => `You are preparing “${name}”`,
      barText: 'The cluster and its design stay as they are.',
      barWhile: (running: string) => `“${running}” is running; nothing here changes it.`,
      barShow: 'What it means',
      quickTitle: 'Prepare a common change',
      quickText: (running: string) => `They are only prepared, as “${running}” is running.`,
    },
    /** What an open change waits for. */
    wait: {
      add: 'It waits for something',
      change: 'Change this',
      stop: 'It no longer waits',
      until: (day: string, what: string) => `Waits until ${day}${what ? `: ${what}` : ''}`,
      day: 'Until when?',
      hint: 'No reminder in the nightly report until then.',
      what: 'What for?',
      example: 'for example the delivery of the server',
      save: 'Save',
      cancel: 'Cancel',
    },
    page: 'Change the cluster',
    onPage: 'On this page',
    banner: (name: string) => `Change “${name}” is open`,
    repairGoing: (name: string) => `That is under way already: “${name}”.`,
    bannerRepairEdited:
      'Something is being replaced, and the design has an edit that belongs to it.',
    bannerRepair: 'Something is being replaced. The design stays as it is.',
    bannerText:
      'The design edits the target: how the cluster should look afterwards, not the cluster as it runs today.',
    openOf: (name: string) => `the change “${name}” is open`,
    tabOpen: 'a change is open',
    open: 'Open the change plan',
    title: 'Change a running cluster',
    intro:
      'Say what is to be different. StrataProx plans the way there for the cluster that runs, with checks before and after.',
    failedTitle: 'Something has failed',
    failedText:
      'The design stays as it is. StrataProx plans how the broken part comes out and the new one goes in.',
    quickTitle: 'Common changes',
    quickHint:
      'StrataProx makes the edit in the design, and you can adjust it before the first step.',
    guests: {
      title: 'Guests',
      count: (create: number, change: number) =>
        [create > 0 ? `${create} to create` : '', change > 0 ? `${change} to change` : '']
          .filter(Boolean)
          .join(', '),
      text: 'Each has its commands on its own page.',
      create: 'create it',
      change: 'change it on the server',
    },
    onlyGuests:
      'Nothing in the design is work on the servers. There are guests to create or to change, though: they are named below.',
    swapTwo: (host: string) => `The first of two changes: ${host} stays until the second one`,
    swapTwoText: (host: string) =>
      `This one brings the new server in. Once it is finished, StrataProx offers the change that moves the guests off ${host} and takes it out.`,
    swapOff: (host: string, card: string) =>
      `${host} is off. It is replaced as a failed one: “${card}” below.`,
    swapOnly: (host: string, storages: string) =>
      `Only ${host} has ${storages}. Plan the same disks for the new server, or move what lies there to another storage first: when ${host} leaves, it goes with it.`,
    swapSpace: (data: string, id: string, free: string, fits: boolean) =>
      `On them lie ${data}. ${id === '' ? 'No other storage was read that could take them.' : fits ? `Of the others, ${id} has the most room: ${free} free. Leave a reserve there.` : `They fit nowhere else: ${id} has the most room, and only ${free} are free. So the new server needs these disks, or more has to be bought first.`}`,
    swapNext: (host: string) => `The new server is in. Now ${host} can leave`,
    swapNextText: 'Its guests move to the others first, then it leaves the cluster.',
    quick: {
      'guest-network': 'Add a network for VMs',
      'add-server': 'Add a server',
      'swap-server': 'Replace a server that still runs',
      'remove-server': 'Remove a server',
      upgrade: 'Upgrade to Proxmox VE 9',
      qdevice: 'Set up a QDevice',
      'ceph-disks': 'Change the Ceph disks',
      storage: 'Add a storage',
      hardware: 'More RAM or CPU',
      ports: 'More or faster network ports',
    },
    quickText: {
      'guest-network':
        'A VLAN of its own, like a port group: a name, the VLAN and the switch ports. The servers and the guests are not touched.',
      'add-server':
        'Its switch ports, the installation and the join, then its disks. The guests keep running.',
      'swap-server':
        'The new one joins first, then the old one leaves: two changes, one after the other. VMs keep running, containers restart when they move.',
      'remove-server':
        'Its guests and its data move to the other servers first, then it leaves the cluster.',
      upgrade:
        'One server after the other, as in the official guide. The guests move out of the way.',
      qdevice:
        'A small extra vote outside the cluster, so that half of the servers can go on when the other half is gone.',
      'ceph-disks': 'More, fewer or other disks, without stopping the guests.',
      storage: 'A NAS, a SAN or local disks next to the storage the guests use now.',
      hardware: 'One server after the other is switched off for it; its guests move away first.',
      ports:
        'Which ports each server gets, and what they carry. StrataProx names the switch ports and cables for them.',
    },
    quickName: {
      'guest-network': () => 'Add a network for VMs',
      'add-server': (host: string) => `Add ${host}`,
      'swap-server': (host: string) => `Replace ${host} while it runs`,
      'remove-server': (host: string) => `Remove ${host}`,
      upgrade: () => 'Upgrade to Proxmox VE 9',
      qdevice: () => 'Set up a QDevice',
      'ceph-disks': () => 'Change the Ceph disks',
      storage: () => 'Add a storage',
      hardware: () => 'New hardware',
      ports: () => 'New network ports',
    },
    ownTitle: 'Another change',
    ownText: 'Give it a name, then edit the design into what the cluster should look like.',
    startLabel: 'Ways to start a change',
    held: {
      title: 'This changes a cluster that is set up',
      text: 'Nothing has changed yet. As a change, StrataProx plans the steps from today to there, and the design can be edited until it is finished.',
      change: 'Make it a change',
      leave: 'Leave it as it is',
      repairTitle: 'Something is being replaced right now',
      repairText: (repair: string) =>
        `“${repair}” is open. Nothing has changed yet. The edit would become part of it, with its steps among those of the repair; cancelling the repair drops it. Better make it once the repair is finished.`,
      join: 'Put it into the repair',
      runs: '“It runs like that already” only corrects the design, for example when something was entered wrong. No steps follow from it.',
    },
    inUse: {
      title: 'The cluster is set up: this is its design',
      text: 'Look at everything as before. Whatever you edit becomes a change, with its own steps for the servers.',
      start: 'Plan a change',
    },
    edits: 'You have edited the design of a running cluster',
    editsText:
      'Is that how the cluster runs already, or is it a change that is still to be made? For a change, StrataProx plans the steps from today to there.',
    editsPlan: 'Plan the change',
    editsAccept: 'It runs like that already',
    editsUndo: 'Undo the edits',
    editsName: 'Edited design',
    firstEdits: 'Say first what the edits in the design are.',
    notBuilt: 'This cluster does not seem to be built yet',
    notBuiltText:
      'As long as no guests run on it, simply edit the design: the deployment plan follows by itself. A change is for a cluster in use.',
    /** It is formed, but its deployment has not ended. */
    notEnded: 'The deployment has not ended yet',
    notEndedText:
      'Something is to be different from what was planned? Edit the design: StrataProx then says which scripts have to run again. A change is for a cluster that is finished. If a server or a disk has failed, that can be planned here now.',
    toEnd: 'To “End the deployment”',
    inUseAlready: 'It is in use already',
    inUseConfirm:
      'Is everything set up, and the cluster in use?\n\nThe steps of the deployment are ticked then, and the design changes only by a change. “What changed” and undo begin anew. Nothing happens on the servers.',
    firstDeploy: 'Once the cluster is set up. Until then, edit the design.',
    editDesign: 'Edit the design',
    kinds: {
      osd: 'A Ceph disk',
      'boot-disk': 'A boot disk',
      'pool-disk': 'A disk in a ZFS pool',
      server: 'A whole server',
    },
    /** A disk of a ZFS pool beside the system (engine/poolRepair.ts). */
    poolRepair: {
      which: 'Which pool?',
      option: (pool: string, host: string, bad: boolean) =>
        `${pool} on ${host}${bad ? ' · a disk is missing or has errors' : ''}`,
      bad: 'At the last read, a disk was missing or the pool had errors.',
      doneSince: (host: string) =>
        `A disk of a pool on ${host} was replaced since the last read. Read the servers again before you replace another one.`,
      noSpare: 'If another one fails now, everything on it can be lost.',
      spare: (n: number) =>
        n === 1
          ? 'One more may fail. If two more fail, everything on it is lost.'
          : `${n} more may fail; with one beyond that, everything on it is lost.`,
      holds: 'What lies on it:',
      suspects: 'These disks of the pool report trouble themselves:',
      serial: (serial: string) => (serial ? `serial number ${serial}` : 'no serial number'),
      steps: {
        onHost: (host: string) => `# on ${host}:`,
        findTitle: (pool: string) => `Find the failed disk of ${pool}`,
        find: 'The pool says which disk it is. Compare its serial number with the label before you pull anything.',
        findStatus:
          '# only the lines of the disks count, the ones furthest to the right: FAULTED, UNAVAIL, DEGRADED, or numbers other than 0. That name is <OLD-DISK>. The lines above them, such as the pool, mirror-0 or raidz2-0, can say DEGRADED too and are no disk',
        findSerial: (disk: string) => `# ${disk} reported trouble itself: its names`,
        swapTitle: 'Take the old disk out and put the new one in',
        swap: 'The new one is at least as large as the old one. In most servers that goes while it runs; if not, the server has to be off: move its guests away first, and shut down those that cannot move, such as the ones on this pool.',
        offline: '# if it is still in there',
        swapNow: '# swap the disk, then:',
        id: '# the name with the serial number of the new one is <NEW-DISK>',
        replaceTitle: (pool: string) => `Take the new disk into ${pool}`,
        replace: 'ZFS copies the data onto it by itself. Everything on the pool keeps running.',
        replaceLook: '# now it says “resilver”',
        waitTitle: 'Wait until everything is copied',
        wait: 'With large disks that takes hours, even days. Do not pull another disk meanwhile.',
        waitLook: '# finished once it no longer shows a “resilver” in progress',
        clear: '# only if it still shows old errors',
        anewTitle: (pool: string) => `Create ${pool} again and restore its data`,
        alone:
          'This pool has no second copy: what was on the failed disk is gone. Put in a new disk, create the pool again under the same name, and restore its data from the backup.',
      },
      /** In the step about backups: what is at risk. */
      atRisk: (pool: string, guests: string) => `On ${pool} lie: ${guests}.`,
      noBackup: (guest: string) => `${guest}, without a backup`,
    },
    /** Something fails while a change is open. */
    paused: {
      while: (name: string) =>
        `“${name}” waits meanwhile and goes on where it stands, once the repair is finished or cancelled.`,
      first: (name: string, server: boolean) =>
        `“${name}” is open and would wait.${server ? ' Finish it first, if you can: until that server is back the cluster has no reserve, and the steps of this repair expect one that is well.' : ' The steps of this repair expect a cluster that is well.'} Begin this one all the same?`,
      waits: (name: string) => `“${name}” waits`,
      goesOn: 'It goes on by itself where it stands, once this repair is finished or cancelled.',
      goesOnThen: (name: string) =>
        `It goes on by itself where it stands, after “${name}” is finished or cancelled.`,
      begun: (steps: number) =>
        `${steps === 1 ? 'One of its steps is' : `${steps} of its steps are`} done already, so the servers may differ from the names and addresses here: this plan goes by the cluster as it was before that change.`,
      one: (name: string) =>
        `“${name}” waits already, and another change behind it. Finish or cancel this repair first, then the next one.`,
      back: (name: string) => `“${name}” goes on where it stood.`,
      backSoon: (name: string) =>
        `“${name}” goes on afterwards; its steps the repair may have undone are open again.`,
      backAgain: (name: string) =>
        `“${name}” goes on. These steps of it are open again, as the repair may have undone them:`,
      open: 'Has something failed?',
      bar: (names: readonly string[]) =>
        `${names.map((n) => `“${n}”`).join(', ')} ${names.length === 1 ? 'waits' : 'wait'} until it is done. The design shows the cluster as it was before that.`,
      order: (name: string) =>
        `The parts for “${name}”, which waits, are not in this list. They come back with it.`,
    },
    serverLabel: 'Which server?',
    noServer: 'Which server?',
    dead: {
      title: 'First: is it really dead?',
      needs: 'Have this at hand before you begin:',
      steps: [
        'Look at its screen or its remote maintenance.',
        'Check its power supplies and cables, then the network cables and the switch.',
        'If it hangs, switch it off and on again once and wait ten minutes.',
      ],
      back: 'It is back? Then there is nothing to do here.',
    },
    serverWithGuests: (host: string, guests: number) =>
      `${host} (${guests === 1 ? '1 guest' : `${guests} guests`})`,
    repairText: {
      osd: 'The failed disk leaves Ceph as soon as that is safe, then the new one comes in.',
      'boot-disk':
        'One disk of a ZFS boot mirror is swapped, and the new one is made bootable. The server keeps running.',
      'pool-disk': 'It is swapped on its server while the pool goes on. The design stays as it is.',
      server:
        'The dead server is removed without its help, then installed again under its name. Before that, its guests start elsewhere, as far as their disks allow it.',
    },
    repairName: (
      kind: 'osd' | 'boot-disk' | 'pool-disk' | 'server',
      host: string,
      pool: string = '',
    ) =>
      kind === 'osd'
        ? `Replace an OSD on ${host}`
        : kind === 'pool-disk'
          ? `Replace a disk of ${pool ? `${pool} on ` : ''}${host}`
          : kind === 'boot-disk'
            ? `Replace a boot disk of ${host}`
            : `Replace ${host}`,
    nameLabel: 'What is the change?',
    namePlaceholder: 'e.g. Add a fourth server',
    nameHint: 'A short name; the state before is later kept under it.',
    start: 'Start the change',
    started: (date: string, by: string) => `Started ${date}${by && ` by ${by}`}`,
    editTarget: 'Edit the target in the design',
    finish: 'Finish the change',
    finishOut: (host: string) =>
      `${host} is still out for maintenance, and its guests are on other servers.`,
    finishUnseen:
      'No read has shown these steps as done. Did you do them, and did the last command show what it should?',
    finishByHand:
      'These steps no read can see. Did you do them, and did the last command show what it should?',
    finishConfirm:
      'Finish the change? The target stays your project; the state before is kept as its own project.',
    finishDiffers: 'As last read, the servers are not as planned yet:',
    finishOpen: (open: number, before: number) =>
      `${open === 1 ? 'One step is' : `${open} steps are`} not ticked yet${before > 0 ? ` (and ${before === 1 ? '1 check' : `${before} checks`} before the change)` : ''}. Finish the change only if the cluster already runs as the target says: from then on StrataProx takes the target for the running cluster.`,
    cancelDead: (done: number, host: string) =>
      `${done === 1 ? 'One step is' : `${done} steps are`} ticked. Cancelling only puts the project back, not the servers: what was started elsewhere stays there, and once ${host} was removed from the cluster it does not come back by itself. Only cancel if ${host} runs again and was not removed. Cancel anyway?`,
    cancelStarted: (ticked: number, done: number) =>
      `${ticked === 1 ? 'One step is' : `${ticked} steps are`} ticked${ticked > done ? `, ${done} of them of the change itself` : ''}, so the servers are probably no longer as before. Cancelling only puts the project back, not the servers. Undo the steps on the servers first, or finish the change instead. Cancel anyway?`,
    notPossible: 'Not possible now: why, and what you can do',
    cancel: 'Cancel the change',
    changeName: 'Name of the change',
    /** A repair leaves the design alone: what was edited meanwhile is easily forgotten. */
    cancelEdits: (edits: string) => `Edited since then, and dropped: ${edits}`,
    cancelOther: (who: string) =>
      `${who} began this change. It can be brought back under Projects → “Versions of this project”.`,
    cancelSent: (n: number) =>
      `${n === 1 ? '1 line was' : `${n} lines were`} ordered for it, and cancelling does not cancel the order. StrataProx keeps it in the history, and the next change begins with it.`,
    cancelConfirm:
      'Cancel the change? The project goes back to how it was before; the change plan and its ticks are dropped. Did you run one of its commands already? Then tick that step first, or nobody will know about it.',
    cancelPrepared: 'It stands under the prepared changes again, with what was edited since.',
    cancelDropped: (guests: string) => `Planned since then, and dropped: ${guests}`,
    cancelRestored: (guests: string) => `Changed since then, and put back: ${guests}`,
    cancelled: (name: string) => `The change “${name}” is cancelled`,
    bringBack: 'Bring it back',
    tooLate:
      'The project was edited since. To bring the change back would undo that, so it is offered no more. The state with it is among the versions of the project.',
    beforeName: (project: string, change: string) => `${project} (before ${change})`,
    finished: (name: string) => `The change is finished. The state before is kept as “${name}”.`,
    finishAll: 'All of this then counts as done:',
    finishEarly: 'It runs like that already',
    differs: 'Before and after',
    nothing:
      'The design is still the same as the cluster. Change it to what the cluster should look like afterwards; the steps then appear here.',
    onlyDesign: 'The design has changed, but nothing in it is work on the servers.',
    unplanned: 'Also changed, but not planned by StrataProx',
    riskier: 'The target is less safe than the cluster today',
    riskierText:
      'The design check finds these in the target but not in the cluster as it runs. Settle them before you start, or accept them knowingly.',
    network: 'Network changes',
    storage: 'Storage changes',
    orderRest: 'To order still: the rest is ordered',
    order: 'To order for the target',
    rules: 'What the design check says about the target',
    rulesNew: 'New',
    rulesResolved: 'No longer reported',
    stagesLabel: 'Stages of the change',
    guide: {
      title: 'The way to the target',
      now: (step: string) => `Now: ${step}`,
      inStage: (stage: string, n: number, total: number) =>
        `“${stage}”, step ${n} of ${total}. Tick it once it is done; the next one then opens.`,
      objected: (why: string) =>
        `You have ticked it, and the later steps stay locked: ${why} Do it and read the servers again.`,
      count: (done: number, total: number) => `${done} of ${total}`,
      canCheck: 'StrataProx can look for itself: read the servers, and what is fine is ticked.',
      target: 'Now: edit the design',
      finish: 'Now: finish the change',
      backFirst: (host: string) => `First bring the guests back to ${host}`,
      backFirstText:
        'It is still out for maintenance. When it has its guests again, the change can be finished.',
      finishText: 'Every step is done.',
      finishPlain: 'Nothing in it is work on the servers.',
      finishAfter: (open: number) =>
        open === 1 ? 'After the last open step.' : `After the ${open} open steps.`,
      finishAfterEdit: 'Edit the design first.',
      finishDetail:
        'The target becomes the cluster as it runs. The state before is kept as a project of its own, to look back at or compare.',
    },
    namesBefore: (at: string) =>
      `The steps name the guests and disks of the server as they were before it failed, read on ${at}. That stays so until the change is finished.`,
    namesFrom: (at: string) =>
      `The steps name the guests and disks as they were read on ${at}. If something has moved since, read the servers again.`,
    check: {
      title: 'Let StrataProx check',
      text: {
        before:
          'Reads the servers and looks at the backups and the health of the cluster. It changes nothing.',
        change:
          'Read the servers again after a step: what they show as done is ticked. It changes nothing.',
        after: 'Reads the servers and compares them with the target. It changes nothing.',
      },
      backups: 'Backups',
      health: 'Health',
      target: 'Against the target',
      notSince: 'The servers were not read since this change began: read them again.',
      unseen: (steps: string) =>
        `No read has shown these as done; they count because somebody ticked them: ${steps}. Look yourself whether they are.`,
      byHand: (steps: string) => `No read can see these, they are ticked by hand: ${steps}.`,
      asTarget: 'Everything that was read is as the target says.',
      earlier: 'Different before this change already',
      ticked: (n: number) => (n === 1 ? 'One step is ticked' : `${n} steps are ticked`),
      tickedNone: 'Read, but no further step is proven done',
      offFirst:
        'Bring it back or replace it first. Until then take no other server out and change nothing in the network.',
      swapWrong: 'Something is not right with the disks yet',
    },
    history: {
      title: 'Finished changes',
      text: 'They also stand in the technical and the complete documentation.',
      note: 'Note',
      undoNow: 'The steps that were done are still on the servers.',
      undo: 'This takes it back on the servers:',
      settled: 'It is settled',
      asBefore: 'The last read shows the servers as they were before: nothing of it is left.',
      notAsBefore: 'The last read shows that it is still done on the servers.',
      putBack: 'The last read shows every disk back in Ceph: nothing of it is left.',
      notBack: 'The last read shows that a disk is still out.',
      notSettled: 'It is not settled after all',
      notePlaceholder: 'e.g. who did it, a ticket number, what to watch',
    },
    picture: {
      before: 'Today',
      after: 'Afterwards',
      facts: 'What differs',
      fate: {
        failed: 'failed',
        disk: 'runs, one of its disks is replaced',
        stays: 'stays',
        new: 'new',
        gone: 'leaves',
        replaced: 'replaced',
        changed: 'part of this change',
      },
    },
    stages: {
      target: { title: 'Target' },
      finish: { title: 'Finish' },
      before: {
        title: 'Before',
        intro: 'Make sure you can go back, and start from a healthy cluster.',
        introFailed: 'Make sure nothing else is broken, and that there are backups.',
      },
      change: { title: 'Change', intro: 'One step per difference, in this order.' },
      after: { title: 'After', intro: 'Healthy again, and as the target says.' },
    },
    progress: (done: number, total: number) => `${done} of ${total} steps done`,
  },
};

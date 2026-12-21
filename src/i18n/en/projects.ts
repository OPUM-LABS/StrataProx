/** Project menu and variant comparison (PLAN.md v1.5 item 6). */
export const projects = {
  menu: 'Projects',
  menuTitle: 'Open, create or compare projects',
  list: 'Saved projects',
  open: 'Open',
  current: 'open now',
  changed: (date: string) => `changed ${date}`,
  create: 'New project',
  duplicate: 'Duplicate as variant',
  duplicateName: (name: string) => `${name} – variant`,
  compare: 'Compare variants…',
  compareNeedsTwo: 'Needs two projects: duplicate this one as a variant first.',
  remove: (name: string) => `Delete ${name}`,
  removeConfirm: (name: string) =>
    `Delete the project "${name}"? It is gone from this browser; export it first if you may need it.`,
  stored: 'Saved in this browser only. Export a project to keep or share it.',
  /** Older versions and deleted projects, as the self-hosted service keeps them. */
  versions: {
    menu: 'Versions and deleted projects…',
    title: (name: string) => `Versions of “${name}”`,
    close: 'Close',
    intro:
      'StrataProx keeps the last 20 versions of each project. Restoring one makes it the current version; the version it replaces stays in this list, so restoring can be undone.',
    loading: 'Loading…',
    none: 'No older versions yet: they come with the next changes.',
    onlyHere: 'This project is only in this browser. Move it in to keep its versions.',
    named: (name: string) => `named “${name}” then`,
    byRead: 'Servers updated by the nightly read',
    openCopy: 'Open as a copy',
    restore: 'Restore',
    restoreConfirm: (at: string) =>
      `Make the version of ${at} the current one? The current version stays in the list.`,
    restored: (at: string) => `The version of ${at} is the current one now.`,
    changedMeanwhile:
      'The project was changed in another browser meanwhile. It now shows that version; nothing was restored.',
    copyName: (name: string, at: string) => `${name} (${at})`,
    copied: (name: string) => `“${name}” was added to your projects and opened.`,
    deletedTitle: 'Deleted projects',
    noneDeleted: 'None. StrataProx keeps the last 50 deleted projects.',
    deletedAt: (at: string) => `deleted ${at}`,
    bringBack: 'Bring back',
    broughtBack: (name: string) => `“${name}” is back and open.`,
    unreachable: 'StrataProx cannot be reached. Try again in a moment.',
  },
  /** Projects kept by the self-hosted service (PLAN.md v2.0, decision (a)). */
  sync: {
    stored:
      'Kept by StrataProx: every browser that signs in sees the same projects. The last 20 versions of each are kept.',
    removeConfirm: (name: string) =>
      `Delete the project "${name}"? It is gone for every browser; StrataProx keeps a copy in its data folder.`,
    variant: (name: string) => `${name} (from this browser)`,
    offline:
      'StrataProx cannot be reached. Your changes are kept in this browser and sent when it is back.',
    conflict: (name: string, variant: string) =>
      `“${name}” was changed in another browser meanwhile. It now shows that version; your changes are kept as “${variant}”.`,
    deleted: (name: string, variant: string) =>
      `“${name}” was deleted in another browser meanwhile. Your changes are kept as “${variant}”.`,
    noticeTitle: 'Changed elsewhere',
    dismiss: 'Got it',
    localTitle: (n: number) =>
      n === 1 ? 'A project only in this browser' : `${n} projects only in this browser`,
    localText:
      'This browser had them before it knew StrataProx. Move them in to keep them there, so other browsers see them too; or delete what you no longer need.',
    onlyHere: 'only in this browser',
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
    menu: (n: number) =>
      n === 1 ? 'A deployment without a project' : `${n} deployments without a project`,
    title: 'Deployments without a project',
    close: 'Close',
    intro:
      'Their project was deleted, or they were started before StrataProx kept the projects. Nothing of them shows in a project; end them here. Ending removes the deployment key from their servers, which needs the passphrase; without it, the key stays there.',
    none: 'There is none.',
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
  failed: 'The project could not be switched',
  failedBody: (reason: string) => `Nothing was changed. Reason: ${reason}`,
  imported: (name: string) => `“${name}” was added to your projects and opened.`,
  /** A running cluster as a new project (PLAN.md v1.29). */
  importCluster: {
    welcome: 'Import my running cluster',
    title: 'Import',
    intro:
      'Opens a saved project, or turns a running Proxmox VE cluster or a single server into a new project: servers, networks, storage, backup and all guests. You see what was recognised before anything is created, and your open project stays as it is.',
    file: 'Load a file',
    drop: 'Drop the file here: a project file, or one or more files of the collector script',
    fileText:
      'A project file opens as a new project. A file of the collector script becomes a project of its cluster, after you have seen what it holds. The app tells them apart by itself.',
    live: 'Read a running cluster from here',
    liveText:
      'StrataProx signs in once with the root password of one server. The collector reads the other servers over the cluster’s own SSH. Nothing stays on the servers, and the password is used for this one connection and kept nowhere.',
    address: 'Address of one server of the cluster',
    showFingerprint: 'Show its fingerprint',
    readCluster: 'Read the cluster',
    readFailed: 'The collector did not finish:',
    noFile: 'No file yet? Read the cluster with the collector script',
    noFileText: 'Run it on one server of the cluster. It reads the others over SSH.',
    notOurs: (name: string) =>
      `${name} is no file of StrataProx: neither a project nor a file of the collector script.`,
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
    step3: 'Check and create the project',
    todo: 'What was taken over',
    counts: (found: number, unclear: number, missing: number) =>
      `${found} recognised · ${unclear} unclear · ${missing} not known`,
    create: (name: string) => `Create project “${name}”`,
    createHint: 'You can change everything afterwards. Nothing is changed on your servers.',
    check: 'Please check',
    checkHint:
      'A yellow triangle: your cluster differs from what the plan can show. A question mark: the servers do not tell.',
    gaps: 'Possible gaps',
    gapsHint: (score: number) =>
      `What the health check finds on this cluster. Health score: ${score} of 100; what is not known does not count.`,
    gapsCreated: 'The column “Architecture Health” in the project shows the same, with links.',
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
    title: 'Share as a link',
    text: 'The whole project in one link, for a colleague or a ticket. The project travels in the link itself: nothing is uploaded, and whoever has the link can read it.',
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
    title: 'Open a shared project',
    reading: 'Reading the project from the link…',
    found: (name: string) => `This link holds the project “${name}”.`,
    explain:
      'It opens as a new project; your projects stay as they are. Nothing was sent anywhere: the project is in the link itself.',
    withServers: 'It includes data read from servers (serial numbers and addresses).',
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
    title: 'Compare variants',
    intro: 'Key numbers of two projects side by side. Rows that differ are marked.',
    left: 'Variant A',
    right: 'Variant B',
    onlyDifferences: 'Show only differences',
    property: 'Property',
    differs: 'differs',
    openThis: (name: string) => `Open ${name}`,
    back: 'Back to the plan',
    unreadable: 'This project could not be read.',
    health: 'Health',
    score: 'Health score',
    findings: 'Critical · warnings · recommendations',
    ha: 'HA readiness',
    steps: 'Steps in the deployment plan',
    stepsDone: (done: number, total: number) => `${done} of ${total} done`,
    none: '—',
  },
  change: {
    banner: (name: string) => `Change “${name}” is open`,
    bannerText:
      'The design edits the target: how the cluster should look afterwards, not the cluster as it runs today.',
    tabOpen: 'a change is open',
    open: 'Open the change plan',
    title: 'Change a running cluster',
    intro:
      'Add or remove servers, change Ceph disks or upgrade Proxmox VE on a cluster that runs guests. The project as it is now is kept as the state before the change; you edit the project into the target, and StrataProx plans the way from one to the other, with checks before and after.',
    quickTitle: 'Start a common change',
    quickHint:
      'Starts the change, makes the edit in the target and opens the setting, where you can adjust it.',
    quick: {
      'add-server': (host: string) => `Add a server (${host})`,
      'remove-server': (host: string) => `Remove a server (${host})`,
      upgrade: () => 'Upgrade to Proxmox VE 9',
      qdevice: () => 'Set up a QDevice',
      'ceph-disks': () => 'Change the Ceph disks',
      storage: () => 'Add a storage',
    },
    quickName: {
      'add-server': (host: string) => `Add ${host}`,
      'remove-server': (host: string) => `Remove ${host}`,
      upgrade: () => 'Upgrade to Proxmox VE 9',
      qdevice: () => 'Set up a QDevice',
      'ceph-disks': () => 'Change the Ceph disks',
      storage: () => 'Add a storage',
    },
    ownTitle: 'Or describe your own change',
    kindLabel: 'Kind of change',
    kinds: {
      plan: 'Change the plan',
      osd: 'Replace a failed OSD',
      'boot-disk': 'Replace a failed boot disk',
      server: 'Replace a failed server',
    },
    serverLabel: 'On which server?',
    repairText: {
      osd: 'The target stays as it is: the plan takes the failed OSD out once Ceph has recovered, and brings in the new disk.',
      'boot-disk':
        'The target stays as it is: the plan swaps the failed disk of the ZFS boot mirror and makes the new one bootable.',
      server:
        'The target stays as it is: the plan removes the dead server without its help, and installs it again under its name.',
    },
    repairName: (kind: 'osd' | 'boot-disk' | 'server', host: string) =>
      kind === 'osd'
        ? `Replace an OSD on ${host}`
        : kind === 'boot-disk'
          ? `Replace a boot disk of ${host}`
          : `Replace ${host}`,
    nameLabel: 'What is the change?',
    namePlaceholder: 'e.g. Add a fourth server',
    nameHint: 'A short name; the state before is later kept under it.',
    start: 'Start the change',
    started: (date: string) => `Started ${date}`,
    editTarget: 'Edit the target in the design',
    finish: 'Finish the change',
    finishConfirm:
      'Finish the change? The target stays your project; the state before is kept as its own project.',
    cancel: 'Cancel the change',
    cancelConfirm:
      'Cancel the change? The project goes back to how it was before; the change plan and its ticks are dropped.',
    beforeName: (project: string, change: string) => `${project} (before ${change})`,
    finished: (name: string) => `The change is finished. The state before is kept as “${name}”.`,
    differs: 'What the target changes',
    nothing:
      'The target is still the same as the cluster. Edit it in the design: servers, Ceph disks, the Proxmox VE version, users, backups, notifications.',
    unplanned: 'Also changed, but not planned by StrataProx',
    riskier: 'The target is less safe than the cluster today',
    riskierText:
      'The architecture review finds these in the target but not in the cluster as it runs. Settle them before you start, or accept them knowingly.',
    network: 'Network changes',
    storage: 'Storage changes',
    order: 'To order for the target',
    rules: 'What the architecture review says about the target',
    rulesNew: 'New',
    rulesResolved: 'No longer reported',
    stagesLabel: 'Stages of the change',
    stages: {
      before: {
        title: 'Before',
        intro: 'Make sure you can go back, and start from a healthy cluster.',
      },
      change: { title: 'Change', intro: 'One step per difference, in this order.' },
      after: { title: 'After', intro: 'Healthy again, and as the target says.' },
    },
    progress: (done: number, total: number) => `${done} of ${total} steps done`,
  },
};

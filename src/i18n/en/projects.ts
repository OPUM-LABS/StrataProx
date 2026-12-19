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
  failed: 'The project could not be switched',
  failedBody: (reason: string) => `Nothing was changed. Reason: ${reason}`,
  imported: (name: string) => `“${name}” was added to your projects and opened.`,
  /** A running cluster as a new project (PLAN.md v1.29). */
  importCluster: {
    menu: 'Import existing cluster…',
    welcome: 'Import my running cluster',
    title: 'Import an existing cluster',
    intro:
      'Turns a running Proxmox VE cluster, or a single server, into a new project: servers, networks, storage, backup and all guests. You see what was recognised before anything is created, and your open project stays as it is.',
    back: 'Back',
    step1: '1. Run the script on one server',
    step1Text:
      'Copy the script to any server of the cluster and run it there as root. It reads the other servers over SSH.',
    scriptHint:
      'It only reads and changes nothing. If you have a file from an earlier version of the script, run this one again: it reads more.',
    run: 'On the server, as root',
    privacy:
      'The script writes one file to /root and prints its name. Copy that file to this computer. It holds names, addresses, MAC addresses and serial numbers, but no passwords or keys. It is read in your browser only; nothing is uploaded.',
    step2: '2. Load the file',
    step2Text: 'One file for the whole cluster, or one per server.',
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
    step3: '3. Check and create the project',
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
    showLabel: (text: string) => `Show in the wizard: ${text}`,
    created: (name: string) => `The project “${name}” was created and is open`,
    createdText:
      'Go through the open points below. “Show” leads to the field; your browser’s Back button brings you back here. The list is gone when you close or reload the page.',
    toWizard: 'Open the wizard',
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
      'The wizard edits the target: how the cluster should look afterwards, not the cluster as it runs today.',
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
    editTarget: 'Edit the target in the wizard',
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
      'The target is still the same as the cluster. Edit it in the wizard: servers, Ceph disks, the Proxmox VE version, users, backups, notifications.',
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

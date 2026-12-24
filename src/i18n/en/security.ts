/** English texts — namespace "security" (the page “Security”, src/components/security). */
export const security = {
  title: 'Security',
  intro:
    'Known vulnerabilities in what is installed on your servers and in your guests. StrataProx only says what the makers of the packages say, and names what it could not check.',
  onlyHosted: 'Only in the self-hosted StrataProx',
  onlyHostedText:
    'For this, StrataProx reads which packages are installed and compares them with public lists of known vulnerabilities. This version in the browser has no connection to your servers.',
  notConnected: 'No server of this project is connected',
  notConnectedText:
    'Connect a server of the cluster. StrataProx then reads every night which packages are installed, and compares them.',
  toOperation: 'To the page “Operation”',
  loading: 'Loading …',
  first: 'Fetching the lists and comparing. The first time takes a minute or two.',
  again: 'Comparing …',
  nothingYet: 'Nothing has been compared yet.',
  off: {
    title: 'Switch on the search for known vulnerabilities',
    points: [
      'StrataProx downloads public lists: those of Debian, Proxmox and the other systems in your containers, and of what is used in attacks.',
      'It compares them with your packages here. Nothing about your network goes out.',
      'It only looks: no update is installed and nothing is tried out against your servers.',
      'It needs the internet, about 25 to 40 MB a day.',
    ],
    on: 'Switch on',
    off: 'Switch off',
    ask: 'An administrator can switch it on.',
    confirm: 'Switch off the search? The lists and results are deleted.',
  },
  tiles: {
    attacked: 'used in attacks',
    attackedNone: 'None of those found',
    repair: 'packages to update',
    repairNone: 'Nothing to update',
    waiting: 'packages without a fix',
    waitingText: 'The maker is still working on it',
    waitingNone: 'None open without a fix',
    unknown: 'machines not checked',
    checked: (n: number) => `${n} ${n === 1 ? 'machine' : 'machines'} checked`,
    on: (n: number) => `on ${n} ${n === 1 ? 'machine' : 'machines'}`,
  },
  holes: 'Known vulnerabilities',
  holesText: (time: string) =>
    `As of the read on ${time}. Those with something to do come first, the most urgent on top.`,
  by: { label: 'Order', machine: 'By machine', package: 'By package' },
  search: 'Search name, package, CVE …',
  noMatch: 'Nothing matches.',
  allGood: 'No known vulnerability found in what was checked.',
  onMachines: (n: number) => (n === 1 ? 'On 1 machine:' : `On ${n} machines:`),
  chip: {
    attacked: (n: number) => `${n} used in attacks`,
    repair: (n: number) => `${n} to update`,
    waiting: (n: number) => `${n} without a fix`,
    stale: (n: number) => (n === 1 ? '1 to restart' : `${n} to restart`),
    unknown: 'not checked',
    none: 'nothing known',
  },
  checked: (n: number) => `${n} packages compared.`,
  minor: (n: number) =>
    `${n} minor ${n === 1 ? 'vulnerability is' : 'vulnerabilities are'} left out: Debian fixes them with the next bigger update.`,
  onlyFixed:
    'The list of this system names only what has a fix. What still waits for one is not in it.',
  ended: (system: string, day: string) =>
    `${system} has had no more fixes since ${day}. What was found later is not listed here: move it to a current version.`,
  updateIt: (node: string) => `Install the updates, on ${node}:`,
  updateServers: 'Install the updates server by server, while the guests go on running',
  toGuest: 'To the page of this guest',
  elsewhere: (n: number) =>
    `${n === 1 ? '1 package comes' : `${n} packages come`} from elsewhere, and there is no list for them:`,
  docker: 'Docker is in there. What is in its images was not checked.',
  attackedNow: 'used in attacks',
  likely: (percent: number) => `attack likely (${percent} %)`,
  more: (n: number) => `${n} more`,
  fewer: 'Fewer',
  col: { package: 'Package', what: 'What to do', holes: 'Vulnerabilities' },
  state: {
    update: 'Update it',
    restart: 'Restart: the fixed version is installed, but the old one still runs',
    newer: 'Only a newer version line has the fix',
    pro: 'Only with Ubuntu Pro, which is free for a few machines',
    waiting: 'No fix yet',
  },
  from: (version: string) => `from ${version} on`,
  unknown: {
    system: (system: string) => `${system}: StrataProx has no list for this system yet.`,
    old: (system: string) =>
      `${system}: Debian keeps no list for this version any more, and fixes nothing in it. Move it to a current one.`,
    list: () => 'The list for this system could not be fetched yet.',
    packages: () =>
      'Which packages are installed is not known. Set the connection up again, so that the current collector is on the server.',
  },
  /** What was started before an update replaced its files. */
  stale: {
    title: 'Updated, but the old version still runs',
    intro: 'An update only helps once what it replaced has been started anew.',
    vms: (n: number) => (n === 1 ? '1 VM with the old QEMU' : `${n} VMs with the old QEMU`),
    vmsText:
      'Shut each one down and start it again; a restart from inside is not enough. Or move it while it runs to a server that has the update.',
    server:
      'The simplest way is to restart the server, as the update round does. The guests move away before.',
    container: (node: string) => `Restart these services, on ${node}:`,
    whole: (node: string) => `Restart the whole container, on ${node}:`,
  },
  cpu: {
    title: 'The processors',
    intro:
      'Vulnerabilities of the processor itself. An attacker in one guest could read what belongs to another one.',
    good: (n: number) =>
      `The kernel protects ${n === 1 ? 'the server' : `all ${n} servers`} against all it knows.`,
    off: 'The protection is switched off (mitigations=off). That is faster, but only right where you trust every guest.',
    old: 'The updates of the processor are too old:',
    noMicrocode:
      'The package with the updates of the processor is not installed: `intel-microcode` or `amd64-microcode`, from the part “non-free-firmware” of Debian. The BIOS has some of them too, but often older ones.',
    help: 'What is open mostly needs an update of the processor (microcode), by the package or by a new BIOS, and then a restart. For very old processors there is none.',
  },
  look: 'Advisories of Proxmox to read yourself, as no program can tell which versions they are about',
  compare: 'Compare now',
  lists: {
    title: 'Where the answers come from',
    text: 'The lists are fetched every night. When one cannot be had, the one before stays.',
    debian: 'Security tracker of Debian',
    proxmox: 'Security advisories of Proxmox',
    attacked: 'Vulnerabilities used in attacks (CISA)',
    likely: 'How likely an attack is (EPSS)',
    maker: (system: string) => `Security list of ${system}`,
    from: (time: string) => `from ${time}`,
    never: 'not fetched yet',
    failed: (why: string) => `The last attempt failed: ${why}`,
  },
  not: {
    title: 'What was not checked',
    intro: 'Nothing is known about these. That does not mean that they are safe.',
    vm: 'VMs: StrataProx does not look into them',
    container: 'Containers whose server was not read',
    system: 'Systems without a list so far',
    old: 'Systems that get no fixes any more',
    packages: 'Machines whose packages are not known',
    list: 'Machines whose list could not be fetched',
    docker: 'Images of Docker in these guests',
    elsewhere: 'Some packages from elsewhere in these',
    always: 'In general',
    alwaysText:
      'Programs that were not installed as a package, web applications, firmware of devices, and mistakes in the configuration. New vulnerabilities are in no list until somebody reports them.',
  },
};

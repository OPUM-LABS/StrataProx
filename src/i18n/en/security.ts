// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
  toOperation: 'To the connections',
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
      'It needs the internet, about 25 to 60 MB a day, depending on your systems.',
    ],
    on: 'Switch on',
    off: 'Switch off',
    ask: 'An administrator can switch it on.',
    confirm: 'Switch off the search? The lists and results are deleted.',
  },
  tiles: {
    attacked: 'used in attacks',
    attackedUnknown: 'The list could not be fetched so far',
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
    newest: 'newer version',
    attacked: (n: number) => `${n} used in attacks`,
    repair: (n: number) => `${n} to update`,
    waiting: (n: number) => `${n} without a fix`,
    stale: (n: number) => (n === 1 ? '1 to restart' : `${n} to restart`),
    partly: 'partly checked',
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
  updateInside: 'Install the updates, in the VM itself:',
  updateServers: 'Install the updates server by server, while the guests go on running',
  toGuest: 'To the page of this guest',
  elsewhere: (n: number) =>
    `${n === 1 ? '1 package comes' : `${n} packages come`} from elsewhere, and there is no list for them:`,
  docker: 'Docker is in there, but none of its containers was read.',
  attackedNow: 'used in attacks',
  likely: (percent: number) => `${percent} % risk of an attack (EPSS)`,
  isNew: 'new',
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
    late: () => 'The read of the server took too long, so this one was left out.',
    unread: () => 'This server could not be read.',
    image: () =>
      'This image holds nothing but its program, so there is no list of packages. Look at the site of its maker.',
    database: () =>
      'The packages lie in a database StrataProx could not read from outside. That is so with RHEL 8 and its relatives, and in containers on a machine beside the cluster.',
    release: (system: string) =>
      `TrueNAS has published nothing about exactly this version (${system}). Its list has each version by itself, so nothing can be said here. The newest ones are in it.`,
    agent: () => 'The guest agent of this VM did not answer.',
    refused: () =>
      'The guest agent of this VM may not hand out files. Some systems, such as RHEL and its relatives, switch that off.',
    files: () =>
      'This VM did not hand out the list of its packages. That works with Debian, Ubuntu and Alpine.',
  },
  broken: 'The last comparison failed',
  brokenText:
    'What you see is an older result. Try “Compare now”; the log of StrataProx has the reason.',
  noReport: 'One of the connected servers has no result yet',
  noReportText: 'Nothing is known about it so far. Have it read, or try “Compare now”.',
  goodSoFar: 'Nothing found so far, but not everything could be checked.',
  cut: 'The list of packages of this machine is not complete, so there can be more.',
  noAdvisories:
    'The advisories of Proxmox could not be fetched so far, so nothing is said about its packages.',
  mail: {
    broken: 'The search for known vulnerabilities failed. What it says is an older result.',
    lists: (names: string) =>
      `Lists of known vulnerabilities that could not be fetched for more than three days: ${names}`,
    attack: (id: string, what: string, device: string) =>
      `${id} · used in attacks · ${what} · see whether ${device} is affected`,
    newest: (name: string, system: string, newest: string) =>
      `${name} · a newer version is out: ${newest} · it has ${system}`,
    lookAgain: (name: string, about: string) =>
      `Look for new firmware: ${name}${about ? ` (${about})` : ''}`,
  },
  app: {
    in: (image: string, where: string) => `${image ? `${image}, ` : ''}in ${where}`,
    only: 'That is the system in the image. What the program itself brings along, such as packages of npm, pip or Go, was not checked.',
    update:
      'Pull the image again and start the container anew, for example with `docker compose pull && docker compose up -d`. That only helps once its maker has built it anew: if this stays, look for a newer version of the image.',
  },
  allow: {
    title: (n: number) => (n === 1 ? 'Also check 1 VM' : `Also check ${n} VMs`),
    intro:
      'StrataProx looks into a VM only if you allow it. For that, the VM gets a tag in Proxmox VE.',
    points: [
      'The guest agent then hands out the name of the system, its kernel and the list of its installed packages. Nothing else is read, and nothing is run in the VM.',
      'Everybody sees the tag in Proxmox VE. Take it away, and StrataProx no longer looks into that VM.',
      'This works with Debian, Ubuntu and Alpine. For the others, and for Docker in a VM, connect it under Operation → Connections instead.',
    ],
    which: 'Which VMs?',
    run: (node: string) => `Run this on ${node}. The tags the VMs have are kept:`,
    after: 'Then have the servers read again, or wait for the next night.',
  },
  devices: {
    title: 'Other machines, NAS and devices',
    intro:
      'What stands beside the cluster counts too: a NAS, the QDevice, a server of its own, switches and firewalls. A VM can be connected as well, which also checks Docker in there.',
    works:
      'Works with Debian, Ubuntu, Alpine, Fedora, RHEL, AlmaLinux and Rocky Linux from 8 on, SLES from 15 on, and openSUSE. On others StrataProx sees the system, but has no list for it.',
    none: 'None is connected yet.',
    open: 'To the connections',
    noneYet:
      'None yet. Under Operation → Connections you add a NAS, a firewall, a VM or a switch, and StrataProx keeps an eye on it here.',
    count: (read: number, byHand: number) =>
      `${read === 1 ? '1 is' : `${read} are`} read by StrataProx, and you look after ${byHand}.`,
    nothingDue: 'There is nothing to do for those now.',
    connect: 'Add',
    connectTitle: (name: string) => (name ? `Add ${name}` : 'Add a device'),
    cancel: 'Cancel',
    planned: (name: string) => `${name}: in your design, but not connected`,
    connectIt: 'Connect it',
    leaves:
      'StrataProx signs in once and leaves two things there: a small script and a key that can start only this script. The script reads which packages are installed and changes nothing. After that StrataProx reads every night without a password.',
    user: 'Account',
    userHint: 'root, or an account that may use sudo.',
    password: 'Its password',
    passwordNote: 'The password is used for this one connection and kept nowhere.',
    wrong: 'The machine does not take this password for this account.',
    which: 'Is it a device of your design?',
    another: 'No, another one',
    go: 'Connect and read',
    byHand: 'Or run a block on the machine yourself',
    byHandText:
      'For machines where nobody signs in with a password. Copy the block into a root shell there, for example after `sudo -i`. Its last line shows the fingerprint.',
    script: 'Allow reading',
    ranIt: 'The block ran there, connect',
    last: (at: string) => `read ${at}`,
    never: 'not read yet',
    kind: {
      label: 'What is it?',
      linux: 'Linux machine',
      nas: 'Synology or QNAP',
      truenas: 'TrueNAS',
      firewall: 'OPNsense or pfSense',
      ipfire: 'IPFire',
      unifi: 'UniFi',
      hand: 'NAS or firewall, no SSH',
      other: 'Another device',
    },
    noted: {
      intro:
        'For a switch, a firewall, a UPS card or anything else StrataProx cannot look into. You look after it, and StrataProx helps: it leads you to the page of the maker, reminds you to look again, and warns you when something of this maker is used in attacks.',
      never: 'StrataProx cannot tell whether such a device is up to date. It never says so.',
      name: 'Name',
      maker: 'Maker',
      choose: 'Choose …',
      otherMaker: 'Another maker',
      makerName: 'Name of the maker',
      model: 'Model',
      version: 'Version of the firmware',
      versionRead: 'Your servers tell this version, and StrataProx keeps it current.',
      every: 'Remind me',
      each: { 30: 'every month', 90: 'every 3 months', 180: 'every 6 months', 365: 'every year' },
      save: 'Save',
      saved: 'Look now whether there is a newer version, then it counts from today.',
      betterUniFi:
        'For a gateway, a Cloud Key or an application of UniFi choose “UniFi” above: there StrataProx compares the version. This here is for switches and access points.',
      better: 'StrataProx can check this firewall itself: choose it above.',
      sameName: 'Another device has this name already.',
      page: (maker: string) => `Security page of ${maker}`,
      looked: (day: string, next: string) => `counted from ${day}, look again on ${next}`,
      due: (day: string) => `Look for new firmware: last looked at ${day}.`,
      done: 'I have looked',
      edit: 'Change',
      fromServers: 'as your servers tell',
      removeConfirm: (name: string) => `Take ${name} off the list?`,
      attacks: (n: number) =>
        `${n === 1 ? '1 vulnerability' : `${n} vulnerabilities`} of this maker newly used in attacks. See whether yours is affected:`,
      before: (n: number) => `Used in attacks before (${n})`,
      seen: 'Your servers know these already',
      seenText:
        'What they tell is filled in; a version they know stays current by itself, one they do not know you enter.',
      seenSwitch: (hosts: string) => `Switch, seen by ${hosts}`,
      seenBios: (n: number, hosts: string) =>
        `BIOS of ${n === 1 ? '1 server' : `${n} servers`}: ${hosts}`,
      biosName: (model: string) => `Firmware ${model}`,
      biosHint:
        'The management controller, such as iDRAC, iLO or IPMI, has a version of its own. Look for both.',
      take: 'Look after it',
      planned: (device: string) =>
        `${device}: in your design. Take it in if StrataProx should remind you of new firmware`,
    },
    firewall: {
      leavesIpFire:
        'StrataProx puts a key into the account of root on the firewall. All it can do is show the version. No program is installed there, and your rules and passwords stay out of reach.',
      ipfire: [
        'Switch on SSH: System → SSH Access. Allow the login with a public key, and for this setup also the one with a password. You can take the password away again afterwards.',
        'IPFire uses port 222 for SSH, so add it to the address: `192.0.2.1:222`.',
        'Let only the address of StrataProx reach SSH on the firewall, and never from the internet.',
      ],
      byHandText:
        'For a firewall where nobody signs in with a password: run the block there as root. It only adds the key.',
      unifi:
        'Choose what it is and enter its version, as UniFi shows it under Settings → Control Plane → Updates. StrataProx compares it every night with what Ubiquiti reports, and tells you when a newer version is out. It cannot notice an update, so enter the new version after each one. There is no lasting way in for StrataProx: UniFi can throw a key away at an update.',
      apps: 'Only UniFi OS was compared. Applications such as Network and Protect have versions of their own: enter them as well.',
      noList:
        'IPFire publishes no list of its vulnerabilities, and only a few are known elsewhere. What counts here is to have the newest Core Update.',
      newest: (version: string) => `A newer version is out: ${version}.`,
      staged: 'Ubiquiti hands it out step by step, so it can take some days until yours offers it.',
      removeIpFire: (name: string) =>
        `Remove ${name} from StrataProx only? The key stays on the firewall until you delete its line in /root/.ssh/authorized_keys, which ends with “strataprox-firewall”.`,
      leaves:
        'A key in an account of the firewall shows StrataProx its version, that of the FreeBSD below, and the list of its packages, and nothing else. No program is installed there, and your rules and passwords stay out of reach.',
      opnsense: [
        'Switch on SSH: System → Settings → Administration, under Secure Shell. Leave the login of root and the one with a password off.',
        'Create an account just for this: System → Access → Users. Tick “Scrambled Password”, so that nobody can sign in with one, choose the group `admins` and a login shell, as OPNsense lets nobody else use SSH.',
        'Put the line below into its field “Authorized Keys” and save.',
        'Let only the address of StrataProx reach SSH on the firewall, with a rule, and never from the internet.',
      ],
      pfsense: [
        'Switch on SSH: System → Advanced → Admin Access, under Secure Shell. Choose “Public Key Only”.',
        'Create an account just for this: System → User Manager. Give it a long random password and no group, put the line below into “Authorized SSH Keys”, and save.',
        'Open the account again and add the privilege “User - System: Shell account access”. It needs no other.',
        'Let only the address of StrataProx reach SSH on the firewall, with a rule, and never from the internet.',
      ],
      userHint: 'The account on the firewall that has the key.',
      again:
        'Put this line into the field for the keys of the account again, on the page of the firewall. Then read again.',
      removeConfirm: (name: string) =>
        `Remove ${name} from StrataProx? What was read is deleted. The key stays on the firewall until you delete the account there.`,
      update: {
        opnsense:
          'Install the update on the firewall itself: System → Firmware. The packages and the FreeBSD below are part of it.',
        pfsense: 'Install the update on the firewall itself: System → Update.',
        ipfire:
          'Install the update on the firewall itself: IPFire → Pakfire. Then restart it if it asks for that.',
        unifi: 'Install the update in UniFi: Settings → Control Plane → Updates.',
      },
      patches:
        'Netgate hands out many repairs before the next version: on the firewall, look for recommended ones under System → Patches (package `System_Patches`). StrataProx does not see which of them you have applied.',
      checkedReports:
        'The version was compared with the vulnerabilities that others have reported.',
      checked: 'The version was compared with the advisories of its maker.',
      noPackages:
        'Only the version is known, so nothing is said about its packages and the FreeBSD below.',
      noBase:
        'The FreeBSD below was not checked: Netgate builds it from the development version, and the advisories of FreeBSD name no versions for that.',
      quiet: (day: string) =>
        `The FreeBSD below was last named in an advisory of FreeBSD${day ? ` on ${day}` : ' long ago'}. What was found since concerns it all the same: move the firewall to a current version.`,
      elsewhere: (n: number) =>
        `${n} ${n === 1 ? 'package is an addition' : 'packages are additions'} for this firewall only, and there is no list for them:`,
    },
    nas: {
      leaves:
        'StrataProx puts a key into one account of the NAS. All it can do is show the version of the system and those of its apps. No program is installed there, and your data stay out of reach.',
      leavesTrueNas:
        'A key in one account of the NAS shows StrataProx the version of the system, and nothing else. No program is installed there, and your data stay out of reach. The apps of TrueNAS are containers: they are not checked.',
      needs: [
        'Switch on SSH. Synology: Control Panel → Terminal & SNMP. QNAP: Control Panel → Network & File Services → Telnet / SSH.',
        'Take an account of the administrators, as nobody else may use SSH there. On Synology it needs a home folder: Control Panel → User & Group → Advanced.',
        'SSH is a door of its own: with the firewall of the NAS, let only the address of StrataProx in.',
      ],
      truenas: [
        'Create an account just for this: Credentials → Users → Add. It needs no administrator rights, but a home folder on a pool and the shell `sh`.',
        'Put the line below into its field for the public SSH key.',
        'Switch on SSH: System → Services.',
      ],
      line: 'The key for this account',
      there: 'The key is there, connect',
      userHint: 'The account on the NAS that has the key.',
      byHandText:
        'For a NAS where nobody signs in with a password: run the block there, signed in with this account. It only adds the key.',
      hand: 'Look up the version on the page of the device and enter it. StrataProx compares it with new advisories every night. It cannot notice an update, so enter the new version after each one. Its apps or packages are not checked this way.',
      name: 'Name of the device',
      system: 'System',
      version: 'Version',
      example: (text: string) => `For example ${text}`,
      save: 'Compare it',
      renew: 'Enter a new version',
      entered: (at: string) => `version entered ${at}`,
      removeText: (name: string) =>
        `With the password, StrataProx also takes its key off ${name}. In both cases what was read is deleted here.`,
      removeConfirm: (name: string) =>
        `Remove ${name} from StrataProx only? The key stays in the account on the NAS until you delete its line, which ends with “strataprox-nas”.`,
      removeEntered: (name: string) => `Remove ${name} from StrataProx?`,
      checked: (apps: number) =>
        apps === 0
          ? 'The version of the system was compared with the advisories of its maker.'
          : `The versions of the system and of ${apps} ${apps === 1 ? 'app' : 'apps'} were compared with the advisories of the maker.`,
      minor: (n: number) =>
        `${n} more ${n === 1 ? 'is' : 'are'} without a fix, but of low risk as TrueNAS sees it.`,
      quiet: (day: string) =>
        day
          ? `Its maker last named this line of versions in an advisory on ${day}. What was found since can concern it all the same: move it to a current version.`
          : 'Its maker names this line of versions in no advisory. That does not make it safe: see whether it is still looked after.',
      noApps: 'Which apps are installed was not read, so nothing is said about them.',
      elsewhere: (n: number) =>
        n === 1
          ? '1 app is from another maker, and there is no list for it:'
          : `${n} apps are from other makers, and there is no list for them:`,
      update: {
        synology:
          'Install the update on the NAS itself: Control Panel → Update & Restore, and the apps in the Package Center.',
        qnap: 'Install the update on the NAS itself: Control Panel → Firmware Update, and the apps in the App Center.',
        truenas: 'Install the update on the NAS itself: System → Update.',
      },
    },
    guest: (id: number) => `VM ${id} of this cluster, read from the inside`,
    outdated:
      'The script there is from an older StrataProx. Set it up again; the nightly read goes on.',
    failed: 'the script did not finish.',
    data: 'the answer is not complete.',
    gone: 'A machine of this project is no longer connected.',
    forget: 'Take it off the list',
    removeText: (name: string) =>
      `With the password, StrataProx also takes its key and the script off ${name}. In both cases what was read is deleted here.`,
    removeBoth: 'Remove, also there',
    removeConfirm: (name: string) =>
      `Remove ${name} from StrataProx only? The key stays there until you run “sh /root/strataprox-machine.sh --remove” on the machine.`,
    others: (n: number) => `Connected, but not in this project (${n})`,
    othersText: 'StrataProx reads these machines too. Take one over, or remove it.',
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
    device:
      'Restart these services, or the whole machine. After an update of the libraries that is the simplest way.',
    container: (node: string) => `Restart these services, on ${node}:`,
    whole: (node: string) => `Restart the whole container, on ${node}:`,
  },
  cpu: {
    title: 'The processors',
    intro:
      'Vulnerabilities of the processor itself. An attacker in one guest could read what belongs to another one.',
    good: (n: number) =>
      `The kernel protects ${n === 1 ? 'the machine' : `all ${n} machines`} against all it knows.`,
    off: 'The protection is switched off (mitigations=off). That is faster, but only right where you trust every guest.',
    old: 'The updates of the processor are too old:',
    noMicrocode:
      'The package with the updates of the processor is not installed: `intel-microcode` or `amd64-microcode`, from the part “non-free-firmware” of Debian. The BIOS has some of them too, but often older ones.',
    help: 'What is open mostly needs an update of the processor (microcode), by the package or by a new BIOS, and then a restart. For very old processors there is none.',
  },
  ago: (day: string, n: number) => `${n} on ${day}`,
  save: 'Save as a table (CSV)',
  file: 'vulnerabilities',
  table: {
    yes: 'yes',
    columns: [
      'Machine',
      'ID',
      'Server',
      'Image',
      'System',
      'Package',
      'Installed',
      'What to do',
      'Fixed from',
      'Vulnerability',
      'CVE',
      'Used in attacks',
      'Attack likely (%)',
      'Found here on',
      'Accepted until',
      'Reason',
      'Link',
    ],
  },
  mailMore: (n: number) => `And ${n} more, on the page “Security”.`,
  accept: {
    button: 'Accept',
    label: (hole: string) => `Accept ${hole}`,
    reason: 'Why is it all right for now?',
    reasonHint: 'For example: the service is reachable from this server only.',
    days: 'Ask again in',
    forDays: (n: number) => (n === 365 ? 'a year' : `${n} days`),
    save: 'Accept it',
    cancel: 'Cancel',
    note: 'It then counts no more, on all machines with this package. It comes back by itself on that day.',
    noteWaiting: 'It also comes back as soon as there is a fix.',
    title: 'Accepted for now',
    intro: 'These are still open, but count no more until their day.',
    until: (day: string) => `until ${day}`,
    by: (who: string) => `by ${who}`,
    back: 'Count it again',
  },
  related: {
    title: 'What else the design check says about security',
    intro: 'Not vulnerabilities in software, but just as good a way in.',
    link: 'To the design check',
  },
  look: 'Advisories to read yourself, as no program can tell which versions they are about',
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
    vm: 'VMs nobody has allowed StrataProx to look into',
    vmSoon: 'VMs that are allowed: the next read will tell',
    vmSystem:
      'VMs with a system the guest agent does not help with, such as RHEL, AlmaLinux, SLES or Windows',
    vmAgent: 'VMs whose guest agent does not answer',
    vmRefused: 'VMs that did not hand out the list of their packages',
    container: 'Containers whose server was not read',
    system: 'Systems without a list so far',
    old: 'Systems that get no fixes any more',
    packages: 'Machines whose packages are not known',
    list: 'Machines whose list could not be fetched',
    image: 'Images with nothing but a program in them',
    database: 'Containers and images whose packages could not be read',
    release: 'NAS with a version its maker says nothing about',
    quiet: 'NAS and firewalls with a line of versions its maker names no more',
    noApps: 'The apps on these NAS',
    docker: 'Docker in these, as none of its containers could be read',
    firewallPackages:
      'Firewalls of which only the version is known: not their packages, nor the FreeBSD below',
    base: 'The FreeBSD below pfSense, as there is no list for it',
    unifi:
      'The applications on these UniFi devices, such as Network and Protect, unless you entered them as well',
    noList: 'Most of IPFire, as it publishes no list of its vulnerabilities',
    byHand: 'Devices you look after yourselves, because StrataProx cannot look into them',
    devices: 'Devices of your design that are not connected here',
    devicesText:
      'Connect the backup server, Linux machines and NAS under Operation → Connections. There you can also enter switches, UPSs and the like: StrataProx cannot look into them, but reminds you and warns you.',
    appsOther: (n: number) =>
      `${n} ${n === 1 ? 'container' : 'containers'} on the other machines that neither Docker nor Podman of root knows, such as those of Kubernetes or of another user`,
    elsewhere: 'Some packages from elsewhere in these',
    unread: 'Servers that could not be read',
    late: 'Left out, because the read took too long',
    cut: 'Only partly read: the list of packages is not complete',
    noAdvisories: 'Packages of Proxmox here: its advisories could not be fetched so far',
    off: 'Off at the time of the read',
    appsLeft: (n: number) => `${n} more containers of Docker: only 300 are read on each server`,
    always: 'In general',
    alwaysText:
      'Programs that were not installed as a package, web applications, firmware of devices, and mistakes in the configuration. New vulnerabilities are in no list until somebody reports them.',
  },
};

/** The page on which VMs move here from VMware or Hyper-V (engine/moves.ts). */
export const moves = {
  title: 'Move VMs here',
  rail: 'Move VMs here',
  intro:
    'From VMware or Hyper-V, one by one: which VM when, with its own commands, what is special about it, and what is done.',
  from: 'Where do they come from?',
  sources: { vmware: 'VMware', hyperv: 'Hyper-V' },
  /** The whole way at the top of the page. */
  guide: {
    title: 'Your way, step by step',
    trust: `- **Nothing is lost on the old platform.** It is copied, not moved: each old VM stays there, switched off, until you delete it yourself.
- **You can go back at any time,** for each VM on its own. The commands for it stand with the VM.
- **You begin with one VM that nobody misses.** Only when it runs well do the others follow.`,
    trustTitle: 'What you can rely on',
    stages: {
      list: 'Get the list',
      connect: 'Open the way',
      networks: 'Match networks',
      evenings: 'Plan evenings',
      test: 'Move one to test',
      rest: 'Move the others',
      last: 'Switch the old off',
    },
    now: {
      list: [
        'Next: get the list of your VMs',
        'Then StrataProx knows names, sizes and networks, and you type nothing.',
      ],
      connect: [
        'Next: let Proxmox VE reach the old platform',
        'You do this once. Nothing changes for your users.',
      ],
      networks: ['Next: say which old network is which new one', 'Once for all VMs in it.'],
      evenings: [
        'Next: choose who moves when',
        'StrataProx suggests it: small ones first, and those that belong together on the same evening.',
      ],
      test: [
        'Next: move the first VM, as a test',
        'Take your time with it. After it you know every step, and how long it takes.',
      ],
      rest: [
        'Next: move the others, evening by evening',
        'Each VM has the same steps as the test.',
      ],
      last: [
        'Next: switch the old platform off',
        'All VMs have moved and somebody has said that they work. Leave the old ones for two more weeks.',
      ],
    },
    over: ['Done: everything has moved', 'The old platform is switched off. Well done.'],
    connected: 'Done, the way is open',
    switchedOff: 'Done, it is switched off',
    undo: 'Not done after all',
  },
  /** StrataProx gets the list itself. */
  fetch: {
    title: 'StrataProx gets it',
    byHand: 'By hand',
    how: 'How do you want to get it?',
    intro: {
      vmware:
        'Enter your vCenter, or an ESXi host. A user who may only read is enough. StrataProx asks for the list, changes nothing, and forgets the password right after.',
      hyperv:
        'Enter one Hyper-V host; with a failover cluster it asks all hosts. The SSH server of Windows has to run there. StrataProx only reads, and forgets the password right after.',
    },
    ssh: `The SSH server of Windows is off unless somebody has switched it on. On the Hyper-V host, in PowerShell as administrator:`,
    sshTitle: 'Is the SSH server of Windows on?',
    sshAfter: 'Do you not want that? Then take the way “By hand”: it needs nothing on the host.',
    address: { vmware: 'vCenter or ESXi host', hyperv: 'Hyper-V host' },
    look: 'Connect',
    looking: 'Connecting …',
    compare: {
      vmware:
        'This certificate was made by the server itself, so nobody else vouches for it. Compare its fingerprint (SHA-256) once: your browser shows it when you open the same address and click the warning next to it, under the details of the certificate.',
      hyperv: 'Compare this fingerprint once. On the Hyper-V host, this shows it:',
    },
    trusted: 'The certificate is valid.',
    user: {
      vmware: 'User, such as reader@vsphere.local',
      hyperv: 'User, an administrator of the host',
    },
    password: 'Password',
    read: 'It is the same: read the list',
    readTrusted: 'Read the list',
    reading: 'Reading the list …',
    failed: 'The host was reached, but this came instead of a list:',
    noAnswer: {
      vmware:
        'Nothing answers there. Is the address right, and can StrataProx reach it on port 443?',
      hyperv:
        'No SSH server answers there. Switch it on as shown above, or take the way “By hand”.',
    },
    wrong: 'User or password are not right, or this user may not read.',
    onlyAdmin: 'An administrator of StrataProx can also have it fetched directly.',
  },
  progress: (over: number, all: number, confirmed: number) =>
    `${over} of ${all} have moved, ${confirmed} of them confirmed`,
  back: (n: number) => (n === 1 ? '1 went back' : `${n} went back`),
  list: {
    title: 'Which VMs?',
    text: 'Get the list from the old platform, then you type nothing. It stays in this project and is never in a shared link.',
    steps: {
      vmware: `1. On your computer, open PowerShell. If PowerCLI is missing: \`Install-Module VMware.PowerCLI -Scope CurrentUser\`
2. Connect to your vCenter: \`Connect-VIServer vcenter.example.lan\`
3. Copy the command below, paste it and press Enter. It only reads.
4. Load the file \`vms.csv\` here. It is in the folder PowerShell stands in; \`explorer .\` opens it.`,
      hyperv: `1. On one Hyper-V host, right-click Start and open “Terminal (Administrator)” or “PowerShell (Administrator)”.
2. Copy the command below, paste it and press Enter. It only reads; with a failover cluster it asks all hosts.
3. Load the file \`vms.csv\` here. It is in the folder PowerShell stands in; \`explorer .\` opens it.`,
    },
    rvtools: 'Do you have RVTools? Its sheet “vInfo”, saved as CSV, works too.',
    load: 'Load the list (CSV)',
    drop: 'Drop vms.csv here, or choose it',
    again: 'Load a newer list',
    againText: 'What you decided for a VM stays, by its name.',
    empty: 'Fill it in by hand',
    emptyText: 'An empty table for Excel; load it here afterwards.',
    add: 'Add one VM',
    bad: 'There is no column with names in this file. The first line has to say what the columns are, for example “Name”.',
    read: (n: number, skipped: number) =>
      `${n} ${n === 1 ? 'VM' : 'VMs'} read${skipped ? `, ${skipped} ${skipped === 1 ? 'line' : 'lines'} without a name left out` : ''}.`,
    save: 'Save as a table',
  },
  evenings: {
    title: 'Which one when?',
    text: 'First one small VM that nobody misses. Then from small to large, those that depend on each other together. Domain controllers at the end.',
    hours: 'Hours per evening',
    suggest: 'Suggest the evenings',
    suggestAgain: 'Suggest them again',
    none: 'Not planned yet',
    n: (n: number) => `Evening ${n}`,
    test: 'the test',
    sum: (time: string) => `${time} in all`,
    tooLong: 'This is more than you have. Move something to another evening.',
  },
  down: (time: string) => `down for about ${time}`,
  range: (from: string, to: string) => `${from} to ${to}`,
  networks: {
    title: 'Which network is which?',
    text: 'On the left as the old platform calls it, on the right the one of this design. It counts for every VM in it.',
    open: 'choose …',
    vms: (n: number) => (n === 1 ? '1 VM' : `${n} VMs`),
  },
  min: (n: number) => `${n} min`,
  h: (n: string) => `${n} h`,
  state: 'State',
  day: 'Day',
  who: 'Confirmed by',
  note: 'Note',
  states: {
    planned: 'to do',
    moved: 'moved, not confirmed',
    confirmed: 'confirmed',
    back: 'back on the old platform',
  },
  actions: {
    open: 'Begin',
    goOn: (n: number, all: number) => `Go on (${n} of ${all} done)`,
    close: 'Close',
    moved: 'It has moved',
    confirmed: 'It works',
    back: 'It has to go back',
    again: 'Try it again',
    remove: 'Not part of the move',
    removeConfirm: (name: string) => `Take ${name} off the list? Nothing happens to the VM.`,
  },
  confirmText: 'Who uses it and says that it works?',
  fields: {
    name: 'Name',
    evening: 'Evening',
    network: 'Network here',
    os: 'System',
    osHint: 'For example “Windows Server 2022” or “Debian 12”.',
    disksHint: 'One number per disk, for example “80 500”.',
    numbers: 'Numbers only, with a space between them.',
    networkHint: (old: string) => (old ? `It was in “${old}”.` : 'Like a port group.'),
    networkFirst: 'the first one',
    keepMac: 'Keep its MAC address',
    usb: 'A USB device hangs on it',
    dc: 'A domain controller',
    dependsOn: 'Depends on',
    vmid: 'Number in Proxmox VE',
    edit: 'Details',
    firmware: 'Firmware',
    firmwares: { none: 'not known', bios: 'BIOS (generation 1)', uefi: 'UEFI (generation 2)' },
    disks: 'Disks (GB)',
  },
  hints: {
    dc: {
      short: 'domain controller',
      text: `**Do not move it.** Microsoft advises against copying a domain controller, and two copies damage the directory. Build a new one instead:
1. Create a new Windows Server VM here, and let it join the domain as a domain controller.
2. Check that both agree: \`dcdiag\` and \`repadmin /replsummary\` show no errors.
3. Hand the roles over to the new one (FSMO), then demote the old one.
4. Keep one domain controller that does not run on this cluster, and enter it as a DNS server of the Proxmox VE servers.`,
    },
    tpm: {
      short: 'virtual TPM',
      text: 'The content of the TPM does not come along. Have the BitLocker recovery key ready, and pause the encryption before: `Suspend-BitLocker -MountPoint C: -RebootCount 0`. Here it gets a new, empty TPM.',
    },
    usb: {
      short: 'USB device',
      text: 'A dongle plugged into a server binds the VM to that server: it cannot move, and HA must stay off. A USB device server in the network, or a licence without a dongle, avoids that. Put it in under Hardware → Add → USB device.',
    },
    oldWindows: {
      short: 'old Windows',
      text: 'Before Server 2016, the installer on the newest driver CD may not run. The drivers are still on it: install them by hand in the Device Manager, or take an older CD. Without drivers it runs on IDE and the network card “Intel E1000”, only slower. It gets no security updates any more: give it a network of its own.',
    },
    mac: { short: 'fixed MAC address', text: 'It is kept: the command below has it.' },
    snapshots: {
      short: 'snapshots',
      text: 'Delete them on the old platform first and wait until they are merged. Otherwise the import is very slow, or the disk lacks the newest data.',
    },
    large: {
      short: 'large',
      text: 'It stands still for long. Take a weekend, or copy the data beforehand: a new VM here, the files with `robocopy /MIR` or `rsync` while the old one runs, and on the evening only what has changed.',
    },
    exchange: {
      short: 'Exchange',
      text: 'Stop its services properly before you shut it down, and start it only here again: mail that came in on one side is missing on the other. A new server with moved mailboxes is the calmer way.',
    },
    sql: {
      short: 'database',
      text: 'Shut it down cleanly, with no user on it. Make a backup of the database itself as well, right before: it is the quickest way back.',
    },
    network: {
      short: 'network open',
      text: 'Choose above, under “Which network is which?”, or below for this VM alone.',
    },
    system: {
      short: 'system open',
      text: 'Enter below which system runs in it: Windows needs more steps than Linux.',
    },
    size: { short: 'size open', text: 'Without its size there is no time.' },
  },
  how: {
    where: 'Where do I type this?',
    whereText: (host: string) =>
      `1. Open the web interface of a Proxmox VE server${host ? `: https://${host}:8006` : ''}
2. Sign in as \`root\`.
3. Click a server on the left, then “Shell” (or use SSH).
4. Paste the command, press Enter, and wait until the line with \`root@…\` comes back.
Any server of the cluster will do. Do everything for one VM on the same server.`,
    /** Where a step is done. */
    places: {
      vmware: 'in VMware',
      hyperv: 'on the Hyper-V host, in PowerShell as administrator',
      vm: 'in the VM itself',
      web: 'in the web interface of Proxmox VE',
      shell: 'on a Proxmox VE server, in its shell',
    },
    see: 'You should see:',
    next: (step: string) => `Done. Next: ${step}`,
    end: 'Done, this VM is finished',
    undo: 'Do this step again',
    steps: {
      prepare: 'Prepare it',
      off: { vmware: 'Shut the old one down', hyperv: 'Shut the old one down and export it' },
      make: 'Bring it here and start it',
      look: 'Look whether it is well',
      finish: 'Finish it',
      virtio: 'Make Windows faster',
    },
    details: 'Details of this VM',
    detailsText: 'From the list. Change them where they are not right: the commands below follow.',
    prepare: {
      vmware: (windows: boolean) => `Best a day before. The VM goes on running.
- **Backup:** make a last one. Together with the old VM, it is your way back.
- **Snapshots:** delete them in VMware, and wait until that is over.
- **Addresses:** write down IP address, mask, gateway and DNS. Leave them as they are in the VM.
${windows ? '- **Drivers:** install `virtio-win-guest-tools.exe` from the CD “virtio-win” now, while Windows still runs. They do no harm on the old platform.\n' : ''}- **VMware Tools:** remove them at the very end, right before you shut the VM down. Later it is hard, and without them it may lose its network.`,
      hyperv: (windows: boolean) => `Best a day before. The VM goes on running.
- **Backup:** make a last one. Together with the old VM, it is your way back.
- **Checkpoints:** delete them in Hyper-V, and wait until they are merged.
- **Addresses:** write down IP address, mask, gateway and DNS. Leave them as they are in the VM.
- **Replica:** if Hyper-V copies this VM to another host, end that first.${windows ? '\n- **Drivers:** install `virtio-win-guest-tools.exe` from the CD “virtio-win” now, while Windows still runs. They do no harm on the old platform.' : ''}`,
    },
    off: {
      vmware: `From now on the VM stands still.
1. Make sure that nobody works on it any more.
2. Shut it down **from the inside:** in Windows with Start, in Linux with \`poweroff\`. Do not use “Power off” in VMware.
3. Wait until VMware shows it as “Powered off”. “Suspended” is not enough.`,
      hyperv: `From now on the VM stands still.
1. Make sure that nobody works on it any more.
2. In a failover cluster: remove its role in the Failover Cluster Manager first, so that no other host starts it. The VM itself stays.
3. Run these three commands, one after the other.`,
    },
    ways: {
      label: 'How do you want to do it?',
      web: 'By clicking',
      shell: 'With commands',
      windows:
        'With Windows, take “By clicking”: there you can tick what makes sure that it starts. With the commands it may stop with a blue screen.',
    },
    clicks: (o: {
      id: string;
      name: string;
      storage: string;
      bridge: string;
      vlan: string;
      windows: boolean;
      mac: boolean;
    }) =>
      `1. On the left, below a server, click the storage \`esxi1\`. Its VMs appear.
2. Click \`${o.name}\`, then “Import” at the top.
3. On the tab “General” enter: VM \`${o.id}\`, Default Storage \`${o.storage}\`, Default Bridge \`${o.bridge}\`. Leave “Live Import” off.
${o.vlan ? `4. On the tab “Advanced”, under “Network Interfaces”, enter \`${o.vlan}\` as “VLAN Tag”.\n` : ''}${o.windows ? '5. On the tab “Advanced”, tick “Prepare for VirtIO-SCSI”. Then Windows starts for sure.\n' : ''}${o.mac ? '6. On the tab “Advanced”, “Unique MAC addresses” must not be ticked: this VM keeps its own.\n' : ''}7. Is there a warning that the VM is running? Then stop, and shut it down first.
8. Click “Import”, and wait for “TASK OK” in the window that opens.
9. Click the new VM \`${o.id}\` on the left, then “Start”.`,
    paste: {
      vmware: 'Paste the line you got here',
      vmwareHint: 'Then the next command is complete.',
      vmwareBad: 'In this line there is no path that ends with .vmx.',
      hyperv: (n: number, all: number) =>
        all === 1 ? 'Name of the disk' : n === 1 ? 'Disk 1, the one with the system' : `Disk ${n}`,
      hypervHint: 'Copy it from the line above. Then the commands below are complete.',
      hypervBad: 'The name has to end with .vhdx or .vhd.',
      open: 'Fill in the field above first: this command still has a gap (<…>).',
    },
    parts: {
      stop: [
        'Shuts the VM down, as if somebody did it inside.',
        'Nothing. The line comes back when it is off.',
      ],
      export: [
        'Copies the VM to `D:\\export`. The original stays where it is.',
        'A bar that runs to the end. Large disks take long.',
      ],
      files: [
        'Shows its disks in the copy.',
        'One file `.vhdx` for each disk. Is there an `.avhdx`? Then a checkpoint is left: delete it in Hyper-V, wait, delete the copy, and export again.',
      ],
      find: [
        'Finds the VM on the old platform.',
        'A line that begins with `esxi1:` and has `.vmx` in it. Nothing at all? Then the VM is on another ESXi host, or has another name there.',
      ],
      import: [
        'Copies the VM here. The original stays as it is.',
        'A count that goes up to 100 %, and no “error”.',
      ],
      see: ['Shows the disks as Proxmox VE sees them.', 'The same names as on the Hyper-V host.'],
      create: ['Makes an empty VM with the same firmware, and your network.', 'No “error”.'],
      disks: [
        'Copies each disk into it. The export stays as it is.',
        '“successfully imported disk”, once for each disk.',
      ],
      start: ['Starts it.', 'No “error”. On the left, the VM gets a green sign.'],
    } satisfies Record<string, [string, string]>,
    look: (
      address: string,
    ) => `1. Click the VM on the left, then “Console”. After a while it shows the login.
2. Sign in, and give it its network settings again${address ? `: \`${address}\`` : ''}, with mask, gateway and DNS. The network card is a new one, so they are empty. When Windows says that a missing adapter still has this address, answer “Yes”.
3. Let somebody who uses it work with it for a moment.
4. Look whether it is part of a backup job: Datacenter → Backup.`,
    lookWrong: 'Something is wrong? What helps',
    finishText:
      'From now on it starts by itself after a restart of the server and tells its state to Proxmox VE. With high availability, it moves to another server when one fails.',
    finishAgent: (windows: boolean): string =>
      windows
        ? 'The guest agent it needs came with the drivers.'
        : 'In the VM, install the guest agent as well: `apt install qemu-guest-agent`, or with the package manager of your Linux.',
    virtioText:
      'Windows runs from a slow kind of disk now, so that it starts for sure. First give it a small second disk, so that Windows loads the fast driver.',
    virtioThen: `Now look **in Windows,** in the Device Manager: is there a new disk, without a yellow sign?
- **Yes:** go on with the commands below. They restart Windows.
- **No:** install \`virtio-win-guest-tools.exe\` from the CD “virtio-win”, and look again.`,
    virtioAfter:
      'Windows does not start afterwards? “It does not work after the move” at the bottom shows how it does again.',
    goBack: 'The way back',
    goBackIntro:
      'You can always go back. What was changed here since the move does not go along: copy it over first.',
    goBackText: {
      vmware: `1. Switch the VM off here, with the commands below.
2. **Never run it on both sides:** wait until it is off here.
3. Start the old one in VMware.
4. No network there? VMware Tools are missing: install them again in its menu, which needs no network.
5. If it does not start at all, bring back the last backup.`,
      hyperv: `1. Switch the VM off here, with the commands below.
2. **Never run it on both sides:** wait until it is off here.
3. Start the old one in Hyper-V. It still has its address.
4. If it does not start at all, bring back the last backup.`,
    },
    dc: 'This one is built anew, so there are no commands to copy it.',
  },
  help: {
    title: 'It does not work after the move',
    text: 'What happens most, and what helps. The old VM is still there, so take your time.',
    items: {
      boot: {
        title: 'Blue screen INACCESSIBLE_BOOT_DEVICE, or it does not find its disk',
        steps: [
          'Windows has no driver for the new kind of disk. Shut the VM down.',
          'Hardware: click the system disk, Detach. Then double-click “Unused disk” and add it as SATA; if that fails too, as IDE.',
          'Options → Boot order: put this disk first. Start it: now it runs.',
          'For the fast way: add a second disk of 1 GB as SCSI, with the controller “VirtIO SCSI single”. Windows finds it; install the driver from the CD “virtio-win” (vioscsi).',
          'Shut down, remove the small disk, detach the system disk and add it as SCSI. Check the boot order again.',
        ],
      },
      network: {
        title: 'It runs, but has no network',
        steps: [
          'Hardware → Network device: is it the right bridge or VNet, and the right VLAN? Compare it with its line on this page.',
          'Windows shows no network card at all: the driver is missing. Install `virtio-win-guest-tools.exe` from the CD “virtio-win”.',
          'The card is new, so its settings are empty: enter address, gateway and DNS again. When Windows says that a missing adapter has the address, answer Yes.',
          'Linux: the card has another name now. Look with `ip a`, and change the name in `/etc/netplan` or `/etc/network/interfaces`.',
          'Still nothing: does DHCP or a firewall know the old MAC address? Then enter the old one at the network device.',
        ],
      },
      uefi: {
        title: 'It ends in “UEFI Shell” or finds nothing to boot',
        steps: [
          'The VM was made with the other firmware: generation 1 and BIOS need SeaBIOS, generation 2 and UEFI need OVMF. Options → BIOS.',
          'With OVMF: press Esc at the start → Boot Maintenance Manager → Boot Options → Add → the disk → EFI → choose its file, for example `EFI\\Microsoft\\Boot\\bootmgfw.efi`.',
        ],
      },
      slow: {
        title: 'It is slow',
        steps: [
          'Its disk still hangs on IDE or SATA: “Make Windows faster” at the VM shows the way to VirtIO.',
          'Is it still being copied (live import)? The task at the bottom shows how far it is.',
          'Hardware → Processors → Type: the one that StrataProx names under VMs & containers.',
        ],
      },
      activation: {
        title: 'Windows wants to be activated',
        steps: [
          'The hardware is new to it. With a key for volume licences: `slmgr /ato`. Licences from the maker of the old server (OEM) may not move along.',
        ],
      },
      time: {
        title: 'The clock is wrong, or nobody can sign in to the domain',
        steps: [
          'Members of a domain take the time from it: `w32tm /resync`. A domain controller needs its own source of time, not the server it runs on.',
        ],
      },
    },
  },
  first: 'Once, before the first one',
  last: 'When all of them have moved',
  lastOpen: (n: number) =>
    n === 1
      ? '1 VM is still to do or not confirmed.'
      : `${n} VMs are still to do or not confirmed.`,
  none: 'No VMs on the list yet.',
  movedHere: (from: string) =>
    `This VM came from ${from}. As long as the old one is still there, switched off, it can go back.`,
  toPage: 'Plan the move VM by VM',
  card: {
    title: 'Move VMs from VMware or Hyper-V',
    text: 'Which one when, with its own commands, and what is done.',
  },
  left: (n: number) => (n === 1 ? '1 VM is still to move' : `${n} VMs are still to move`),
};

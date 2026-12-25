/** The page on which VMs move here from VMware or Hyper-V (engine/moves.ts). */
export const moves = {
  title: 'Move VMs here',
  rail: 'Move VMs here',
  intro:
    'From VMware or Hyper-V, one by one: which VM when, with its own commands, what is special about it, and what is done.',
  from: 'Where do they come from?',
  sources: { vmware: 'VMware', hyperv: 'Hyper-V' },
  progress: (over: number, all: number, confirmed: number) =>
    `${over} of ${all} have moved, ${confirmed} of them confirmed`,
  back: (n: number) => (n === 1 ? '1 went back' : `${n} went back`),
  list: {
    title: 'Which VMs?',
    text: 'Get the list from the old platform, then you type nothing. It stays in this project and is never in a shared link.',
    where: {
      vmware:
        'In PowerCLI, connected to your vCenter (Connect-VIServer). It only reads, and writes vms.csv. The sheet “vInfo” of RVTools, saved as CSV, works too.',
      hyperv:
        'In PowerShell as administrator, on one Hyper-V host; with a failover cluster it asks all of them. It only reads, and writes vms.csv.',
    },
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
    open: 'How to move it',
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
      text: 'Do not move it: Microsoft advises against exporting or copying a domain controller, and two copies damage the directory. Build a new one here, let it join, check with `dcdiag` and `repadmin /replsummary`, hand it the roles, then demote the old one. Keep one that does not run on this cluster, and enter it as a DNS server of the Proxmox VE servers.',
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
      `On one of the Proxmox VE servers, as root: open the web interface${host ? ` (https://${host}:8006)` : ''}, sign in as root, click a server on the left, then “Shell”. Or with SSH. It can be any server of the cluster; do all of it on the same one.`,
    prepare: 'Prepare it',
    prepareText: {
      vmware:
        'Make a last backup: together with the switched-off VM it is your way back. Write its addresses down, but leave them in it. Then remove VMware Tools, which is hard to do later.',
      hyperv:
        'Make a last backup: together with the switched-off VM it is your way back. Write its addresses down, but leave them in it.',
    },
    windows:
      'On Windows, install the drivers now, while it still runs: `virtio-win-guest-tools.exe` from the CD “virtio-win”. They do no harm on the old platform.',
    off: {
      vmware: 'Shut it down in VMware.',
      hyperv: 'Shut it down and export it, on the Hyper-V host',
    },
    create: 'Make it here',
    createText: {
      vmware: 'Look up the path with the first line, put it into the second.',
      hyperv: 'Put in the names of the disks, as the first line shows them; the system disk first.',
    },
    gui: 'Or by hand: click the storage “esxi1” below a server, then the VM, then Import. Choose this storage and this network:',
    guiWindows:
      'With Windows, take this way: in the import window, tick “Prepare for VirtIO-SCSI” on the tab “Advanced”. Then it starts from a SATA disk, for which every Windows has the driver.',
    look: 'Look whether it is well',
    looks: [
      'It starts, and its console shows the login.',
      'Give it its address again. When Windows says that another adapter has it, which is no longer there, answer Yes.',
      'Its users can work with it.',
      'It is in the next backup.',
    ],
    finish: 'When it is well',
    finishText:
      'Starts by itself from now on, tells its state to Proxmox VE, and moves to another server when one fails.',
    virtio: 'Make Windows faster',
    virtioText:
      'It runs from a slow disk so that it starts for sure. Give it a small second disk first, so that Windows loads the fast driver.',
    virtioThen:
      'Look in the Device Manager of Windows: is there a new disk, without a warning sign? Only then change over. If Windows does not start afterwards, “It does not work after the move” shows the way back.',
    goBack: 'The way back',
    goBackText: {
      vmware:
        'Switch it off here first. **Never run it on both sides.** Then start the old one in VMware. If it has no network, VMware Tools are missing: install them again in its menu, which needs no network. If it does not start at all, bring the last backup back. What was changed here since the move is lost: copy it over first.',
      hyperv:
        'Switch it off here first. **Never run it on both sides.** Then start the old one in Hyper-V; it still has its address. What was changed here since the move is lost: copy it over first.',
    },
  },
  help: {
    title: 'It does not work after the move',
    text: 'What happens most, and what helps.',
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

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "guests" (src/engine/guestGuide.ts and the page "VMs & containers"). */
export const guests = {
  title: 'VMs & containers',
  duringChange: (name: string) =>
    `“${name}” is open: RAM, cores, disks and networks are those it wants. What runs where, how full it is and the backups are as last read.`,
  intro:
    'The VMs and containers of this project: choose one, or plan a new one. The guide beside it helps with the settings.',
  /** What planning a guest leads to, as this StrataProx can or cannot create it. */
  way: {
    title: 'Plan it here first, then put it on the servers',
    later:
      'A new guest is only in this project at first. It counts for the size of the cluster and is in the documentation. It can be created once the servers are set up.',
    app: 'A new guest is only in this project at first. On its page, StrataProx then creates it on a server: it shows every command, and you agree. It changes the settings of guests that are there only where you press a button for it, such as their start order.',
    commands:
      'A new guest is only in this project at first. Its page has the finished commands that create it, for you to run on a server. Nothing on the servers changes from here.',
    allow:
      'StrataProx can create guests itself too, once it is allowed to set up servers: switch on its deploy mode where it is installed.',
  },
  withoutVnet: 'without a VNet',
  rail: {
    below: (n: number) => (n === 1 ? '1 more below' : `${n} more below`),
    guests: 'Guests',
    all: 'All guests',
    search: 'Find a guest …',
    clear: 'Clear the search',
    found: (n: number, all: number) => `${n} of ${all} guests`,
    nothing: 'No guest matches.',
    drafts: 'Drafts',
    warning: 'Warning',
    note: 'Note',
    guide: 'Guide',
    state: {
      running: (node: string) => `Runs on ${node}`,
      stopped: (node: string) => `Off, on ${node}`,
      different: 'Differs from the project',
    },
  },
  docs: 'Docs',
  decide: {
    title: 'VM or container?',
    question: 'What does the new guest need? Tick everything that applies.',
    needs: {
      windows: {
        label: 'Windows, BSD or an appliance',
        why: 'Containers run Linux only, on the kernel of the host.',
      },
      docker: {
        label: 'Docker, Podman or Kubernetes',
        why: 'Proxmox recommends running them inside a VM: better isolation, and no surprises when the host is updated.',
      },
      liveMigration: {
        label: 'Moves to another server without interruption',
        why: 'A running container cannot be live-migrated; it is restarted on the other server.',
      },
      untrusted: {
        label: 'Used by strangers or reachable from the internet',
        why: 'A VM has a kernel of its own, so a break-in stays inside it.',
      },
      kernel: {
        label: 'Kernel modules or a kernel of its own',
        why: 'A container shares the kernel of the host and cannot load modules.',
      },
      light: {
        label: 'One small Linux service',
        why: 'A container starts in seconds and needs little memory and disk.',
      },
      shareGpu: {
        label: 'Shares a graphics card with other guests',
        why: 'Several containers can use the same card at once. A VM takes the whole card for itself (except cards that can be split, such as vGPU or SR-IOV).',
      },
    },
    vm: 'Use a VM',
    container: 'Use a container',
    noNeed:
      'Nothing ticked: a VM is the safe choice. It can do everything; a container saves memory for small Linux services.',
    against:
      'These needs pull apart. Better make two guests: the part that needs the graphics card in a container, the rest in a VM.',
  },
  guide: {
    vm: {
      title: 'Virtual machines',
      intro:
        'These settings matter for every VM. The commands of a guest’s own page already contain them.',
      agent: {
        title: 'Install the QEMU guest agent',
        text: 'Switch it on in the VM’s options and install `qemu-guest-agent` inside the VM. Proxmox VE then shows the IP address, shuts the VM down cleanly and freezes the file system for a consistent backup.',
      },
      virtio: {
        title: 'VirtIO for disks and network',
        text: 'Disk on `SCSI` with the controller `VirtIO SCSI single` and `IO thread`, network card `VirtIO`. Linux has the drivers built in. Keep the disk cache at its default, “No cache”.',
      },
      cpu: {
        title: (type: string) => `CPU type: ${type}`,
        reason: {
          single:
            'With one server there is no live migration, so the VM can use every feature of the CPU.',
          nested:
            'Your plan uses nested virtualization, which needs the real CPU. Live migration then only works between servers with the same CPU.',
          same: (model: string) =>
            `All servers have the same CPU (${model}), so live migration works with it. If you add a server with another CPU, change the type to x86-64-v2-AES or x86-64-v3 first.`,
          cluster:
            'Live migration needs a CPU type that every server has. If all servers are Intel Haswell, AMD EPYC or newer, x86-64-v3 is faster. Choose “host” only if all servers have the same CPU.',
        },
      },
      memory: {
        title: 'Memory: plan for a server failure',
        text: 'Give a VM what it needs, not what it might need one day. Leave ballooning on: it also shows how much the VM really uses. For databases, set minimum and maximum to the same value.',
      },
      discard: {
        title: 'Give back deleted space (discard)',
        thin: (storage: string) =>
          `${storage} only stores what is used. With “Discard”, space deleted inside the VM becomes free again on the storage. Linux does this weekly with fstrim.timer.`,
        thick: (storage: string) =>
          `${storage} reserves the full size of every disk, so “Discard” brings nothing here. Create disks in the size you need; growing one later is easy, shrinking is not.`,
      },
      cloudInit: {
        title: 'Templates instead of installing again',
        text: 'For Linux, use the ready-made cloud image of the distribution with Cloud-Init: user, SSH key and IP address are set when you clone it. A new VM then takes a minute.',
      },
      backup: {
        title: 'Backups',
        pbs: 'A job over all guests also takes a new one from its first night on. Look in Datacenter → Backup whether yours does. To leave out a single disk, untick “Backup” on it. Test a restore now and then.',
        other:
          'Make sure the new guest is part of a backup job. A snapshot does not replace a backup.',
      },
      start: {
        title: 'Start at boot, in the right order',
        text: 'Switch on “Start at boot” and give DNS, domain controllers and databases a lower order number than the services that need them. VMs under HA ignore the order: HA starts them.',
      },
    },
    windows: {
      title: 'Windows VMs',
      intro: 'Windows brings no VirtIO drivers and has requirements of its own.',
      firmware: {
        title: 'UEFI and machine type q35',
        text: 'Choose `OVMF (UEFI)` and an EFI disk with pre-enrolled keys. Windows 11 requires it, and it is right for Windows Server too.',
      },
      tpm: {
        title: 'TPM 2.0',
        text: 'Add a TPM state disk with version 2.0. Windows 11 requires it. With BitLocker, keep the recovery key outside the VM.',
      },
      drivers: {
        title: 'Drivers during the installation',
        text: 'Attach the `virtio-win` ISO as a second CD drive. The installer shows no disk at first: choose “Load driver” and the folder `vioscsi`, then `NetKVM` for the network card.',
      },
      tools: {
        title: 'Guest tools afterwards',
        text: 'Run `virtio-win-guest-tools.exe` from the same CD. It installs the remaining drivers and the QEMU guest agent.',
      },
      secureBoot: {
        title: 'Secure Boot certificates',
        text: 'Microsoft’s certificates from 2011 expired in June 2026. New EFI disks on an up-to-date Proxmox VE contain the new ones. For older VMs, choose Hardware → EFI disk → Disk Action → Enroll Updated Certificates. With BitLocker, suspend its protection first.',
      },
    },
    container: {
      title: 'Containers (LXC)',
      intro: 'A container is a small Linux system that shares the kernel of the host.',
      unprivileged: {
        title: 'Always unprivileged',
        text: 'This is the default: root in the container is an ordinary user on the host. Changing it later means a backup and a restore, so start right. Leave “Nesting” on; current distributions need it for systemd.',
      },
      docker: {
        title: 'Docker belongs in a VM',
        text: 'It often runs in a container, but an update of the host can break it. Use one VM for all your Docker services instead.',
      },
      limits: {
        title: 'Set limits',
        text: 'A container uses the memory and cores of the host directly. Memory is a hard limit: above it, processes are killed. Cores and memory can be changed while it runs.',
      },
      swap: {
        title: 'Swap belongs to the server',
        text: 'A container has no swap of its own: the value says how much of the server’s swap it may use. Together the containers should not be allowed more than there is, or one can take it from all the others. With 0 a container stays out of it: if its memory runs out, something in it is stopped, and nothing elsewhere.',
      },
      media: {
        title: 'Plex, Jellyfin and other media servers',
        text: 'Put the folder for transcoding on a disk of its own; in `/tmp` or `/dev/shm` the files can take up the container’s RAM. Large files that are read and written also fill the RAM as a cache, and Linux may move programs to swap for it. Enough RAM and a swap of 0 prevent that.',
      },
      mounts: {
        title: 'Data: mount point or folder of the host',
        text: 'A mount point on a storage is the normal way: it can be included in backups and moves with the container. A bind mount shows a folder of the host in the container: good for data shared by several containers, but it is never in the container’s backup, and the container can have no snapshots.',
      },
      permissions: {
        title: '“Permission denied” on a shared folder',
        text: 'User 1000 in an unprivileged container is user 101000 on the host. Give the folder to that user: `chown -R 101000:101000 /mnt/bindmounts/media`. Do not make the container privileged for this.',
      },
      nas: {
        title: 'A NAS share in a container',
        text: 'An unprivileged container cannot mount NFS or SMB itself. Mount the share on the host, then pass the folder on with a bind mount: `pct set 200 --mp0 /mnt/bindmounts/media,mp=/mnt/media,shared=1,replicate=0`. In a cluster, `shared=1` allows moving the container, and `replicate=0` keeps a replication job from failing. Every server the container may run on needs the same mount.',
      },
      nested: {
        title: 'Datasets of the share are empty in the container',
        text: 'A mount point passes on one file system only. If the share contains more of them, such as the child datasets of a TrueNAS share, there are two ways. A few fixed datasets: one mount point each (`mp0`, `mp1`, …), so Proxmox VE still shows and checks them. Many or changing ones: a single `lxc.mount.entry` with `rbind` in the container’s configuration. The commands of each guest use the right one.',
      },
      migration: {
        title: 'Moving means a restart',
        text: 'A container is shut down, moved and started again, which takes seconds. If a service must not be interrupted, put it in a VM.',
      },
      updates: {
        title: 'Updates are up to you',
        text: 'The template is only the starting point. Update each container like any Linux system: `pct exec <CTID> -- apt-get update`, then `apt-get full-upgrade`.',
      },
    },
    mistakes: {
      title: 'Typical mistakes',
      intro: 'What causes trouble most often.',
      snapshot: {
        title: 'Keeping snapshots as a backup',
        text: 'A snapshot is on the same storage as the disk. If the storage is lost, both are gone. Delete snapshots a few days after an update; old ones slow down some storages.',
      },
      privileged: {
        title: 'Privileged containers “because it works”',
        text: 'Root in it is root on the host if someone breaks out. Solve permissions with the right owner of the folder, and devices with device passthrough.',
      },
      emulated: {
        title: 'IDE disks and E1000 network cards',
        text: 'They are emulated, slow and cost CPU time. Often a leftover of an imported VM: install the VirtIO drivers, then switch over.',
      },
      agentOff: {
        title: 'Agent switched on, but not installed',
        text: 'Proxmox VE then waits for an answer on every shutdown and backup. Install it in the VM or switch the option off.',
      },
      hostApps: {
        title: 'Installing services on the host itself',
        text: 'They get in the way of updates, are in no backup and do not move to another server. Use a small container.',
      },
      bindBackup: {
        title: 'Forgetting the data next to the container',
        text: 'Bind mounts and mount points without “Backup” are missing in the backup. Check each mount point, and back up shared folders separately.',
      },
    },
  },
  devices: {
    title: 'Devices of the host',
    question: 'Which guest gets the graphics card, the USB stick or a folder?',
    intro:
      'A card is either shared by the host with several containers, or given to one VM as a whole. Both at once is not possible.',
    effect: 'What it means',
    commands: 'Commands',
    kinds: {
      igpu: {
        title: 'Intel or AMD graphics, shared with containers',
        text: 'For video transcoding (Jellyfin, Plex, Frigate). The driver stays on the host, and any number of containers can use the card at once. In the container, install only the VA-API driver and check with `vainfo`: on Debian and Ubuntu that is `intel-media-va-driver` for Intel and `mesa-va-drivers` for AMD. The file `renderD128` is for computing and video, and enough for most programs. `card1` is the same card for putting out a picture; only some programs ask for it.',
        effect:
          'The container runs on every server that has such a card under the same name. It is moved with a restart, as always.',
      },
      nvidia: {
        title: 'NVIDIA card, shared with containers',
        text: 'For AI models and transcoding. Install the NVIDIA driver on the host, and the same version in the container without its kernel module (`--no-kernel-module`).',
        effect:
          'After every driver update on the host, the containers need the same version. The device files must exist before the container starts.',
      },
      pci: {
        title: 'The whole card for one VM',
        text: 'For Windows with 3D, games, or full separation. The host and all other guests lose the card. Needs IOMMU in the BIOS, machine type q35 and UEFI.',
        effect:
          'With a mapping, the VM can start on another server with the same kind of card, also by HA. It cannot move there while running. The exception: some NVIDIA cards with a recent driver, if the mapping is marked `live-migration-capable`. Proxmox calls that experimental.',
      },
      usb: {
        title: 'USB stick, such as Zigbee or Z-Wave',
        text: 'In a VM, pass it on by its ID, in a cluster through a mapping. In a container, pass on its device file; the name can change when you replug it. A Coral USB stick changes its ID when it starts, so pass on the USB port instead.',
        effect:
          'No live migration. With a mapping, a VM can start on another server that has the same kind of stick. A Zigbee network stays with its own stick, though: for HA, use a coordinator on the network instead.',
      },
    },
    mapping: {
      title: 'Resource mappings: one name on every server',
      text: 'A mapping gives a device or folder one name in the whole cluster and records what it is on each server. The VM uses the name, so it can be shut down and started on another server, and HA picks the right device there. You find them under Datacenter → Resource Mappings. They work for VMs, not for containers.',
      live: 'A mapping alone does not make live migration possible: a running VM with a device or folder of the host stays on its server.',
    },
    vmFolder: {
      title: 'Shared folder for a VM (virtiofs)',
      text: 'Shows a folder of the host in a VM, without a network share. From Proxmox VE 8.4, always through a directory mapping. In Linux, mount it with `mount -t virtiofs media /mnt/media`. Windows needs WinFsp and the VirtIO-FS service from the guest tools.',
      effect:
        'No live migration, no snapshots and no hibernation while the folder is attached. The VM can start on another server, but the mapping does not copy the files: the folder must have the same contents there, for example from a NAS. Its files are not in the VM’s backup. If the VM must move while running, mount an NFS or SMB share inside it instead.',
    },
    containerFolder: {
      title: 'Shared folder for a container (bind mount)',
      text: 'Shows a folder of the host in one or more containers, such as a NAS share mounted on the host. The normal way is a mount point: the web interface shows it, and `shared=1` tells Proxmox VE that the folder exists on every server.',
      effect:
        'The container can move to every server that has the folder mounted. `shared=1` does not mount it there. The files are not in the container’s backup.',
      nested:
        'If further file systems are mounted below the folder, such as the datasets of a TrueNAS share, a mount point leaves them empty. This entry in the container’s configuration includes them. Proxmox VE does not show or check it:',
    },
    examples:
      'The commands use VM 100 and container 200 as examples. The page of each guest has its own commands.',
  },
  builder: {
    ownTemplate:
      'Log in as your template provides for, and set the name and address inside the VM.',
    image: {
      title: 'Made of',
      template: (id: number, name: string, node: string) => `Template ${id} · ${name} (${node})`,
      there: (id: number, node: string) =>
        `Its template is there already: ${id} on ${node}. The VM is a full copy of it.`,
      first: (id: number) =>
        `The commands first make template ${id} from the maker’s own cloud image and check its checksum. Later VMs reuse it.`,
      unknown: 'Read the servers, and the commands leave out the template when it is there.',
      noCloudInit:
        'This template has no Cloud-Init drive: set the user, key and address inside the VM.',
      gone: 'No server has this template any more, as last read.',
    },
    /** What a new container is made of. */
    system: {
      title: 'Operating system',
      newest: (name: string) => `${name} (newest)`,
      offered: 'Templates of Proxmox VE',
      own: 'Templates on your servers',
      file: (name: string, storage: string) => `${name} (${storage})`,
      download: 'The newest template is downloaded from Proxmox when the container is created.',
      there: (nodes: string) => `Its template is on ${nodes}.`,
      gone: 'No server has this template any more, as last read.',
      until: (month: string) => `Free security updates until ${month}.`,
    },
    which: {
      title: 'Which one',
      byHand: 'Look it up by hand',
      mapping: 'mapping',
      nodes: (nodes: string) => `on ${nodes}`,
      hint: 'A mapping is used as it is. For another device, the commands create one, so the VM finds it on every server that has it.',
      hintContainer: 'A container gets the device file directly.',
      none: 'No server has such a device, as last read.',
      unread:
        'Read the servers again with the current collector, and you can choose from their devices here.',
    },
    /** What a container may do with a shared graphics card. */
    share: {
      card: 'Pass on the card file too',
      cardHint:
        '`renderD128` is enough for video and computing. `card1` is the same card for putting out a picture; turn this on when a program asks for it.',
      access: 'Who may use it in the container',
      group: 'Only its group',
      groupText: 'As `gid=…` of the group `render`. The user of the program must be in this group.',
      all: 'Everybody',
      allText: 'As `mode=0666`. Works for every user, but also for every program in the container.',
    },
    /** The devices a guest has on its server. */
    real: {
      title: 'As in Proxmox VE',
      line: 'Device',
      path: 'Path or mapping',
      permission: 'Permission',
      everyone: 'everybody in the container',
      group: (gid: number) => `only group ${gid} in the container`,
      user: (uid: number) => `only user ${uid} in the container`,
      root: 'only root in the container',
      readOnly: 'read only',
      again: 'Read the servers again to see the permissions as well.',
    },
    graphicsDriver: {
      intel:
        'For video, install the driver and test it: on Debian and Ubuntu apt install intel-media-va-driver vainfo, then vainfo.',
      amd: 'For video, install the driver and test it: on Debian and Ubuntu apt install mesa-va-drivers vainfo, then vainfo.',
      igpu: 'For video, install the driver of the card (intel-media-va-driver or mesa-va-drivers on Debian and Ubuntu) and test it with vainfo.',
    },
    settings: 'Settings',
    extras: 'Devices and shared folders',
    kind: 'Kind of guest',
    intro:
      'Run the commands on one of the servers to create the guest. Then read the servers under “All guests”, and the app shows here what to run after a change.',
    notYet: 'The servers are not set up yet. Plan the guest now and create it once they run.',
    toPlan: 'To the deployment plan',
    showAnyway: 'Show anyway',
    onlyHere: 'saved in this browser only, for now',
    autosave: 'all changes saved',
    discard: 'Discard changes',
    discardHint: 'Back to how the guest was when you opened it',
    copy: 'Copy',
    remove: 'Remove',
    notKnown: 'Not known',
    adoptedText:
      'Choose the kind, storage and network, and fill in the rest. Until then, the documentation shows these details as not known.',
    adoptedDone: 'Details are complete',
    draftLive:
      'The servers have a guest with the ID of this draft. If it is this one, it is no longer a draft.',
    draftDone: 'No longer a draft',
    idFixed: 'Proxmox VE cannot change the ID of an existing guest.',
    idInvalid: 'Enter a number from 100 to 999999999',
    idTaken: (id: number, name: string) => `${name} already has the ID ${id}`,
    kinds: {
      linux: { label: 'Linux VM', description: 'From an installation ISO.' },
      cloud: {
        label: 'Linux VM from a template',
        description: 'Debian, Ubuntu or your own template, ready in a minute.',
      },
      windows: { label: 'Windows VM', description: 'Windows 11 or Server 2022 and newer.' },
      container: {
        label: 'Container',
        description: 'Small Linux system, such as Debian or Alpine.',
      },
    },
    fields: {
      id: 'Number (ID)',
      name: 'Name',
      purpose: 'Purpose',
      pool: 'Pool',
      poolHint: 'Optional: for permissions or backup jobs of a group.',
      cores: 'Cores',
      memory: 'Memory (GB)',
      swap: 'Swap (MB)',
      swapHint: 'How much of the server’s swap it may use. 0 = none: then it needs enough RAM.',
      disk: 'Disk (GB)',
      storage: 'Storage',
      network: 'Network',
      address: 'IP address',
      addressHint: 'With prefix, e.g. 10.10.100.20/24. Empty = DHCP.',
      addressNote:
        'With prefix, e.g. 10.10.100.20/24. For the list and the documentation: you set it inside the guest.',
      gateway: 'Gateway',
      device: 'Device of the host',
      folderHost: 'Folder on the host',
      folderGuest: 'Folder in the guest',
      folderNested: 'Further file systems are mounted below it (e.g. TrueNAS datasets)',
      draft: 'Draft',
      draftHint:
        'Only an idea or planned for later: not in the totals, the documentation or the comparison. Its ID, name and IP address stay reserved.',
      networkPlanned: 'planned, not on the servers yet',
      networkFirst: 'The network of this guest is not on the servers yet',
      networkFirstText:
        'It is part of a change that is still open. Finish that first, or choose another network.',
      networkFirstGo: 'To the change',
      untold: 'The server did not say how it is set there.',
      onboot: 'Start at boot',
      ha: 'Restart on another server if one fails (HA)',
    },
    disks: {
      title: 'Further disks',
      add: 'Add disk',
      name: (n: number) => `Disk ${n}`,
      remove: (n: number) => `Remove disk ${n}`,
      path: 'Folder in the container',
      backup: 'Include in backups',
    },
    nets: {
      title: 'Further network cards',
      hint: 'Only the first card has a gateway.',
      add: 'Add network card',
      name: (n: number) => `Network card ${n}`,
      remove: (n: number) => `Remove network card ${n}`,
    },
    folders: {
      mapped: 'Mappings on the servers:',
      title: 'Shared folders',
      hint: 'Folders of the host that the guest sees too, such as a mounted NAS share.',
      add: 'Add folder',
      remove: (path: string) => `Remove ${path}`,
    },
    device: {
      none: 'None',
      intel: 'Intel graphics',
      amd: 'AMD graphics',
      igpu: 'Intel/AMD graphics',
      nvidia: 'NVIDIA',
      pci: 'Card, e.g. a GPU',
      usb: 'USB device',
    },
    mountLinux: (tag: string, path: string) =>
      `Mount the folder: mkdir -p ${path} && mount -t virtiofs ${tag} ${path}. To keep it after a restart, add this line to /etc/fstab: ${tag} ${path} virtiofs rw,relatime 0 0`,
    checkFolder: (paths: string) =>
      `Check that everything is there: ls ${paths}. If access is denied, see “Permission denied” under Containers.`,
    mountWindows:
      'For the folder, install WinFsp and start the service “VirtIO-FS Service”. The folder then appears as a drive.',
    severalWindows: (tags: string) =>
      `For several folders, install WinFsp and leave the service “VirtIO-FS Service” stopped: it shows only one. Start one instance per folder with the WinFsp launcher instead, as the virtio-win documentation describes. The mount tags are: ${tags}.`,
    formatDisks: (count: number) =>
      `Set up the ${count === 1 ? 'further disk' : `${count} further disks`}: create a partition and a file system, then mount ${count === 1 ? 'it' : 'them'}.`,
    setNets: 'Set the addresses of the further network cards, without a second gateway.',
    commands: 'Commands',
    afterTitle: 'Then, inside the guest',
    /** In a new container, by its system. */
    afterContainer: {
      update: (command: string) => `Update the system: ${command}.`,
      updateOther: 'Update the system with its package manager.',
      key: 'You can log in by SSH as root with your key. Create a user of your own for daily work.',
      noKey: 'Create a user of your own and add your SSH key; root has no password.',
      noSsh: (enter: string) =>
        `This system usually comes without an SSH server. Open a shell with ${enter} on its server, and install one if you need it.`,
    },
    after: {
      linux: [
        'Install the system from the console in the web interface.',
        'Run apt install qemu-guest-agent (or the same package of your distribution), then shut the VM down and start it again.',
        'Remove the ISO from the CD drive.',
      ],
      cloud: [
        'Log in by SSH as the user admin with your key.',
        'Run sudo apt install qemu-guest-agent, then shut the VM down and start it again.',
      ],
      windows: [
        'In the installer choose “Load driver”: vioscsi for the disk, NetKVM for the network card.',
        'Afterwards run virtio-win-guest-tools.exe from the CD with the drivers.',
        'Remove both ISOs, install updates and activate Windows.',
      ],
    },
    warnings: {
      iommuOff: (nodes: string) =>
        `The IOMMU is off on ${nodes}, so no card can be passed on there. Switch it on in the BIOS (VT-d or AMD-Vi) and restart the server.`,
      deviceGone: 'No server has this device any more, as last read. Choose another one.',
      deviceFew: (nodes: string) =>
        `This device is only in: ${nodes}. Create the guest there; it cannot start on the other servers.`,
      deviceHa: (nodes: string) =>
        `This device is only in: ${nodes}. HA cannot start the guest on the other servers: limit it to these with a node affinity rule (Datacenter → HA), or switch HA off here.`,
      templateSize: (gb: number) =>
        `The disk of the template has ${gb} GB; a smaller one is not possible. Enter at least this size.`,
      mountPoint:
        'The files in shared folders are not in the container’s backup, and the container can have no snapshots.',
      entry:
        'Proxmox VE does not know a mount with further file systems below it: the web interface does not show it, nothing checks it before a move, and its files are not in the backup. What is mounted after the container started may be missing in it; then restart the container.',
      mountEverywhere:
        'Mount the folders on every server the container may run on, under the same paths. Proxmox VE does not do that for you.',
      noGateway: 'Without a gateway the guest reaches only its own network, not the internet.',
      pciVm:
        'No live migration: shut the VM down to move it. Through the mapping it can start on every server that has such a card, also by HA. Only some NVIDIA cards can move while running (experimental).',
      usbVm:
        'No live migration: shut the VM down to move it. Through the mapping it can start on every server that has such a stick, also by HA.',
      folderCluster:
        'No live migration and no snapshots while a folder is attached. The VM can start on another server if its folders have the same contents there, for example from a NAS.',
      folderSingle: 'No snapshots and no hibernation while a folder is attached.',
      deviceContainer:
        'The container only starts on servers that have this device under the same name.',
      haLocal: (storage: string) =>
        `${storage} exists on each server separately. If a server fails, the guest’s disk is lost with it, so HA cannot restart it elsewhere. Choose a shared storage.`,
      haReplication:
        'With ZFS replication, HA starts the guest with the last copy. Set up a replication job for it, or it cannot start on another server.',
      windowsSize: 'Windows 11 requires at least 4 GB of memory and a 64 GB disk.',
      iommu:
        'Passthrough is not switched on in this plan. Switch it on under “Hardware & licences”, so the server script prepares the servers.',
    },
  },
  create: {
    title: 'Create the guest',
    intro:
      'StrataProx checks the server, shows what it would run, and creates the guest once you agree. A guest that is there is neither changed nor removed by this.',
    byHand: 'Or by hand: the commands',
    missing: 'Still missing',
    server: 'On which server',
    lacks: {
      template: 'does not have the template',
      iso: 'does not have the ISO',
      device: 'does not have the device',
    },
    address: 'Its address',
    password: 'Root password',
    passwordHint: 'Used to sign in now and kept nowhere: neither here nor on the server.',
    keysOnly:
      'This server takes no passwords over SSH, as last read. Use the commands below on it instead.',
    check: 'Check and show',
    changedKey: 'The server shows another fingerprint than before',
    changedText:
      'Go on only if it was installed again in the meantime. Otherwise someone may be in between.',
    compare: 'Compare it with what the server’s own console shows:',
    trust: 'It is the same: go on',
    cancel: 'Cancel',
    other: (name: string) => `StrataProx is working on ${name} at the moment. One at a time.`,
    running: {
      preview: (host: string) => `Checking ${host} …`,
      create: (name: string, host: string) =>
        `Creating ${name} on ${host}. You can leave this page: it goes on.`,
      read: 'Created. Now the servers are read, so the project knows it …',
    },
    ready: 'Everything is ready. Nothing has been changed yet.',
    now: (host: string) => `Create it on ${host} now`,
    again: 'Check again',
    changed: 'The guest or the server was changed after the preview. Check again.',
    result: {
      blocked: 'It cannot be created like this. Solve what is marked, then check again.',
      failed: 'It stopped at an error. What was done and what is left is shown here.',
      lost: 'The connection broke, but the server goes on by itself. Read the servers in a few minutes to see the guest.',
      password:
        'The server did not let root in with this password. It may be wrong, or the server takes keys only; then use the commands below.',
      noAnswer: 'The server does not answer, or it shows another host key now.',
    },
    output: 'Full output',
    done: (name: string, host: string) => `${name} was created on ${host}`,
    unread: 'The servers could not be read afterwards. Read them under “All guests”.',
    iso: {
      title: 'Installation ISO',
      drivers: 'CD with the VirtIO drivers',
      none: 'Not chosen yet',
      on: (nodes: string) => `on ${nodes}`,
      hint: 'Missing? In Proxmox VE: storage → ISO Images → Download from URL, then read the servers again.',
      noServers: 'The ISO is chosen once the servers run and have been read.',
      driversByHand:
        'The file virtio-win.iso from the Fedora project, where it lies: e.g. local:iso/virtio-win.iso',
      byHand: 'Or type where it is',
      byHandHint:
        'Storage, `:iso/` and the name of the file, e.g. local:iso/windows-server-2025.iso',
      driversHint:
        'The file virtio-win.iso from the Fedora project: https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso',
      unread:
        'No server has told yet which ISO files there are. Put the file on one: in Proxmox VE click a server, then its storage “local” → ISO Images → Upload or Download from URL. Then read the servers again, and choose it here.',
    },
    key: {
      title: 'Your public SSH key',
      hint: 'Lets you log in to new VMs from a template and to containers. It counts for all guests of the project. The comment behind the key is not kept.',
    },
  },
  status: {
    name: {
      gone: 'Deleted there?',
      different: 'Differs',
      incomplete: 'Details missing',
      unread: 'Not read yet',
      planned: 'Planned',
      draft: 'Draft',
      matches: 'Matches',
    },
    /** The button that leads on. */
    next: {
      gone: 'Decide',
      different: 'Compare',
      incomplete: 'Complete',
      unread: 'Read servers',
      planned: 'Create',
      draft: 'Plan it',
    },
    /** Its server is being replaced, and what there is of it is on the old disks. */
    onOldDisks: (host: string) =>
      `On no server now. What there is of it is on the old disks of ${host}: keep them. A step of the open change brings it back. Do not create it anew.`,
    onNoServer: (host: string) =>
      `On no server now: it was taken off ${host}. Its disks are on a storage that is still there. A step of the open change brings it back. Do not create it anew.`,
    onOldDisksGo: 'To the change',
    onNoServerName: 'On no server now',
    text: {
      different: 'The project and the server do not say the same. Which one is right?',
      unread: 'It should be on the servers, but not all of them have been read since.',
      draft: 'Only an idea: it does not count until you plan it.',
      matches: 'As last read, the server has what the project says.',
      matchesNoNet:
        'As last read, the server has what the project says. Which network it uses was not read.',
    },
    planned: {
      later: 'Only in this project so far. It can be created once the servers are set up.',
      app: 'Only in this project so far. StrataProx creates it on a server when you agree to its commands.',
      commands: 'Only in this project so far. Run the commands below on a server to create it.',
    },
    create: { app: 'Create it now', commands: 'Show the commands' },
    on: (node: string, running: boolean) => `${node}, ${running ? 'running' : 'off'}`,
    changeServer: (host: string) => `Show the command (on ${host})`,
    diskMoved: 'Its disk is moved',
    takeValues: 'Take over its values',
    inChange: (name: string) =>
      `Changed in “${name}”: the server does not have it yet. The commands for it are below.`,
    goneTitle: (n: number) =>
      n === 1
        ? 'This guest is no longer on the servers'
        : `${n} guests are no longer on the servers`,
    goneText:
      'An earlier read found it, the last one did not. Deleted there, or to be created again? It does not count until you decide.',
    removeGone: 'Remove from the project',
    planAgain: 'Plan it again',
    removeAll: 'Remove all from the project',
    planAllAgain: 'Plan all again',
    removeAllConfirm: (n: number) => `Remove these ${n} guests from the project?`,
  },
  tips: {
    title: (n: number) => `Tips for this guest (${n})`,
    intro: 'Only what matters for this kind of guest and its settings.',
    all: 'Whole guide',
    guideIntro: 'VM or container, the right settings, devices of the host, and typical mistakes.',
  },
  hardware: {
    title: 'Devices of the servers',
    intro:
      'Cards, USB devices and shared folders that guests can use, as last read. A mapping gives a device one name in the whole cluster.',
    name: 'Device',
    nodes: 'Servers',
    mapping: 'Mapping',
    guests: 'Used by',
    none: 'No server has a device for guests.',
    kind: {
      gpu: 'Graphics card',
      accelerator: 'Accelerator',
      media: 'Audio or video',
      network: 'Network card',
      storage: 'Disk controller',
      usb: 'USB controller',
      console: 'Screen of the server',
      other: 'Card',
      usbDevice: 'USB device',
      folder: 'Folder',
    },
  },
  usage: {
    sizing: {
      title: 'What they really use',
      text: 'From the figures Proxmox VE recorded in the last month, with room above the highest value.',
      fits: (n: number) => `All ${n} guests have about what they need.`,
      free: (gb: string, cores: number) =>
        `${[gb === '0' ? '' : `${gb} GB of RAM`, cores === 0 ? '' : `${cores} cores`].filter(Boolean).join(' and ')} could be free for others.`,
      large: (n: number) =>
        n === 1 ? '1 guest has more than it uses' : `${n} guests have more than they use`,
      small: (n: number) => (n === 1 ? '1 guest needs more' : `${n} guests need more`),
      ram: (has: string, enough: string) => `${has} → ${enough} GB`,
      cpu: (has: number, enough: number) => `${has} → ${enough} cores`,
      note: 'A month end or a yearly job may not be in it. Change one guest at a time; most need a restart for it.',
      more: (n: number) => `and ${n} more`,
    },
    title: 'Do the guests fit?',
    planning:
      'The servers are still planned, so this counts every guest of the list. Drafts do not count.',
    running: (date: string) =>
      `Guests that run on the servers, as of ${date}, and those you plan to add.`,
    unread:
      'The guests on the servers have not been read yet, so this counts every guest of the list.',
    ram: 'RAM',
    cpu: 'CPU',
    disk: 'Main storage',
    of: (used: string, total: string) => `${used} of ${total}`,
    oneDown: 'with one server down',
    downNow: (hosts: string) => `without ${hosts}, which is off now`,
    diskFree: (tb: string) => `${tb} left`,
    diskOf: (tb: string) => `${tb} in all; the rest is the reserve for failures and growth`,
    realComes: (tb: string, now: string) =>
      `${tb} more planned; the disks of those that are there can grow to ${now}`,
    noRoom: (names: string) =>
      `Fit nowhere as it is now: ${names}. The page of each says what is missing.`,
    realFull: (id: string, percent: number) => `${id} is ${percent} % full, as last read`,
    realLimit: (percent: number) => `up to ${percent} % the data of a failed disk still fits`,
    vcpus: (n: number) => `${n} ${n === 1 ? 'vCPU' : 'vCPUs'}`,
    good: 'Fits',
    tight: 'Tight',
    full: 'Does not fit',
    tooFull: 'Too full for a failure',
    overloaded: 'Overloaded',
    perCore: (n: number) => `at ${n} per core`,
    notCounted: 'The design does not count with these guests yet.',
    noHardware: 'Enter CPU and RAM of the servers to see whether the guests fit.',
    toHardware: 'Enter hardware',
    off: (count: number, cores: number, ram: string) =>
      `${count} ${count === 1 ? 'guest is' : 'guests are'} switched off and not counted: ${cores} vCPUs and ${ram} RAM more if you start ${count === 1 ? 'it' : 'them'}.`,
    own: (cores: number, ram: string) =>
      `The design counts with your own number: ${cores} vCPUs and ${ram} RAM.`,
    useGuests: 'Use the guests',
  },
  /** The operating system of a guest that is on the servers. */
  os: {
    title: 'Operating system',
    unknown: 'Not known',
    from: {
      guest: 'As the guest itself said at the last read.',
      project: 'As chosen in this project. The guest was off or gave no answer at the last read.',
      type: 'Only the kind set in Proxmox VE is known.',
    },
    howContainer: 'StrataProx sees the exact system when the container runs at the next read.',
    howVm:
      'StrataProx sees the exact system when the VM runs at the next read and the guest agent is installed in it.',
    old: 'Read the servers again with the current collector to see the exact system.',
    until: (month: string) => `Free security updates until ${month}.`,
    linked: (id: number, name: string) =>
      `Linked clone of template ${id}${name ? ` (${name})` : ''}: it needs that template, so do not delete it.`,
  },
  /** Why the memory of a guest ran out (engine/memoryCause.ts). */
  memory: {
    title: 'Why its memory ran out',
    top: 'Who used most at that moment',
    help: 'What helps',
    used: (process: string, used: string, limit: string) =>
      `${process} used ${used} of the ${limit} GB that were allowed.`,
    filledPrograms: (programs: string, files: string) =>
      `The memory was full of programs (${programs} GB), not of files in RAM (${files} GB).`,
    filledFiles: (programs: string, files: string) =>
      `Files in RAM took much of it: ${files} GB, beside ${programs} GB of programs.`,
    pattern: (from: string, to: string) =>
      `It always came close between ${from} and ${to}, on different days.`,
    tips: {
      server:
        'The whole server was full, so this guest may have done nothing wrong. Give the guests less RAM together, or move one to another server.',
      inside:
        'Something inside has a limit of its own, such as a Docker container. `docker stats --no-stream` shows these limits; raise that one, not the RAM of the whole guest.',
      files:
        'Files in `/tmp` and `/dev/shm` are kept in RAM. `df -h /tmp /dev/shm` in the guest shows how much; let the program put them on a disk instead.',
      alone: (process: string) =>
        `${process} alone used a large part. More RAM may only delay that: find out what it was working on, and look for an update of it.`,
      sum: 'No single program was the cause, but all together. Give it more RAM, or move one of the services to a guest of its own.',
      job: 'A job probably runs at that time, such as a backup, a scan or maintenance. Move it, or spread several jobs over the night.',
      plex: 'Plex also uses its transcoder for work in the background. In its settings, look under “Scheduled Tasks” at the hours and at “Perform extensive media analysis”, and under “Library” at “Generate video preview thumbnails”. Switch off one at a time to find the cause.',
      jellyfin:
        'Jellyfin uses ffmpeg for work in the background too. In its dashboard under “Scheduled Tasks”, look at “Generate Trickplay Images”, “Extract Chapter Images” and “Media Segment Scan”. Switch off one at a time to find the cause.',
      ffmpeg:
        'ffmpeg is started by another program, such as Jellyfin, Emby or Frigate. Look there which job ran at that time.',
      noSwap:
        'Leave its swap at 0: that way only something in this guest stopped, and the swap of the server stayed free.',
    },
  },
  /** All guests side by side. */
  now: {
    title: 'How it is now',
    runsOn: 'Runs on',
    was: { running: 'was on', off: 'was off' },
    readAt: (at: string) => `As read on ${at}`,
    doubt: (at: string) =>
      `So it was on ${at}. How it is now is not known: the servers were not read since.`,
    running: 'is on',
    off: 'is off',
    cpu: 'CPU',
    cores: (n: number) => (n === 1 ? '1 core' : `${n} cores`),
    ram: 'RAM',
    gb: (n: string) => `${n} GB`,
    peak: (percent: number) => `at most ${percent} % in a month`,
    peakUnknown: 'load not read',
    backup: 'Last backup',
    sound: 'checked, sound',
    unchecked: 'not checked yet',
    damaged: 'damaged',
    none: 'There is no backup',
    toBackup: 'Backups, and make one now',
    tested: 'Restore tested',
    inJob: 'in a job; its backups were not read',
    onboot: 'Starts with its server',
    ha: 'Restarts elsewhere (HA)',
    yes: 'yes',
    no: 'no',
    unknown: 'not known',
  },
  table: {
    emptyWhy: (columns: string, read: boolean, connected: boolean) =>
      read
        ? `Empty, because the servers did not tell it: ${columns}. ${connected ? 'The connection still reads with an older script.' : 'Read them again with the current script.'}`
        : `Empty, because the servers were not read yet: ${columns}.`,
    emptyPlanned: (columns: string) =>
      `Empty, as these guests are only planned and on no server yet: ${columns}.`,
    emptyRenew: 'Set the connection up again',
    emptyRead: 'Read the servers',
    open: 'All details in a table',
    title: 'Compare the guests',
    intro:
      'Everything known about each guest, side by side. Click a column to sort by it, and a name to open the guest: there you change it, and see what that means for the server.',
    show: 'Columns',
    views: {
      overview: 'Overview',
      resources: 'Resources',
      network: 'Network',
      protection: 'Protection',
      all: 'Everything',
    },
    power: { label: 'On or off', all: 'On and off', on: 'Only running', off: 'Only switched off' },
    csv: 'Save as CSV',
    legend: 'Yellow: worth a look. Dotted: point at it for more.',
    col: {
      id: 'ID',
      name: 'Name',
      status: 'State',
      kind: 'Kind',
      system: 'System',
      updates: 'Updates until',
      node: 'Server',
      power: 'On',
      cores: 'Cores',
      cpuPeak: 'CPU peak',
      memory: 'RAM (GB)',
      ramPeak: 'RAM peak',
      swap: 'Swap (MB)',
      swapUsed: 'Swap used (GB)',
      killed: 'Killed',
      disk: 'Disk (GB)',
      storage: 'Storage',
      network: 'Network',
      address: 'IP address',
      gateway: 'Gateway',
      backup: 'Backup job',
      lastBackup: 'Newest backup',
      backups: 'Backups',
      backupSize: 'Backup size (GB)',
      snapshots: 'Snapshots',
      onboot: 'Starts at boot',
      ha: 'HA',
      agent: 'Guest agent',
      cpuType: 'CPU type',
      device: 'Device',
      folders: 'Shared folders',
      pool: 'Pool',
      tags: 'Tags',
      purpose: 'Purpose',
      notes: 'Warnings',
    },
    cell: {
      beforeDedup: 'Size of the newest backup, before deduplication',
      yes: 'yes',
      no: 'no',
      none: 'none',
      partly: 'partly',
      running: 'running',
      off: 'off',
      on: 'on',
      answers: 'answers',
      silent: 'no answer',
      cores: 'cores',
      onServer: (value: string) => `On the server: ${value}`,
      ofHas: (peak: string, has: string) => `At most ${peak} of ${has} in the last month`,
      inStorage: (storage: string) => `In ${storage}`,
      damaged: (storage: string) => `Damaged, in ${storage}`,
      oldest: (date: string) => `The oldest from ${date}`,
    },
  },
  list: {
    title: 'Guests of this project',
    createVm: 'Plan a VM',
    createContainer: 'Plan a container',
    intro: (tag: string) =>
      `All VMs and containers saved in the project. The commands give every guest the tag “${tag}”, so you find it in the Proxmox VE interface too.`,
    col: {
      id: 'ID',
      name: 'Name',
      status: 'State',
      cores: 'Cores',
      memory: 'RAM (GB)',
      disk: 'Disk (GB)',
      next: 'Next step, copy, delete',
    },
    search: 'Search name, ID, system, address, purpose …',
    filterStatus: 'State',
    filterKind: 'Kind',
    allStates: 'All states',
    allKinds: 'VMs and containers',
    onlyVms: 'VMs only',
    onlyContainers: 'Containers only',
    shown: (n: number, all: number) => `${n} of ${all} guests.`,
    showAll: 'Show all',
    removed: (name: string) => `${name} was removed from the project.`,
    bringBack: 'Bring it back',
    coming: (n: number) =>
      `${n} more ${n === 1 ? 'VM is' : 'VMs are'} on the list of those that still move here. They count in the sums.`,
    toMoves: 'To the list',
    empty: 'No guests yet. Plan the first one above, or take over existing ones below.',
    system: {
      linux: 'Linux VM',
      cloud: 'Linux VM',
      windows: 'Windows VM',
      container: 'Container',
      vm: 'VM',
    },
    size: (cores: number, memory: string, disk: string) =>
      `${cores} ${cores === 1 ? 'core' : 'cores'} · ${memory} GB memory · ${disk} GB disk`,
    total: (count: number) => `${count} ${count === 1 ? 'guest' : 'guests'}`,
    copy: (name: string) => `Copy ${name}`,
    remove: (name: string) => `Remove ${name}`,
    removeConfirm: (name: string) =>
      `Remove “${name}” from the project? The guest on the servers stays as it is.`,
    removePlanned: (name: string) =>
      `Remove “${name}” from the project? It was only planned: nothing of it is on the servers.`,
    draft: 'Draft',
    draftsHint: 'Drafts are not in the totals or the documentation.',
    adopted: 'Taken over from a server: some details are missing.',
    /** Read from the servers. */
    gaps: {
      noBackup: 'No backup job includes this guest.',
      haCard: (address: string) =>
        `Under high availability, but it uses the card ${address} of this very server: it cannot start on another one. Make a mapping under Datacenter → Resource Mappings, or take it out of HA.`,
      disks: (disks: string) => `Not in the backup: ${disks}.`,
      snapshots: (n: number, date: string) =>
        n === 1 ? `Old snapshot from ${date}.` : `${n} snapshots, the oldest from ${date}.`,
      agent: 'The guest agent is off.',
      agentSilent: 'The guest agent is switched on, but does not answer: install it inside the VM.',
      unsupported: (system: string, month: string) =>
        `${system} has had no free security updates since ${month}.`,
      autostart: 'Does not start with the server.',
      ramLarge: (peak: string, has: string, enough: string) =>
        `Never used more than ${peak} of its ${has} GB in a month: ${enough} GB would do.`,
      cpuLarge: (peak: string, has: number, enough: number) =>
        `Never used more than ${peak} of its ${has} cores in a month: ${enough} would do.`,
      cpuSmall: 'Often uses all of its cores: give it more.',
      ramFullOnce: (time: string) => `Its memory was nearly full once, around ${time}.`,
      ramFullDays: (days: number, time: string) =>
        `Its memory was nearly full on ${days} days in the last month, last around ${time}.`,
      ramSince: (used: string, has: string) => `Since then it used at most ${used} of ${has} GB.`,
      ramMore: 'Give it more, or look for what fills it.',
      ramOnceUndated: 'Its memory was nearly full at some moment in the last month.',
      killedLast: (n: number, process: string, time: string) =>
        n === 1
          ? `Memory ran out in it on ${time}: Linux killed ${process}.`
          : `Memory ran out in it, and Linux killed ${n} processes since it started, last ${process} on ${time}.`,
      killedNoLog: 'The log of the server no longer says which and when.',
      killedBy: {
        inside:
          'That was not its own limit, but one inside of it, such as that of a Docker container.',
        server: 'The whole server had no memory left then.',
      },
      killed: (n: number) =>
        `Memory ran out in it: ${n === 1 ? '1 process was' : `${n} processes were`} killed since it started.`,
      swap: (gb: string) => `Uses ${gb} GB of the server’s swap.`,
      cpu: (type: string) => `Very old CPU type: ${type}.`,
    },
    problems: {
      storageElsewhere: (storage: string, host: string, on: string) =>
        `The storage ${storage} is only on ${on}, and this one runs on ${host}: move it there first, or choose a storage that ${host} has.`,
      name: (id: number) => `Guest ${id} has the same name.`,
      address: (ip: string, name: string) => `${name} already uses the address ${ip}.`,
      storage: (id: string) => `The storage ${id} is not in the plan.`,
      network: (id: string) => `The network ${id} is not in the plan.`,
      noMemory: (need: string, host: string, free: string) =>
        `No server has ${need} GB of memory free: ${host} has the most, ${free} GB.`,
      noSpace: (id: string, need: string, free: string) =>
        `${id} has ${free} GB of space for it, the planned disks need ${need} GB.`,
    },
  },
  check: {
    title: 'Read the servers',
    intro:
      'Shows which guests are on the servers, what differs from your entries, and what the project does not know yet. It compares name, cores, memory, boot disk, network, pool, start at boot, HA and the swap of containers.',
    readAt: (date: string) => `As of ${date}`,
    none: 'Every guest on the servers is in the project.',
    templates: (names: string) => `Templates are no guests and not counted: ${names}.`,
    template: (host: string) => `Template on ${host}`,
    partial: 'Not every planned server has been read yet.',
    unknownTitle: 'On the servers, but not in the project',
    adopt: 'Take over',
    adoptOne: (name: string) => `Take over ${name}`,
    adoptAll: 'Take over all',
    running: 'running',
    stopped: 'stopped',
    state: {
      created: (node: string, status: string) => `On ${node}, ${status}`,
      different: (node: string, status: string) => `On ${node}, ${status}, with differences`,
      missing: 'Not found on the servers',
      unread: 'Not found on the servers read so far',
    },
    differences: {
      storage: (plan: string, was: string) =>
        `Storage: ${plan || 'the first one'} in the project, ${was || 'the first one'} on the server before. Moving the disk is a step of its own, and no read tells where it lies.`,
      other: (name: string) => `This ID belongs to another guest on the servers: ${name}.`,
      name: (real: string) => `Its name there is ${real}.`,
      cores: (plan: number, real: number) =>
        `Cores: ${plan} in the project, ${real} on the server.`,
      memory: (plan: string, real: string) =>
        `Memory: ${plan} GB in the project, ${real} GB on the server.`,
      disk: (plan: string, real: string) =>
        `Disk: ${plan} GB in the project, ${real} GB on the server.`,
      swap: (plan: string, real: string) =>
        `Swap: ${plan} MB in the project, ${real} MB on the server.`,
      onboot: (plan: boolean) =>
        `Start at boot: ${plan ? 'on' : 'off'} in the project, ${plan ? 'off' : 'on'} on the server.`,
      ha: (plan: boolean) =>
        `High availability: ${plan ? 'on' : 'off'} in the project, ${plan ? 'off' : 'on'} on the server.`,
      pool: (plan: string, real: string) =>
        `Pool: ${plan || 'none'} in the project, ${real || 'none'} on the server.`,
      network: (plan: string, real: string) =>
        `Network: ${plan} in the project, ${real} on the server.`,
    },
    tag: 'Its tag “strataprox” is missing. The command for it stands under “Commands”.',
  },
  change: {
    title: 'Change on the servers',
    intro:
      'This guest exists already. These commands bring it to what the project says, as of the last read: run them on the server. StrataProx itself changes nothing here.',
    nothing: 'Nothing to run: as last read, the guest matches the project.',
    notCompared:
      'These commands leave out storage, network, IP address, further disks and network cards, devices and shared folders. If you change one of these, change it on the server too.',
    all: 'All commands, as for a new guest',
    restart: 'takes effect after a shutdown and start of the VM',
    whichDisk: 'the boot disk; if it is not scsi0, change the next line',
    partition:
      'After the disk has grown, enlarge the partition and file system inside the VM too. Cloud images do that at the next start.',
    noShrink:
      'The disk on the server is larger than in the project. Shrinking it would destroy data, so there is no command for it. Enter the real size here.',
    otherGuest: (name: string) =>
      `On the servers this ID belongs to “${name}”. The commands rename that guest. If it is another one, choose a different ID here instead.`,
  },
  comments: {
    newMapping: 'once: the mapping, with the device of each server',
    onlyOn: (nodes: string) => `only on: ${nodes}`,
    cloneOn: (node: string) => `the template is there already; run this on ${node}`,
    onHost: 'on the host',
    folderThere: 'the folder must be mounted',
    allMounts: 'must list every dataset',
    entryFirst: 'the entry goes to the top: at the end it could land in a snapshot section',
    isoList: 'names of the ISO files',
    templateOnce: 'once: the template',
    perVm: 'for each VM',
    poolOnce: 'the pool, if it is not there yet',
    template: (system: string) => `newest template of ${system}`,
    enter: 'a root shell in the container',
    ha: 'HA watches the guest from now on',
    renderNode: 'the card is renderD128; a second one is renderD129',
    containerRuns: 'the container must be running',
    cardFile: 'its number can change, so it is looked up',
    otherRender: (host: string, file: string) => `on ${host} the same card is ${file}`,
    nvidiaHost: 'the driver on the host works',
    nvidiaNodes: 'creates the device files; also needed after every boot of the host',
    nvidiaGuest: 'in the container: the same driver version, with --no-kernel-module',
    findCard: 'address and ID of the card',
    mapCard:
      'Datacenter → Resource Mappings → PCI: add a mapping “gpu” with the card of each server',
    pciExample: 'e.g. 0000:01:00 for all functions of the card',
    usbSerial: 'which stick is which device file',
    dialout: 'group 20 is dialout',
    usbFind: 'the ID looks like 10c4:ea60',
    mapUsb: 'once: the mapping; leave out servers without such a stick',
    mapFolder: 'once: the mapping, as the folder’s name in the cluster; the folder must exist',
    everyServer: 'on every server',
    virtiofsd: 'the service behind shared folders',
  },
};

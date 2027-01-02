// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "trouble" (components/operation/TroubleView.tsx, BringBackView.tsx). */
export const trouble = {
  rail: 'Emergency',
  title: 'Emergency: something is not working',
  intro: 'What to look at first, step by step, for this very cluster.',
  offNow: (hosts: string) => `At the last read, this server was off: ${hosts}`,
  offNowText: 'What becomes of its guests, and how it is replaced if it does not come back:',
  offNowGo: (host: string) => `${host}: what to do`,
  notLive: {
    title: 'StrataProx is no live monitor',
    read: (at: string) =>
      `It knows the cluster as it was on ${at}. How it is now, the servers themselves say:`,
    never: 'It has not read the servers yet. How they are, they say themselves:',
    any: 'If one of them does not answer, try the next: every server shows the whole cluster.',
    open: (host: string) => `Open ${host}`,
  },
  /** The live look (LookPanel.tsx). */
  live: {
    title: 'How are the servers just now?',
    text: 'StrataProx asks all servers at once and says what is wrong. It changes nothing.',
    look: 'Look at the servers now',
    again: 'Look again',
    asks: 'The servers are asked. This takes about 10 seconds …',
    at: (time: string) => `As of ${time}`,
    found: (n: number) => (n === 1 ? '1 thing is wrong' : `${n} things are wrong`),
    nothing: 'StrataProx found nothing wrong.',
    good: (n: number) => (n === 1 ? '1 thing is in order' : `${n} things are in order`),
    states: { bad: 'Wrong', unknown: 'No answer', now: 'Runs just now', good: 'In order' },
    notConnected:
      'StrataProx is connected to no server of this cluster, so it cannot look by itself:',
    outdated:
      'The script of StrataProx on the server is older and cannot do this yet. Set the connection up again once:',
    empty: 'The server gave no answer that StrataProx understands.',
    unreachable: (address: string) =>
      `${address} does not answer. It may be the very server that is down, so ask another one:`,
    oneWay: (address: string) =>
      `StrataProx is connected to one server only, ${address}. If that is the one that fails, it sees nothing. Connect a second one before that day:`,
    over: 'Look with the root password of any server',
    overKeys:
      'As last read, no server takes a password over SSH, only a key. Sign in with yours from your computer, and use the commands on this page. Or sign in to the web interface of a server that still runs.',
    overText:
      'Any server that still answers tells about the whole cluster. StrataProx uses the password for this once and keeps it nowhere.',
    address: 'A server that answers',
    openThem: 'Or open the web interface of a server yourself:',
    byHand: 'The same by hand, with commands',
  },
  sheet: 'The emergency sheet on paper',
  toSheet: 'To the emergency sheet',
  sheetText:
    'All of this on paper, for the day on which StrataProx itself is not reachable. Hang it up next to the servers.',
  what: 'What is wrong?',
  guest: {
    serverOff: (guest: string, host: string) => `${guest} cannot start: its server ${host} is off`,
    serverOffText: (host: string) =>
      `Nothing that is done to it on ${host} can work now. Bring ${host} back, or the guest from its backup on another server.`,
    serverOffGo: 'Bring it back on another server',
    title: 'One VM or container does not work',
    which: 'Which one?',
    none: 'any of them',
    theOne: 'the one that does not work',
    steps: {
      look: (guest: string, host: string) =>
        `Open the web interface${host && ` of ${host}`} and click ${guest}. Is it running? If not: Start. The line “Tasks” at the bottom says why if it does not.`,
      console:
        'It runs, but nobody reaches it: open its Console there. If its login shows, the guest is alive and the network is the problem. Then look at whether others are gone too.',
      others: (host: string) =>
        `Are other guests${host && ` on ${host}`} gone too? Then it is the server. Are guests on all servers gone, but only those of one network? Then it is the network or its switch.`,
      hangs:
        'The console shows an error or does not react: Reboot. If that does nothing: Stop, then Start. What was not saved in it is lost.',
      again:
        'It stops again and again: its memory is often too small. Its page here shows how much it needs, and what Linux killed.',
      data: 'It starts, but its data is broken or deleted: bring it back from a backup, if there is one of it. Whether there is one stands on its page and under Operation → Backup & loss.',
    },
    /** Expert view: where the commands of the steps belong. */
    commandsOn: (host: string) =>
      `The commands are for the shell of ${host}, where it was at the last read.`,
    commandsAnywhere: 'The commands are for the shell of the server it is on.',
    chooseForCommands: 'Choose the guest, and the commands for it appear here.',
    justNow: (running: boolean, node: string, percent: string) =>
      running
        ? `Just now it runs on ${node}, with ${percent} % of its CPU in use.`
        : `Just now it is off, on ${node}.`,
    forceConfirm: (name: string) =>
      `Switch ${name} off hard? What was not saved in it is lost, as when its power is cut.`,
    toPage: 'To its page',
    toBack: 'Bring something back',
  },
  /** Beside the steps of “Everything is slow”. */
  slowHere: {
    title: 'What is known about this cluster',
    lastRead: 'Wrong at the last read:',
    none: 'The design check knows no weak point that would explain it.',
    busy: 'These needed the most CPU in the last month:',
    cores: (used: string, all: number) => `${used} of ${all} cores`,
  },
  first: 'Look first',
  addresses: 'Where to sign in',
  offOn: 'Switching everything off and on',
  replace: 'It is broken for good: replace it',
  back: {
    title: 'Bring something back',
    intro:
      'A deleted folder, a broken update or a whole guest: where to click in Proxmox VE. Nothing is overwritten unless it says so.',
    link: 'To the backups',
    which: 'From which guest?',
    choose: 'Choose a guest …',
    goneGuest: (id: number) => `${id} · only in a backup`,
    noBackup: 'No storage has a backup of this guest, as far as it was read.',
    nothing: 'There is nothing to bring back from',
    nothingText:
      'What may still help: a snapshot in Proxmox VE, a copy inside it (in a VM with Windows: shadow copies), or the storage itself if it keeps snapshots. As long as nobody writes there, a deleted file can sometimes be recovered: so leave it alone until somebody has looked.',
    unread:
      'Which backups there are was not read. The steps are the same; you see the list in Proxmox VE.',
    there: (n: number, newest: string, storage: string) =>
      `${n === 1 ? '1 backup is' : `${n} backups are`} in ${storage}, the newest of ${newest}.`,
    damaged: 'The newest one is damaged. Take an older one.',
    snapshots: (n: number) =>
      `It also has ${n === 1 ? '1 snapshot' : `${n} snapshots`}. Going back to one is quick, but everything since then is lost.`,
    what: 'What do you need?',
    kinds: {
      dead: {
        label: 'A guest whose server is off',
        description: 'It comes back on another server, from its backup, under another number.',
      },
      files: { label: 'Some files or a folder', description: 'The guest goes on running.' },
      copy: {
        label: 'The guest as it was, beside the present one',
        description: 'To look something up or to compare. Nothing is lost.',
      },
      whole: {
        label: 'The whole guest, instead of the present one',
        description: 'What it holds now is replaced.',
      },
      gone: {
        label: 'A guest that is gone',
        description: 'It was deleted. It comes back with its old ID.',
      },
    },
    steps: {
      deadWait: (host: string) =>
        `Can ${host} be running again soon? Then wait: the guest comes back with it as it was. What was written since the backup is lost if you restore it.`,
      deadOn: (host: string, storage: string) =>
        `Open the web interface of ${host}, not of the server that is off. In the list on the left, under ${host}, click the storage ${storage}, then Backups.`,
      deadPlace: (storage: string, needs: string) =>
        `As the storage for it choose ${storage}: there is room for its disks (${needs}).`,
      deadTight: (storage: string, needs: string, free: string) =>
        `Look at the storage first: the disks are ${needs}, and ${storage}, which has the most room, has ${free} free. Only what is written on them has to fit, but a storage that runs full stops the other guests as well.`,
      deadAnywhere: 'Choose a storage that this server has, with enough room for its disks.',
      deadId: (id: string) =>
        `Give it a VM ID that is free, as ${id} still belongs to the server that is off. Leave “Unique” off, so that it keeps its network address, and “Start after restore” as well.`,
      deadBack: (host: string, guest: string) =>
        `Before ${host} is switched on again: pull its network cables, or ${guest} starts there as well and two have the same address. Then remove the one you do not need.`,
      open: (guest: string, host: string) =>
        `Open the web interface${host && ` of ${host}`}, click ${guest}, then Backup in the list beside it.`,
      storage: (storage: string) =>
        `At the top right, choose the storage ${storage}. The list shows all backups with their date.`,
      pick: 'Click the backup from before the mishap. If you do not know when it was, begin with one that is a day older.',
      fileRestore:
        'Click File Restore. After a moment the disks of the guest show as folders; open them down to what you need. For Windows, the drive is the biggest partition.',
      download:
        'Click the file or folder and choose Download. A folder comes as a ZIP file. Then copy it back into the guest, by its share or with scp.',
      cli: 'For very large folders, on a server: `proxmox-file-restore list` and `proxmox-file-restore extract` do the same without the browser.',
      noFiles: (storage: string) =>
        `Single files cannot be opened in ${storage} by a click: only a Proxmox Backup Server can do that.`,
      tar: (id: number) =>
        `A container backup is an archive. On a server, find it with \`pvesm list <STORAGE> --vmid ${id}\` and its path with \`pvesm path <VOLUME>\`. Then \`mkdir /tmp/back\` and \`tar --zstd -xf <PATH> -C /tmp/back ./etc/hosts\`, with the path you need at the end.`,
      vmFiles:
        'For a VM, bring the guest back beside the present one (the second choice above), start it without network, and copy the files out of it.',
      newId: (storage: string) =>
        `In the list on the left, click the storage ${storage}, then Backups.`,
      /** Only once the right one is chosen. */
      open2: 'With that backup selected, click Restore.',
      theGuest: 'the guest',
      free: 'Give it a VM ID that is free, tick “Unique”, and leave “Start after restore” off.',
      network:
        'Before the first start: Hardware → Network Device → Edit → tick “Disconnect” (for a container: Network → Edit → tick “Disconnect”). Two machines with the same name and address would disturb each other.',
      after: 'When you have what you need, stop the copy and remove it: More → Remove.',
      saveFirst:
        'Make a backup of its present state first (“Backup now” under Backup): what is in it at the moment is gone afterwards.',
      stop: 'Shut the guest down. If it does not react: Stop.',
      restore:
        'Click Restore. It asks before it replaces the guest. Then start it and look whether it works.',
      reallyGone:
        'Look whether it is really gone: in the list on the left it stands under no server, not even under one that is off. If its server is only off, do not restore it: it comes back with the server, and twice would destroy its data. If its server is dead for good and still stands in the list, leave its files there: the number stays taken until the server is replaced.',
      oldId: (id: string) =>
        `Enter its old VM ID: ${id}. While its dead server still stands in the list, that one is taken: enter a free one, and write the old one into its notes. Leave “Unique” off, so that it keeps its network address, and choose the storage its disks were on. If that was only in the dead server, take another one with enough room.`,
      startGone:
        'Click Restore, wait until it says TASK OK, then start the guest and look whether it works.',
      jobsGone:
        'Look whether it is in its backup job and under HA again: whoever deletes a guest can take it out of both at the same time.',
    },
    otherwise: 'Test a restore without risk instead',
  },
  /** What becomes of the guests of a server that is gone. */
  server: {
    which: 'Which server is it?',
    choose: 'Choose a server …',
    unread: 'Which guests run on it was not read.',
    nothing: (host: string) => `No guest ran on ${host} at the last read.`,
    fate: {
      stuck: 'Do not come back without it: their disks or devices are in this server',
      byHand: 'Stand still until somebody starts them on another server',
      again: 'Start again on another server by themselves (HA), after about two minutes',
      unclear: 'Not known, as StrataProx does not know where their disks are',
      off: 'Were switched off already',
    },
    pools: 'Also on its own disks, without a VM: gone as long as it is away',
    startThem: (host: string, to: string) =>
      `Only when ${host} is off and unplugged, or a guest runs twice and destroys its disk. In the shell of ${to}:`,
    stuckBare: (guests: string) =>
      `There is no backup of ${guests}: the disks in this server are all there is. Keep them, whatever happens to it.`,
    stuckText: (host: string) =>
      `Those that do not come back: repair ${host}. If you cannot wait, restore them from a backup on another server, under a new VM ID and with the old one named in the notes. Leave their files of ${host} where they are: with them, replacing ${host} brings back the disks that are still good.`,
    noRoom: (guests: string, most: string) =>
      `No room on the other servers for: ${guests}. The most that is free there is ${most}.`,
    page: (host: string) => `To the page of ${host}`,
    /** While a change replaces it. */
    replaced: (host: string) =>
      `${host} is being replaced by the change that is open: leave it off and unplugged. With its old configuration it can damage the cluster.`,
    toChange: 'To the steps of the change',
    replace: (host: string) => `${host} is broken for good: replace it`,
  },
  slow: 'It stops again and again, or is slow?',
  help: 'Something is wrong with it',
};

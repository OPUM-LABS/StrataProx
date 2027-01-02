// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Design → Servers: those that are there without Proxmox VE, read from a stick. */
export const bare = {
  title: 'Read the servers',
  offer:
    'Start each server once from a USB stick: StrataProx then fills in its processors, memory, ports and disks.',
  offerMore:
    'Nothing on the servers is changed, and each one switches itself off again, unless you want them to stay on for “Which port is which?”. The same stick installs Proxmox VE later. You can also enter everything by hand below.',
  begin: 'Read the servers',
  installs:
    'This project is being deployed already. A server that starts from its ISO is read first, then it waits there until it is assigned.',
  count: (reported: number, taken: number, planned: number) =>
    reported === 0
      ? 'none has reported yet'
      : `${reported} reported, ${taken} of ${planned} in the design`,
  parts: {
    network: 'Addresses for the servers',
    iso: 'The ISO',
    start: 'Start the servers',
  },
  locked: {
    iso: 'Opens once it is clear who gives the servers their address.',
    start: 'Opens as soon as the ISO is built.',
  },
  more: 'Read more servers, or one again',
  steps: [
    'Write the ISO to a USB stick, or attach it over the remote maintenance (iDRAC, iLO, IPMI).',
    'Plug one network cable into the server, in the network from step a. The others can wait.',
    'Start the server from the stick, for example with the boot menu (often F11 or F12).',
    'After a few minutes it appears in the list of the servers below and switches itself off. Take the stick to the next one.',
  ],
  /** In place of the last one, where they stay on. */
  staysOn:
    'After a few minutes it appears in the list of the servers below and stays on. Take the stick to the next one.',
  waiting: 'No server has reported yet. This page looks for them by itself.',
  silent: {
    title: 'A server does not appear?',
    text: `Look at its screen; what stands under “StrataProx” there says why.
- **Not reached:** the cable is in another network, or nothing gives it an address.
- **Another certificate:** StrataProx has a new one since the ISO was built. Build a new ISO.
- **Its screen names another project:** it started from the ISO of that one and has reported there. Forget it there, and start it from the ISO of this project.
- **It shows the installer:** it could not be read. Nothing is installed or erased; switch it off and enter it by hand.`,
  },
  machines: {
    becomes: (machine: string) => `${machine} becomes`,
    added: (n: number) => `server ${n}, added`,
    leaveOut: 'leave out',
    noSerial: 'no serial number',
    from: (address: string) => `reported from ${address}`,
    serialWhere: 'The serial number is also on the tag at the front of the server.',
    inside: (sockets: number, cores: number, ramGb: number) =>
      `${sockets} × ${cores} cores, ${ramGb} GB RAM`,
    noDisks: 'no disks',
    oldData: (disks: string) =>
      `Something is still on ${disks}. Nothing is erased now; before the cluster is built, StrataProx asks about it. Save what you still need.`,
    boot: (disks: string) => `System: ${disks}`,
    data: (disks: string) => `Data: ${disks}`,
    isServer: 'This is',
    states: {
      new: 'Has reported',
      changed: 'Has reported, with other hardware than before',
      moved: 'Moves here',
      taken: 'In the design',
      out: 'Left out',
    },
    which: (host: string) => `Not ${host}? Choose another server for this machine`,
    forget: (machine: string) => `Forget ${machine}`,
  },
  reported: (n: number) => (n === 1 ? '1 server has reported.' : `${n} servers have reported.`),
  reportedText: (n: number): string =>
    n === 1
      ? 'What is in it stands below, in the row of the server it becomes. You can name it there.'
      : 'What is in them stands below, each in the row of the server it becomes. You can name them there.',
  later: {
    word: 'later',
    title:
      'The address the server gets when Proxmox VE is installed, as the design plans it. The one it reported from was only for reading. Click to change the network.',
    aria: (host: string, address: string) => `${host} later gets ${address}: change the network`,
  },
  network: {
    title: (net: string) => `Will the servers run in ${net}?`,
    text: (planned: string) =>
      `They reported from there, but the design still plans their addresses in ${planned}.`,
    first: 'Address of the first server',
    says: (first: string, last: string, gateway: string) =>
      `${first === last ? `${first} has to be free` : `${first} to ${last} have to be free`}, also from the DHCP server there. Gateway: ${gateway}.`,
    yes: 'Yes, plan them there',
    no: (planned: string) => `No, keep ${planned}`,
    address: 'Enter an IPv4 address.',
    outside: (net: string) => `Not all servers have room in ${net} from there.`,
    highest: (n: number) =>
      `Too high: the first server can have the number ${n} in its network at most.`,
    gateway: 'One of the servers would get the address of the gateway.',
  },
  showReported: 'Show in the list',
  take: (n: number) => (n === 1 ? 'Take it into the design' : `Take ${n} servers into the design`),
  takeAdding: (n: number, planned: number) =>
    `Take ${n === 1 ? 'it' : `${n} servers`} over and plan ${planned} servers`,
  takeText:
    'Processors, memory, ports and disks in the design become those of these servers. “Undo” brings back what was there.',
  raid: {
    bundled: 'RAID instead of HBA mode',
    bundledText: (controller: string, disks: string) =>
      `${controller} hands over ${disks} as bundles, not as single disks. ZFS and Ceph need each disk itself. Switch the controller to HBA mode in the setup of the server (also called IT mode, JBOD or non-RAID); that erases these disks. Then start it from the stick again.`,
    empty: 'RAID controller without disks',
    emptyText: (controller: string) =>
      `${controller} shows no disks. Either none are plugged in there, or it waits until somebody says what to do with them: switch it to HBA mode in the setup of the server, then start it from the stick again.`,
  },
  still: (card: string) =>
    `All servers are read, but StrataProx still gives out addresses on ${card}.`,
  stopDhcp: 'Stop DHCP',
  end: 'Stop reading',
  endConfirm:
    'Stop reading? StrataProx forgets the servers that reported and deletes the ISO; a stick written from it no longer works, also not to install. What is in the design already stays.',
  reports: 'The server reports what is in it.',
  iso: {
    text: 'StrataProx builds one ISO for all servers from a Proxmox VE ISO it keeps. As long as there is no deployment, it only reads a server; later the same ISO installs it. The token is in it, so keep it to yourself.',
    readsNot: {
      title: 'This ISO installs, but it cannot read',
      text: 'This version of Proxmox VE starts in a way StrataProx does not know yet. Build from another version, or enter the servers by hand.',
    },
  },
  dhcp: {
    title: 'DHCP for the servers',
    card: 'Network card in the network of the servers',
    text: 'A server needs an address before it can report. If the network has no DHCP server, StrataProx can be one, on one network card only. It is off until you start it, and stops by itself when no new server was read for 4 hours.',
    idle: 'StrataProx stopped its DHCP server, as no new server was read for 4 hours. Start it again to read more.',
  },
};

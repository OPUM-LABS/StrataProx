// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "portFinder" (components/reading/PortFinder.tsx). */
export const portFinder = {
  title: 'Which port is which?',
  stay: 'Servers stay on after they were read',
  stayText:
    'A server that starts from the USB stick then does not switch itself off: it tells here what happens at its ports. Nothing on its disks is changed. It goes off by itself when nobody has done anything with it for 2 hours.',
  oldIso: 'The stick is from before servers could stay on',
  oldIsoText:
    'Build the ISO again and write it to the stick; then start the server from it once more.',
  notBegun:
    'A server without Proxmox VE can tell it itself: start it from the USB stick of StrataProx, plug in a cable and see here which port it was.',
  toReading: 'To “Read the servers”',
  waiting:
    'No server is on yet. Start one from the USB stick; it appears here after a few minutes.',
  notTaken: (n: number) =>
    n === 1
      ? 'A server is on that is not in the design yet. Take it over first.'
      : `${n} servers are on that are not in the design yet. Take them over first.`,
  toServers: 'To the servers',
  on: (n: number) => (n === 1 ? '1 server stays on.' : `${n} servers stay on.`),
  server: 'Server:',
  tells: 'tells what happens at its ports',
  away: (seconds: number) => `has not reported for ${seconds} seconds`,
  how: 'Leave the cable in that it reports through. Plug a second one, whose other end is in a switch, into the port you want to know: its line lights up. Then choose which port of the design it is.',
  pluggedIn: (port: string) => `${port}: cable just plugged in`,
  pulled: (port: string) => `${port}: cable just pulled`,
  up: 'connected',
  down: 'no link',
  neighbour: (name: string, port: string) =>
    [name || 'switch without a name', port && `port ${port}`].filter(Boolean).join(', '),
  via: 'it reports through this one',
  port: (slot: string, use: string) => `${slot} · ${use}`,
  isAria: (port: string) => `${port} is this port of the design`,
  unknown: 'not in the design',
  blink: 'Blink',
  blinking: 'Blinks',
  cannotBlink: 'This card cannot blink',
  off: 'Switch it off',
  goOn: 'Go on with the installation',
  first: 'Take them into the design below; then you can find out which port is which.',
  socket: 'Socket',
  socketAria: (port: string) => `Socket at the back of the server for ${port}`,
  socketHint:
    'What stands beside it on the case, or counted from the left: 1, 2, 3. It is then in the documents, for whoever plugs in the cables.',
  switchesAsk:
    'Are the cables in as they will stay? Then the design can take over which switch and which port each one goes to.',
  switchesKept: 'The switches and their ports are in the design as they are now.',
  switchesOpen: (ports: string[]) =>
    `Not in the design as they are: ${ports.join('; ')}. Look at the ports of that switch under “Switches & cables”.`,
  switchesSilent: (ports: string[]) =>
    `${ports.join(', ')}: planned with a cable, but nothing is plugged in.`,
  socketTaken: (socket: string, port: string) =>
    `“${socket}” is already ${port}. If that is wrong, empty it there first.`,
  notThere: (port: string, host: string, has: string) =>
    `${host} has no port “${port}”. It has: ${has}`,
  switchesTake: (n: number) =>
    n === 1 ? 'Take over 1 switch port' : `Take over ${n} switch ports`,
  here: 'something happens here',
  lost: 'It does not answer. Is the cable in that it reports through, and is the server on? If it was switched off, start it from the stick again: your choices stay.',
  lastKnown: (what: string) => `last: ${what}`,
  /** On the page that installs: servers that are on since they were read. */
  still: {
    title: (hosts: string, n: number) =>
      n === 1
        ? `${hosts} is still on since it was read`
        : `${hosts} are still on since they were read`,
    text: 'No restart and no stick: let them go on, and they appear here for the installation within a minute.',
    goOn: (n: number) => (n === 1 ? 'Go on with the installation' : `Let all ${n} go on`),
    unnamed: 'A server',
  },
  leaving: 'It goes …',
  byHand: 'By hand, with commands on the server',
};

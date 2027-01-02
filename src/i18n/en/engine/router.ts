// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What connects the networks (src/engine/router.ts): in the diagram, the failures and the documents. */
export const router = {
  the: { router: 'The internet router', firewall: 'The firewall' },
  box: {
    router: 'Internet router',
    firewall: 'Firewall',
    pair: 'Two firewalls',
    vm: 'Firewall as VM',
    vms: 'Firewalls as VMs',
    onCluster: 'runs on this cluster',
    networks: (n: number) => (n === 1 ? 'connects 1 network' : `connects ${n} networks`),
    switch: 'routes',
    line: 'the internet line',
    failed: 'failed',
    oneLeft: '1 of 2 left',
    onlyStraight: 'reached over its own cables only',
  },
  fails: {
    router: 'The internet router fails',
    firewall: 'The firewall fails',
    one: 'One firewall fails',
  },
  down: (what: string, networks: string) =>
    `${what} is down: no internet, and nothing passes between ${networks} and other networks.`,
  noInternet: (what: string) => `${what} is down: no internet and no way to other networks.`,
  noNames:
    'The servers ask it for names too (DNS): updates and everything that is reached by name fail until it is back.',
  outOfReach: (devices: string) => `Out of reach, as they are in another network: ${devices}.`,
  wayIn: (subnet: string) =>
    `The servers are reached only from their own network then (${subnet}). Have a port or a computer in it.`,
  clusterGoesOn:
    'The cluster itself goes on: Corosync, HA and the storage do not go through it, and guests in one network still reach each other.',
  serverGoesOn:
    'The server and its guests go on, and guests in one network still reach each other.',
  takesOver:
    'The other firewall takes over within seconds. Connections survive only when the two share them (state synchronisation).',
  notTogether: 'That holds only as long as the two VMs run on different servers.',
  switchRoutes: 'The switch also connects the networks: no internet and no way between them.',
  othersRoute: 'It is none of the two that connect the networks: they go on doing that.',
  otherSwitchRoutes: 'The other switch goes on connecting the networks, as the two act as one.',
  otherSwitchMaybe:
    'The switches also connect the networks. The other one takes that over only when both share the gateway address (VRRP or the like).',
  straight: (bridges: string) =>
    `What is on ${bridges} keeps the internet: its cable goes straight to the router.`,
  onSwitch: (what: string, letter: string) =>
    `${what} is connected to Switch ${letter}: no internet and no way between the networks.`,
  oneOfPair: (letter: string) =>
    `The firewall on Switch ${letter} is out of reach; the other one takes over.`,
  otherCable: (what: string, letter: string) =>
    `${what} is connected to both switches: it goes on over Switch ${letter}.`,
  inRoom: (what: string, room: string) =>
    `${what} stands in room ${room}: no internet and no way between the networks until the room is back.`,
  vmMoves: (host: string) =>
    `If the firewall runs on ${host}, there is no internet and no way between the networks until HA has started it on another server: a few minutes.`,
  vmStays: (host: string) =>
    `If the firewall runs on ${host}, there is no internet and no way between the networks until it is back.`,
  /** In the documents. */
  way: {
    router: 'internet router',
    firewall: 'firewall',
    switch: 'switch',
    none: 'nowhere',
    servers: 'the servers (SDN)',
    line: 'internet router, straight',
  },
  fact: {
    router: 'Internet router',
    firewall: 'Firewall, one device',
    pair: 'Two firewalls, one takes over',
    vm: 'Firewall as a VM on this cluster',
    vms: 'Two firewalls as VMs on this cluster',
    switch: 'The switch',
    /** Networks that go another way. */
    but: (networks: string) => ` (except ${networks})`,
  },
};

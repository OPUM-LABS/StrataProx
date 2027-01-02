// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The start of the Networking page: what is there, and which way it is cabled. */
export const netStart = {
  intro: 'Say what you have and choose a way. StrataProx plans the rest from that.',
  have: {
    moved: (n: number) =>
      n === 1
        ? '1 cable goes to another switch port now'
        : `${n} cables go to other switch ports now`,
    movedText: (names: string) =>
      `By this edit: ${names}. The ports are only proposed so far. If they are plugged in already, or you have printed the port plan, undo the edit, press “Keep these ports” under Switches & cables, and do it again.`,
    portsRight: 'These are the ports they have',
    keepNow: 'Keep the ports as they are now',
    title: 'What do you have?',
    question: 'Look at the devices or their data sheets. What you do not know yet can wait.',
    unknown: 'I do not know yet',
    servers: 'Each server',
    ports: 'Ports',
    portsOf: (what: string) => `${what}: ports`,
    portsAt: (what: string, speed: string) => `${what}: number of ports with ${speed}`,
    speedOf: (what: string, speed: string) => `${what}: speed of the ports with ${speed}`,
    remove: (what: string, speed: string) => `${what}: remove the ports with ${speed}`,
    more: 'Other ports',
    jackOf: (what: string) => `${what}: sockets of the 10 GbE ports`,
    jackOpen: (jack: string) => `Not known yet (${jack})`,
    jacks: { rj45: 'RJ45 (network cable)', sfp: 'SFP+ (slot)', both: 'Some RJ45, some SFP+' },
    ofThemSlots: 'of them SFP+',
    slotsOf: (of: string) => `${of}: how many ports with 10 GbE have an SFP+ slot`,
    there: 'We have it already: not to be ordered',
    model: 'Make and model (optional)',
    proposed: 'These numbers are only a suggestion. Change them to what the switch has.',
    asOne: 'Switches as one',
    asOneYes: 'They can',
    asOneNo: 'No',
    asOneText: {
      unknown:
        'Look for MLAG, MC-LAG or stacking on the data sheet. “No” goes with any two switches and costs a server only speed. It is planned as if they can, until you say no.',
      yes: 'Both cables of a server work at the same time (MLAG or stacking).',
      no: 'One cable of a server works, the other takes over when its switch fails. This goes with any two switches.',
    },
    addresses: 'Your network',
    enterRouter: 'Enter the router',
    routerAddress: 'Address of your router',
    enterFirewall: 'Enter the firewall',
    firewallAddress: 'Address of the firewall, towards the servers',
    whereFirewall:
      'The one it has or gets towards the servers: their gateway. The box of the internet line keeps its own.',
    exampleAddress: 'e.g. 192.168.1.1',
    whereRouter:
      'On a Windows PC: open the command prompt and type ipconfig. It is the “Default Gateway”.',
    addressesOpen: 'Until then with the example 10.10.10.0/24. It is asked again before the setup.',
    addressesThen: (net: string) => `The servers get addresses in ${net}.`,
    switches: 'Switches',
    switchCount: 'How many switches',
    maintenance: (letter: string) => `Switch ${letter} is only for remote maintenance.`,
    eachSwitch: 'Each switch',
    different: 'They are different',
    vlans: 'It can do VLANs (every switch you can configure does)',
    noVlans: 'Then each network needs ports of its own, and VMs cannot be in several networks.',
    enter: 'Enter the ports',
    unknownPorts: 'Then you see below how many ports they need.',
    toInternet: 'To the internet',
    router: 'What leads to the internet',
    routers: {
      open: 'Nobody has said yet',
      router: 'The internet router',
      firewall: 'One firewall',
      pair: 'Two firewalls, one takes over',
      vm: 'A firewall as a VM on this cluster',
      switch: 'A layer 3 switch',
    },
    planned: (speed: string) => `Planned with ${speed} until then.`,
    vms: 'Networks for VMs',
    vmName: (n: number) => `Name of network ${n}`,
    vmVlan: (name: string) => `VLAN of ${name}`,
    addVm: 'Add a network for VMs',
    vmElsewhere: 'Change them below, at Networks.',
  },
  ways: {
    title: 'Which way do you want it?',
    question: 'Each way is worked out with what you have.',
    only: 'This is how it is cabled',
    names: {
      direct: 'Storage directly by cable',
      switched: 'Everything over the switches',
      few: 'As few cables as possible',
    },
    directText: (others: number) =>
      others === 1
        ? 'One cable from server to server, only for the storage. A third server needs more of them.'
        : `Each server has a cable to each of the ${others} others, only for the storage. Every further server needs more of them.`,
    apart: 'The storage has ports of its own. Easy to grow.',
    together: 'Storage and VMs share their ports.',
    plain: 'Servers and VMs reach everything over the switches.',
    fits: 'Fits what you have',
    fitsAsOne: 'Fits if your switches can act as one (MLAG or stacking)',
    modules: (n: number) =>
      n === 1
        ? '1 cable needs a module at the switch: it is on the order list'
        : `${n} cables need a module at the switch: they are on the order list`,
    unlike: (hosts: string, what: string) => `Otherwise on ${hosts}: ${what}`,
    betweenSlow: (ports: string) => `Only ${ports} between the switches`,
    slower: (speed: string, who: string) => `With ${speed} only: ${who}`,
    noFew: '“As few cables as possible” is worked out only while all servers have the same ports.',
    works: 'Works',
    /** The cards also go into slots that are slower. */
    missingSlots: (n: number, speed: string, slower: string) =>
      `${n === 1 ? '1 slot' : `${n} slots`} for the cards with ${speed} missing: an SFP+ slot with ${slower} will do`,
    missing: (n: number, speed: string) =>
      n === 1 ? `1 port with ${speed} is missing` : `${n} ports with ${speed} are missing`,
    ports: (used: number, of: number, speed: string) =>
      `${used} of ${of} switch ports from ${speed} up in use`,
    needs: (ports: string, switches: number) =>
      switches === 1 ? `The switch needs ${ports}` : `Each switch needs up to ${ports}`,
    better: (n: number, speed: string, who: string) =>
      `Better: ${n === 1 ? 'one' : n} more with ${speed}, for ${who}`,
    portsServers: (n: number) => `${n} for the servers`,
    portsOf: (n: number, who: string) => `${n} for ${who}`,
    between: 'the cables between the switches',
    vms: (ports: string) => `VMs of a server: ${ports}`,
    full: (name: string) => `${name}: no port is free any more`,
    theSwitch: 'Switch',
    mixed: (where: string) => `SFP+ at the servers, RJ45 at ${where}: no cable fits both`,
    suggested: 'Suggested',
    chosen: 'Chosen',
    byHand:
      'You arranged the ports of the servers yourself. Choosing a way replaces that; Undo brings it back.',
    below: 'Everything below follows from this. Open it only to change a detail.',
  },
};

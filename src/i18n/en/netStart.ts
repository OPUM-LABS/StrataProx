/** The start of the Networking page: what is there, and which way it is cabled. */
export const netStart = {
  intro: 'Say what you have and choose a way. StrataProx plans the rest from that.',
  have: {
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
    switches: 'Switches',
    switchCount: 'How many switches',
    maintenance: (letter: string) => `Switch ${letter} is only for remote maintenance.`,
    eachSwitch: 'Each switch',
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
        ? 'One cable from server to server, only for the storage.'
        : `Each server has a cable to each of the ${others} others, only for the storage.`,
    apart: 'The storage has ports of its own. Easy to grow.',
    together: 'Storage and VMs share their ports.',
    plain: 'Servers and VMs reach everything over the switches.',
    fits: 'Fits what you have',
    works: 'Works',
    missing: (n: number, speed: string) =>
      n === 1 ? `1 port with ${speed} is missing` : `${n} ports with ${speed} are missing`,
    ports: (used: number, of: number, speed: string) =>
      `${used} of ${of} switch ports from ${speed} up in use`,
    needs: (ports: string, switches: number) =>
      switches === 1 ? `The switch needs ${ports}` : `Each switch needs up to ${ports}`,
    suggested: 'Suggested',
    chosen: 'Chosen',
    byHand:
      'You arranged the ports of the servers yourself. Choosing a way replaces that; Undo brings it back.',
    below: 'Everything below follows from this. Open it only to change a detail.',
  },
};

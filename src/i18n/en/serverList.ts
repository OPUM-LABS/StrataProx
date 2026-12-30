/** Design → Servers. */
export const serverList = {
  basics: {
    purpose: 'Used for',
    state: 'The servers are',
    vmIds: 'VM IDs (optional)',
    vmIdsHint:
      'The numbers new VMs and containers get. With several clusters, each has its own range: then a VM can move to another one, and backups never meet. Empty: from 100 on, as Proxmox VE does it. Guests that are there keep their number.',
    vmIdsExample: 'e.g. 2000-2999',
  },
  clusterName: 'Change the cluster name',
  single: 'One server, no cluster',
  add: 'Add a server',
  nameTaken: (list: string) =>
    `Another cluster of this customer has a server of that name: ${list}. Give it another one with the pencil, so that nobody takes one for the other.`,
  showEach: 'Show each',
  hardware: (cores: number, ramGb: number) =>
    [cores > 0 && `${cores} cores`, ramGb > 0 && `${ramGb} GB RAM`].filter(Boolean).join(', '),
  hardwareOpen: 'hardware open',
  hardwareAria: (host: string) => `To the hardware of ${host}`,
  read: (day: string) => `read on ${day}`,
  readOnce: 'read',
  notRead: 'not read yet',
  roomOf: (host: string) => `Room of ${host}`,
  remove: (host: string) => `Remove ${host}`,
  stays: {
    only: 'The only server cannot go.',
    changing: 'While a change is open, only the last server can go here.',
  },
  going: {
    which: (n: number) => (n === 1 ? 'Which server goes?' : `Which ${n} servers go?`),
    one: (host: string) => `Remove ${host}?`,
    lost: (list: string) => `You have set: ${list}.`,
    nothing: 'Nothing was set for it alone.',
    read: 'What was read from it is forgotten.',
    parts: {
      name: 'its name',
      address: 'its address',
      hardware: 'its CPU and RAM',
      model: 'its model or price',
      disks: 'its disks',
      ports: 'its ports',
      cables: 'where its cables are plugged in',
      card: 'its PCIe card',
      storage: 'a storage only it has',
      room: 'its room',
      rack: 'its place in the rack',
      watts: 'its watts',
    },
    after:
      'All of that goes with it. The other servers keep their names, addresses and settings. “Undo” brings it back.',
    remove: (hosts: string) => (hosts ? `Remove ${hosts}` : 'Remove'),
    keep: 'Keep all',
    running:
      'It runs in the cluster, so it leaves step by step: first its VMs and its data move away, then it goes. StrataProx opens a change with these steps.',
    several: (n: number) => `Remove ${n} servers?`,
    inChange:
      'It runs in the cluster today. Its leaving becomes a part of the open change: its VMs and its data move away first, then it goes.',
    addToChange: 'Add to the change',
    openChange: 'Open the change',
  },
  votes: {
    count: (votes: number, needed: number) =>
      `${votes} votes, ${needed} are needed for the cluster to go on.`,
    withQdevice: (n: number) => `The QDevice holds ${n} of them.`,
    add: 'Add a QDevice',
    remove: 'Remove the QDevice',
    needed: (n: number) =>
      `Recommended with ${n} servers: split in the middle, neither half has a majority.`,
    notNeeded: 'Not needed with an odd number of servers.',
    rooms:
      'Useful with two rooms, also with an odd number: from a third place, it carries the cluster when one room fails.',
    odd: (servers: number, without: number) =>
      `If the QDevice fails, no server may fail any more: all ${servers} are needed then. Without it, ${without} could fail. Proxmox VE advises against a QDevice with an odd number of servers.`,
    oddRooms: (servers: number) =>
      `From a third place, it carries the cluster when one room fails. But if the QDevice itself fails, all ${servers} servers are needed.`,
  },
};

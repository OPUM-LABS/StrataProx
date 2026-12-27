/** Design → Servers. */
export const serverList = {
  basics: { purpose: 'Used for', state: 'The servers are' },
  clusterName: 'Change the cluster name',
  single: 'One server, no cluster',
  add: 'Add a server',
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
      'All of that goes with it. The other servers keep their names, addresses and settings. “Undo” on the left brings it back.',
    remove: (hosts: string) => (hosts ? `Remove ${hosts}` : 'Remove'),
    keep: 'Keep all',
    running:
      'It runs in the cluster, so it leaves step by step: first its VMs and its data move away, then it goes. StrataProx opens a change with these steps.',
    openChange: 'Open the change',
  },
  votes: {
    count: (votes: number, needed: number) =>
      `${votes} votes, ${needed} are needed for the cluster to go on.`,
    withQdevice: (n: number) =>
      n === 1 ? 'One of them has the QDevice.' : `${n} of them has the QDevice.`,
    add: 'Add a QDevice',
    remove: 'Remove the QDevice',
    needed: (n: number) =>
      `Recommended with ${n} servers: split in the middle, neither half has a majority.`,
    notNeeded: 'Not needed with an odd number of servers.',
  },
};

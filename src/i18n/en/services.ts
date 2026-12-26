/** English texts — namespace "services" (components/services). */
export const services = {
  title: 'Services',
  rail: 'Services',
  intro:
    'What people call by one name, such as the ERP, is often several VMs. Put them together here. StrataProx then says which service stands still when a server is off, in which order everything starts, and whom to call.',
  begin: {
    title: 'Begin with the most important one',
    text: 'Which name would people say when they call you? “The ERP does not work”, “mail is down”. Add that one, choose its VMs, and write down who has to know.',
  },
  add: 'Add a service',
  addName: 'Name of the new service',
  addHint: 'As people call it: ERP, Mail, Phones',
  addBad: 'There is a service with this name already.',
  suggest: {
    title: 'These look like one service',
    text: 'Taken from the names, the pools and the moves of your VMs. Nothing is a service before you say so.',
    why: {
      pool: 'in one pool of Proxmox VE',
      name: 'their names begin the same',
      moved: 'they moved here together',
    },
    take: (name: string) => `Make it the service “${name}”`,
  },
  state: {
    on: 'Runs',
    part: 'Only a part runs',
    off: 'Is off',
    unknown: 'Not known',
    empty: 'Nothing of it on the servers yet',
  },
  /** The last read is old, or a later one failed. */
  was: 'As last read:',
  part: {
    on: 'runs',
    off: 'is off',
    planned: 'planned',
    gone: 'not on the servers any more',
    unknown: 'not known',
  },
  backup: {
    good: 'backup checked',
    unchecked: 'has a backup',
    old: 'backup is old',
    damaged: 'backup is damaged',
    none: 'no backup',
    unknown: 'backup not known',
  },
  name: 'Name',
  guests: 'Its VMs and containers, in the order they start',
  guestsHint:
    'First what the others wait for: the database, then the application, then the web page.',
  noGuests: 'No VM chosen yet.',
  addGuest: 'Add a VM or container',
  choose: 'Choose …',
  up: (name: string) => `Start ${name} earlier`,
  down: (name: string) => `Start ${name} later`,
  takeOut: (name: string) => `Take ${name} out of the service`,
  needs: 'Needs other services first',
  needsHint: 'Such as the domain controllers, or DNS. They start before it.',
  neededBy: (names: string) => `Needed by: ${names}`,
  contact: 'Whom to call',
  contactHint: 'Who has to know when it stands still, and who can help: name, phone, contract.',
  note: 'Good to know',
  noteHint: 'What helps when it does not work. No passwords.',
  mayBeOff: 'May be switched off',
  mayBeOffHint: 'StrataProx then does not report it when it is off, such as a test system.',
  remove: 'Remove the service',
  removeText: 'Its VMs stay as they are.',
  removed: (name: string) => `The service “${name}” is removed. Its VMs are still there.`,
  undo: 'Undo',
  order: {
    title: 'In which order everything starts',
    text: 'From what each service needs. Switching off goes the other way round.',
    paper: 'It is also on the emergency sheet.',
    proxmox: 'Let Proxmox VE start them in this order',
    proxmoxText:
      'After a power failure each server then starts its VMs one after the other, as far as “Start at boot” is on for them, with 30 seconds between them. It counts on each server for itself: no server waits for the VMs of another.',
    ha: (names: string) =>
      `Under high availability, so Proxmox VE starts them without an order: ${names}`,
    none: 'None of these VMs was read on a server yet.',
  },
  rest: {
    title: (n: number) => `In no service (${n})`,
    text: 'That is fine for tests and helpers. Of these, StrataProx cannot say who misses them.',
  },
  /** On other pages. */
  hits: {
    title: 'What it means for your services',
    because: (names: string) => `needs ${names}`,
    call: (contact: string) => `Tell first: ${contact}`,
    fine: 'No service stands still.',
    moment: (names: string) => `Off for a moment while its containers move: ${names}`,
    onServer: 'If this server fails',
    onServerNone:
      'None of your services runs on this server. Its other guests stop with it, too: the list above has them.',
    again: 'starts again on another server after about two minutes',
    byHand: 'stands still until somebody starts it elsewhere',
    noServices: 'Which services this hits is not known yet.',
    make: 'Say which VMs belong together',
  },
  trouble: {
    title: 'A service does not work',
    which: 'Which one?',
    choose: 'Choose a service',
    call: 'Whom to call',
    noCall: 'Nobody is noted.',
    steps: {
      needs: (names: string) =>
        `Look first at what it needs: ${names}. Without it, it cannot work.`,
      start:
        'Start what is off, from top to bottom. Wait after each until its console shows the login.',
      all: 'All of them run? Then restart them in the same order, one after the other: Reboot, and wait for the login.',
      then: 'It still does not work: then it is the program inside. Call whoever looks after it.',
    },
    edit: 'Change the service',
  },
  loss: {
    title: 'Would the services come back?',
    text: 'A service only comes back when every one of its VMs has a good backup.',
    whole: 'comes back whole',
    missing: (what: string) => `would not come back whole: ${what}`,
    unknown: 'not known, as no read tells the backups',
  },
  guest: {
    label: 'Belongs to',
    place: (n: number, of: number) => `starts as number ${n} of ${of}`,
    none: 'no service',
  },
  /** Red lines of the last read. */
  line: {
    off: (name: string) => `The service “${name}” is off.`,
    part: (name: string, guests: string) => `The service “${name}” is not whole. Off: ${guests}`,
    gone: (name: string, guests: string) =>
      `The service “${name}” is not whole. Not on the servers any more: ${guests}`,
  },
};

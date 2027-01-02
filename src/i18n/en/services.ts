// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
    text: 'Taken from the names, the pools and the moves of your VMs, and from who was seen talking to whom. Nothing is a service before you say so.',
    why: {
      pool: 'in one pool of Proxmox VE',
      name: 'their names begin the same',
      moved: 'they moved here together',
    },
    /** Used by many: a service of its own. `part` = a database or the like. */
    trade: {
      logins: 'Logins',
      names: 'DNS',
      files: 'Files',
      mail: 'Mail',
      part: 'Database',
    },
    shared: (what: string, users: number) =>
      users === 0 ? what : `${what}, used by ${users === 1 ? '1 guest' : `${users} guests`}`,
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
    late: 'missed a night',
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
  /** What runs in a guest and who uses it, as seen at the last read. */
  inside: {
    uses: (from: string, to: string, what: string) => `${from} uses ${to}: ${what}`,
    port: (n: number) => `port ${n}`,
    runs: (programs: string) => `Runs ${programs}`,
    usesThem: (names: string) => `uses ${names}`,
    usedBy: (names: string) => `used by ${names}`,
    more: (n: number) => `and ${n} more`,
  },
  hints: {
    title: 'Seen on the servers',
    text: 'What does not fit your services yet. Take it over, or decline it, and it does not come again.',
    needs: (service: string, other: string) => `“${service}” seems to need “${other}”.`,
    add: (guest: string, service: string) => `${guest} seems to belong to “${service}”.`,
    order: (service: string, order: string) => `“${service}” should start in this order: ${order}.`,
    take: { needs: 'Note it', add: 'Add it', order: 'Take this order' },
    decline: 'Not so',
  },
  look: {
    title: 'Look into VMs for better suggestions',
    intro:
      'StrataProx can see which programs run in a guest and which guests use each other. Of containers their server tells it. Into a VM StrataProx looks only if you allow it, for each one.',
    points: [
      'Linux: the guest agent hands out the list of open connections and the name servers. Nothing is run in the VM.',
      'Windows: the guest agent runs two commands, with the rights of the system. They only show something and change nothing.',
      'Only connections to private addresses are read. Names of users, passwords and contents are not.',
      'It is a look at one moment: what two VMs only do at night can be missing.',
      'The VM gets a tag in Proxmox VE, which everybody sees there. Take it away, and StrataProx no longer looks into it.',
    ],
    windows: 'What is run in Windows',
    windowsText:
      'The first shows the services of Windows, of which StrataProx keeps only the known ones, such as SQL Server. The second shows the connections.',
    oldScript:
      'The last read did not look into any guest yet. If your servers are connected, update the script under Operation → Connections, then read them again.',
    which: (host: string) => `Which VMs on ${host}?`,
    all: 'Choose all',
    none: 'Choose none',
    noAgent: (names: string) =>
      `Not possible without the guest agent, which is switched off for: ${names}`,
    allowed: (n: number) => (n === 1 ? '1 VM is allowed' : `${n} VMs are allowed`),
    seen: 'looked into at the last read',
    waits: 'allowed, but not looked into yet',
    off: 'is off',
    failed: {
      agent: 'its guest agent does not answer',
      refused:
        'its guest agent does not allow it. On RHEL and its relatives, reading files is blocked at first; on Windows, running commands may be.',
    },
    oneOnly: (tag: string) =>
      `To end it for one VM only, remove the tag ${tag} from it in Proxmox VE.`,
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
    now: 'StrataProx does not know yet which VMs make up a service. Look at the VM the program runs on: above, under “One VM or container does not work”. If it needs others, such as a database, look at them the same way.',
  },
  trouble: {
    title: 'A service does not work',
    which: 'Which one?',
    choose: 'Choose a service',
    call: 'Whom to call',
    noCall: 'Nobody is noted.',
    asOf: (at: string) =>
      `That was so at the last read, ${at}. It can have changed since: look at it itself.`,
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

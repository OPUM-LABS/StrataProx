// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Design → Backup: the targets, the jobs and the night. */
export const backups = {
  add: 'Add a target',
  addQuestion: 'Where should backups go?',
  cancel: 'Cancel',
  remove: (name: string) => `Remove ${name}`,
  kinds: {
    pbs: 'Proxmox Backup Server',
    nas: 'NAS',
    dir: 'Directory on the servers',
    storage: 'Storage',
    veeam: 'Veeam Backup & Replication',
    other: 'Another product',
  },
  about: {
    pbs: 'Stores only what changed, checks it, and restores single files. The best place for backups.',
    nas: 'Proxmox VE writes there by itself, without a backup server. Every backup is a full copy, only compressed, so it needs far more room. The NAS also appears under Storage.',
    storage: (id: string) =>
      `${id} is in the design already and may hold backups. Every backup there is a full copy, only compressed.`,
    veeam:
      'Veeam 12.2 or newer with its plug-in for Proxmox VE. You set up the jobs in Veeam; its worker VMs run on the servers.',
    other:
      'Bacula, Bareos, Commvault, NAKIVO or any other. It counts as a backup; you set it up yourself.',
  },
  useStorage: (id: string) => `${id} (from Storage)`,
  newNas: 'New NAS',
  oneProduct: 'Beside a backup server, the design holds one other product.',
  full: 'The design holds no more storages.',
  none: 'No backup planned',
  noneText: 'What is deleted, encrypted or broken is gone. Add a target.',
  place: 'Where it runs',
  places: { dedicated: 'Own server', vm: 'VM in the cluster', remote: 'Elsewhere' },
  placeHint:
    'A server of its own survives when the cluster fails. A VM in the cluster is lost together with it. At another place it can be yours or one of a provider.',
  switches: 'Cabled to',
  switchesHint:
    'With both, a second NIC goes to the other switch, so a switch failure does not cut it off.',
  address: 'Address',
  size: 'Size (TB)',
  namespace: {
    label: 'Namespace (optional)',
    hint: 'The part of the datastore for this cluster. Backups are told apart by the VM ID only, so two clusters in one datastore need a namespace each. The cluster then also gets a token and jobs of its own on the backup server.',
    none: 'none',
    shared: (clusters: string) =>
      `${clusters} writes into the same place: VMs with the same ID would mix their backups.`,
    take: (name: string) => `Use the namespace ${name}`,
  },
  sizeHint: 'Usable space for the backups, if known.',
  encrypt: 'Encrypt the backups',
  encryptHint:
    'On the servers, before they leave. Neither the backup server nor the offsite copy can read them. Without the key nothing can be restored.',
  toStorage: 'More about it under Storage',
  way: (link: string, speed: string) =>
    `The backups go over ${link} with ${speed}, the network of the management. With much data, plan faster ports for that network.`,
  otherNote: 'You set it up yourself; StrataProx does not see its jobs.',
  veeamNote: 'Its jobs are set up in Veeam.',
  noJob: 'No job writes here.',
  offsite: 'Copy at another place',
  offsiteFrom: 'copied every night to',
  offsiteOf: 'a copy of it goes to',
  offsiteAdd: 'Add a copy at another place',
  offsiteWhy:
    'Fire, theft or ransomware can hit everything in one building. Three copies, on two devices, one of them elsewhere: the 3-2-1 rule.',
  offsiteKinds: {
    pbs: 'A second Proxmox Backup Server that fetches the backups',
    veeam: 'A backup copy job of Veeam',
    other: 'A second copy, made by the product',
    storage: 'A second device the NAS copies to',
  },
  offsiteWhere: 'Where it stands',
  offsiteWhereHint: 'The documents say it as it is chosen here.',
  external: 'In another building',
  building: 'In the same building',
  need: {
    ofSize: (need: string, size: string) => `usually needs about ${need} of ${size} TB`,
    noSize: (need: string) => `usually needs about ${need} TB; its size is not given`,
    onlySize: (size: string) => `${size} TB`,
    unknown: 'How much it needs shows once the data to back up is known.',
    endless: 'Nothing is deleted there: it grows until it is full.',
    now: (used: string, all: string, percent: number, at: string) =>
      `${used} of ${all} TB in use (${percent} %), read on ${at}`,
    most: (tb: string) => `At most about ${tb} TB.`,
    full: (n: number) =>
      `${n} full copies, compressed to about 70 %; 20 % stay free. Films, pictures and encrypted data compress hardly at all.`,
  },
  job: {
    when: 'When',
    what: 'What',
    to: 'To',
    keeps: 'Keeps',
    change: 'Change',
    done: 'Done',
    add: 'Add a job',
    remove: (n: number) => `Remove backup job ${n}`,
    edit: (n: number) => `Change backup job ${n}`,
    schedule: 'When it runs',
    guests: 'Which VMs and containers',
    modes: { all: 'All', but: 'All except', only: 'Only these', pool: 'A pool' },
    pool: 'Name of the pool',
    poolHint: 'As in Proxmox VE. A new VM in this pool is backed up too.',
    ids: 'Their IDs',
    idsHint: 'With commas between them, such as 100, 101.',
    idsError: 'Enter IDs from 100 on, with commas between them.',
    onlyNote: 'New VMs are left out until you add them.',
    onNode: (node: string) => `only on ${node}`,
    keep: 'How many stay',
    keepShared: (id: string) =>
      `The backup server deletes the old ones, by one rule for every job to ${id}.`,
    keepOwn: 'The job itself deletes the old ones.',
    keepsAll: 'all, nothing is deleted',
    keepsStorage: 'as the storage says',
    levels: {
      last: (n: number) => `the last ${n}`,
      daily: (n: number) => (n === 1 ? '1 day' : `${n} days`),
      weekly: (n: number) => (n === 1 ? '1 week' : `${n} weeks`),
      monthly: (n: number) => (n === 1 ? '1 month' : `${n} months`),
      yearly: (n: number) => (n === 1 ? '1 year' : `${n} years`),
    },
  },
  data: 'Data to back up (TB)',
  dataHint: 'All disks of the VMs together. Empty: StrataProx counts it.',
  change: 'Change per day (%)',
  changeHint: 'Usually 1 to 5 %. A backup server stores only that.',
  night: {
    title: 'The night of the backup server',
    steps: {
      backup: 'back up',
      prune: 'delete the old ones',
      gc: 'free their space',
      sync: 'copy elsewhere',
    },
    verify: (when: string) => `Checks every new backup: ${when}`,
    edit: 'Change the times',
    unknown: 'The times are known once StrataProx reads the backup server.',
    labels: {
      prune: 'Delete the old ones',
      gc: 'Free their space',
      sync: 'Copy to the other place',
      verify: 'Check the backups',
    },
    hint: 'Two of them at once slow each other down. Leave at least an hour between them, more with a lot of data.',
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { FitLink } from '../../lib/customerFit.ts';

/** English texts — namespace "fit": how the clusters of a customer get along. */
export const fit = {
  title: 'How the clusters fit together',
  compared: 'Compared',
  comparedHint:
    'Clusters that belong together. Leave out a test lab or a second version of a design: everything in it would be double.',
  link: 'They are',
  linkHint:
    'Connected by a line or VPN, their networks have to differ. On the same switches, single addresses and VLANs count too.',
  links: {
    none: 'not connected',
    line: 'connected by a line or VPN',
    lan: 'on the same switches',
  } satisfies Record<FitLink, string>,
  askLink: 'How are they connected? Only then can addresses, networks and backups be compared.',
  tooFew: 'Tick two or more to compare them.',
  partial: 'Not every project of this customer is compared: some are not for you to see.',
  well: 'Nothing gets in the way.',
  accepted: (n: number) => (n === 1 ? '1 accepted' : `${n} accepted`),
  acceptedBy: (who: string, day: string) =>
    who ? `accepted by ${who} on ${day}` : `accepted on ${day}`,
  accept: 'Accept',
  revoke: 'No longer accept',
  open: (project: string) => `Open ${project}`,
  more: (n: number) => `and ${n} more`,
  failed: 'That could not be saved. Try again.',
  findings: {
    backup: {
      title: 'Two clusters mix their backups',
      text: (ids: number) =>
        `They write into the same place on the backup server, and backups are told apart by the VM ID only.${ids === 0 ? ' As soon as two VMs have the same ID, their backups are one.' : ids === 1 ? ' 1 ID exists in both.' : ` ${ids} IDs exist in both.`} Give each cluster a namespace of its own.`,
    },
    backupRoot: {
      title: 'One cluster’s backup rules reach into the others',
      text: 'It has no namespace, so its rule for deleting old backups counts for the whole datastore, also for the namespaces of the others. The shorter rule wins. Give it a namespace, too.',
    },
    backupSpace: {
      title: 'The backup server is too small for all of them',
      text: (need: string, has: string) =>
        `Together they usually need about ${need}, and the datastore has ${has}. Each design by itself only counts its own backups.`,
    },
    backupNight: {
      title: 'Their backups run at the same time',
      text: 'Less than an hour apart, on one backup server: both take longer. An hour or two between them is enough.',
    },
    storage: {
      title: 'Several clusters use one storage',
      text: 'Proxmox VE names disks by the VM ID, so two clusters must never have the same share or LUN. Give each its own.',
    },
    address: {
      title: 'Addresses are used twice',
      text: 'On the same switches, two devices with one address take turns in being reached.',
    },
    network: {
      title: 'The same network is in several places',
      text: 'A router can send an address only one way, so these cannot reach each other.',
    },
    vlan: {
      title: 'One VLAN number for different networks',
      text: 'On the same switches they become one network: what is meant to be apart hears each other.',
    },
    host: {
      title: 'Servers have the same names',
      text: 'It works, but messages and the Proxmox Datacenter Manager do not tell them apart.',
    },
    cluster: {
      title: 'Clusters have the same name',
      text: 'It works, but nobody can tell them apart by it. The name cannot be changed later.',
    },
    vmid: {
      title: 'VMs have the same ID',
      text: 'It works as long as each stays in its cluster. A VM that moves needs another ID then.',
    },
  },
  vlan: (id: string) => `VLAN ${id}`,
  uses: { guests: 'VMs', oob: 'Remote maintenance' },
  table: {
    title: 'Side by side',
    free: 'Free for the next',
    rows: {
      servers: 'Servers',
      management: 'Management',
      vm: 'Networks of the VMs',
      vmid: 'VM IDs',
      pbs: 'Backup server',
      night: 'Backups at',
      manager: 'Datacenter Manager',
    },
    nothing: '–',
  },
  start: {
    title: 'Starts with what is free',
    text: (n: number) =>
      n === 1
        ? 'This customer has another cluster. So that the two never get in each other’s way, this design begins with:'
        : `This customer has ${n} other clusters. So that they never get in each other’s way, this design begins with:`,
    values: (net: string, server: string, ids: string) =>
      `networks ${net}, servers ${server} …, VM IDs ${ids}.`,
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Placeholder } from '../../engine/snippets.ts';

/** English texts — namespace "snippets" (components/snippets): commands somebody keeps. */
export const snippets = {
  title: 'Snippets',
  intro:
    'Commands and scripts you need again. What stands in the plan of this project is filled in by itself.',
  onlyService: 'Snippets are kept by the self-hosted StrataProx only.',
  runs: 'StrataProx shows and copies them. It never runs them.',
  add: 'New snippet',
  none: 'There is none yet.',
  example: 'Begin with an example',
  exampleTitle: 'Errors of today on a server',
  exampleNote: 'Shows the last 50 errors in the log.',
  noneFor: 'Nothing fits. Change what you look for.',
  find: 'Search the snippets',
  onlyTag: 'Show only one tag',
  every: 'All',
  forAll: 'for all customers',
  only: (customer: string) => `only ${customer}`,
  by: (who: string, day: string) => (who ? `${who}, ${day}` : day),
  fillFor: 'Fill in for',
  eachServer: 'every server, one after the other',
  copy: 'Copy',
  copied: 'Copied',
  copyFirst: 'Fill in what is missing first',
  edit: 'Change',
  remove: 'Delete',
  removeConfirm: (title: string) => `Delete “${title}”? That cannot be undone.`,
  notInPlan: (name: string) => `${name}: not in the plan`,
  form: {
    new: 'New snippet',
    title: 'What it does',
    whose: 'For whom',
    allCustomers: 'All customers, only your team sees it',
    text: 'Commands',
    insert: 'Put in from the plan',
    insertText:
      'A click puts it where the cursor is. “Ask each time” is for what is in no plan, such as a VM ID: give it a name.',
    ask: 'Ask each time',
    askName: 'Name',
    empty: 'not in this plan',
    note: 'Note (optional)',
    noteHint: 'What to look out for, or where it comes from.',
    tags: 'Tags (optional)',
    tagsHint: 'Separated by commas, such as: updates, ceph',
    secret:
      'This looks like a password or a key. Everybody who sees the snippet sees it, and it is in the backup. Write {?Password} instead: then it is asked for each time.',
    save: 'Save',
    cancel: 'Cancel',
    discard: 'What you wrote is not saved. Close it anyway?',
  },
  placeholders: {
    server: 'Name of the chosen server',
    'server-ip': 'Its management address',
    servers: 'Names of all servers',
    'server-ips': 'Management addresses of all servers',
    cluster: 'Name of the cluster',
    domain: 'Domain',
    gateway: 'Gateway of the management network',
    dns: 'DNS server',
    storage: 'Storage of new VMs',
    'backup-server': 'Address of the backup server',
    'backup-storage': 'Backup server as a storage in Proxmox VE',
    'backup-store': 'Datastore on the backup server',
    today: 'Date of today',
  } satisfies Record<Placeholder, string>,
};

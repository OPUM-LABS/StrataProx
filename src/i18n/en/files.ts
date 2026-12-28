import type { FileKind } from '../../lib/fileTypes.ts';

/** English texts — namespace "files" (components/files): what is kept for customers and projects. */
export const files = {
  title: 'Files',
  intro:
    'What belongs to this project: the signed handover record, delivery notes, older documents.',
  ofCustomer: 'Everything that is kept for this customer and their projects.',
  onlyService: 'Files are kept by the self-hosted StrataProx only.',
  notYet: 'StrataProx does not keep this project yet. That happens by itself in a moment.',
  /** Shown on the page of a project. */
  toCustomer: (customer: string) => `All files of ${customer}`,
  more: 'They stay in this StrataProx, are in its backup and never in a shared link. Whoever may see the customer or the project sees them too. Do not keep passwords in them.',
  add: 'Add files',
  drop: 'or drop them here',
  limit: 'Any kind of file, up to 200 MB each.',
  adding: (name: string) => `Adding ${name} …`,
  added: (n: number) => (n === 1 ? '1 file is kept.' : `${n} files are kept.`),
  addedText:
    'What each one is was guessed from its name. The pencil changes that, and the name and a note.',
  notAdded: (name: string) => `Not added: ${name}`,
  none: 'There is nothing yet.',
  noneFor: 'Nothing fits. Change what you look for.',
  find: 'Search the files',
  allKinds: 'All kinds',
  kind: 'What it is',
  kinds: {
    handover: 'Handover',
    delivery: 'Delivery note',
    contract: 'Contract, offer or invoice',
    before: 'From before StrataProx',
    picture: 'Picture',
    other: 'Other',
  } satisfies Record<FileKind, string>,
  record: 'signed handover record',
  by: (who: string) => `by ${who}`,
  open: (name: string) => `Open ${name}`,
  download: 'Download',
  edit: 'Change',
  remove: 'Remove',
  name: 'Name',
  belongs: 'Belongs to',
  customerItself: (customer: string) => `${customer}, no single project`,
  note: 'Note',
  noteHint: 'For example the serial numbers on it, or until when the warranty lasts.',
  save: 'Save',
  cancel: 'Cancel',
  removed: (n: number) => `Removed (${n})`,
  removedText: 'They can be brought back for 30 days, then they are deleted for good.',
  removedOn: (day: string, who: string) => `removed on ${day}${who && ` by ${who}`}`,
  back: 'Bring back',
  purge: 'Delete for good',
  purgeConfirm: (name: string) => `Delete “${name}” for good? That cannot be undone.`,
  missing: {
    title: 'The folder of the files is not there',
    text: 'StrataProx keeps files, but finds an empty or another folder. Most often a network share is not mounted. Nothing is lost by that: as soon as the folder is back, everything is here again.',
    begin: 'Use the folder as it is now',
    beginConfirm:
      'Only do this if you changed the folder on purpose. The files in the earlier folder are then no longer shown here. Go on?',
  },
  denied: {
    title: 'StrataProx may not write into the folder of the files',
    text: 'Those there are can be read, but none can be added. The folder has to belong to the user StrataProx runs as, with Docker user 1000.',
  },
  /** In the list for the handover. */
  signed: {
    add: 'Add the signed record',
    other: 'Add another one',
    kept: 'Signed record:',
  },
};

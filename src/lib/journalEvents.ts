// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Given } from './rights.ts';
import type { UserRole } from './serviceTypes.ts';

/** The log of who did what (service/journal.ts): what there is to be written in it, by kind. */
export const JOURNAL = {
  signIns: ['in', 'recovery', 'out', 'setup', 'failed', 'password', 'authenticator', 'codes', 'ended', 'unlocked', 'notUnlocked'], // prettier-ignore
  people: ['userAdded', 'userRole', 'userInvited', 'userRemoved', 'ownName'],
  customers: ['customerAdded', 'customerRemoved', 'customerRenamed', 'customerNumbered', 'customerMail', 'customerLogo', 'customerStart', 'projectMoved', 'connectionMoved', 'fitChanged', 'fitAccepted', 'fitTakenBack'], // prettier-ignore
  projects: ['projectAdded', 'projectChanged', 'clusterTaken', 'changeBegun', 'changeDone', 'changeDropped', 'recordSigned', 'recordBack', 'planApproved', 'approvalBack', 'projectNumbered', 'projectDeleted', 'versionRestored', 'versionNamed', 'projectBack', 'projectPurged'], // prettier-ignore
  files: ['fileAdded', 'fileChanged', 'fileRemoved', 'fileBack', 'filePurged', 'filesFolder'],
  snippets: ['snippetAdded', 'snippetChanged', 'snippetRemoved'],
  connections: ['connectionAdded', 'connectionRenewed', 'connectionEnded', 'connectionRemoved', 'deviceEntered', 'serverRead', 'readStopped', 'serverLooked', 'clusterRead', 'oldVmsRead'], // prettier-ignore
  servers: ['script', 'scriptAnswered', 'scriptStopped', 'guestCreated', 'guestTried', 'roundStep'],
  staging: ['deployStarted', 'deployOpened', 'deployClosed', 'deployEnded', 'deployConnected', 'deployKey', 'installPassword', 'machineAssigned', 'machineReleased', 'isoDownloaded', 'isoUploaded', 'isoBuilt', 'isoRemoved', 'dhcpOn', 'dhcpOff', 'witnessPrepared', 'witnessReady', 'backupLater', 'readingStarted', 'readingEnded'], // prettier-ignore
  security: ['holesOn', 'holesOff', 'holeAccepted', 'holeTakenBack'],
  backups: ['backupMade', 'backupFetched', 'backupUploaded', 'backupOpened', 'backupRestored', 'backupDeleted', 'backupOn', 'backupOff', 'backupPassphrase', 'backupTarget', 'backupTargetOff'], // prettier-ignore
  settings: ['mailChanged', 'mailOff', 'mailTested', 'channelAdded', 'channelChanged', 'channelTested', 'channelRemoved', 'licenceAdded', 'licenceRemoved', 'brandChanged', 'startChanged', 'schedule', 'zone', 'certificate', 'certificateOwn', 'newerOn', 'newerOff'], // prettier-ignore
} as const;

export type JournalKind = keyof typeof JOURNAL;
export type JournalEvent = (typeof JOURNAL)[JournalKind][number];
export const JOURNAL_KINDS = Object.keys(JOURNAL) as JournalKind[];
const KIND_OF = new Map<string, JournalKind>(
  JOURNAL_KINDS.flatMap((k) => JOURNAL[k].map((e) => [e, k] as const)),
);
/** null = one of a newer version. */
export const kindOf = (event: string): JournalKind | null => KIND_OF.get(event) ?? null;

/** What somebody did, without who and when. Never a password, a key or an answer to a script. */
export interface Deed {
  event: JournalEvent;
  /** Names as they were then: what it was about may be gone. */
  project?: string;
  projectName?: string;
  customer?: string;
  customerName?: string;
  /** A server, a person, an ISO … */
  about?: string;
  /** A step, a time, a new name …, depending on the event. */
  detail?: string;
  /** Settings of a project that differ (engine/whatChanged.ts). */
  keys?: string[];
  /** Only looked, changed nothing. */
  dry?: true;
  /** Somebody who was given rights, with these. `name` '' = every customer. */
  role?: UserRole;
  rights?: { customer?: string; name: string; right: Given }[];
}

export interface JournalEntry extends Deed {
  id: string;
  at: string;
  /** Several in a row are one entry: the last one. */
  until?: string;
  count?: number;
  /** The name they sign in with; '' = nobody was signed in. */
  user: string;
  address: string;
  /** `Firefox, macOS`; '' = unknown. */
  browser: string;
  /** It was not allowed, so nothing happened. */
  refused?: true;
  /** The customer has left, and with them what it was about. */
  gone?: true;
}

export interface JournalState {
  /** The newest first. */
  entries: JournalEntry[];
  /** There were more than are sent. */
  more: boolean;
  /** What the first account is called; '' = as it signs in. */
  first: string;
}

/** Days the page can look back; the service keeps a year. */
export const JOURNAL_DAYS = [7, 30, 90, 366] as const;

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { UserRole } from './serviceTypes.ts';

/** What the self-hosted service and the page tell each other about the backup of StrataProx itself. */

/** In the order they are chosen; `deployments` are those that are still open. */
export const BACKUP_PARTS = [
  'projects',
  'files',
  'connections',
  'people',
  'settings',
  'log',
  'deployments',
] as const;
export type BackupPart = (typeof BACKUP_PARTS)[number];

/**
 * `auto`: by the schedule. `manual`: made by somebody, so never deleted by itself. `restore` and
 * `update`: made by StrataProx before it does that. `upload`: brought here from another place.
 */
export const BACKUP_KINDS = ['auto', 'manual', 'restore', 'update', 'upload'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

/**
 * How many of those by the schedule stay: the newest `last`, and beyond them the newest one of each
 * of the last `weeks` and `months`.
 */
export interface BackupKeep {
  last: number;
  weeks: number;
  months: number;
}
export const BACKUP_TIME_DEFAULT = '03:30';
export const BACKUP_KEEP_DEFAULT: BackupKeep = { last: 7, weeks: 4, months: 6 };
/** A passphrase that is written down once can be long. */
export const BACKUP_PASSPHRASE_MIN = 12;

export interface BackupFile {
  name: string;
  at: string;
  kind: BackupKind;
  size: number;
  parts: BackupPart[];
  /** Only some projects are in it. */
  some?: true;
  /** Since when the passphrase was set that opens it. */
  passphraseSince: string;
  /** It is not the one that is set now. */
  otherPassphrase?: true;
  /** Which build made it. */
  build: string;
  /** It cannot be read: cut off, damaged or no backup at all. */
  damaged?: true;
}

/** Why a backup or its copy did not work. */
export type BackupProblem =
  | 'folder'
  | 'room'
  | 'check'
  | 'failed'
  /** The backup is made, without the files of customers: their folder is not there. */
  | 'files'
  /** Of the copy on another computer. */
  | 'unreachable'
  | 'hostKey'
  | 'denied'
  | 'copy';

export interface BackupResult {
  at: string;
  /** null = it went well. */
  problem: BackupProblem | null;
  detail?: string;
}

/** Another computer that gets a copy of every backup over SFTP. */
export interface BackupTarget {
  address: string;
  user: string;
  folder: string;
  fingerprint: string;
  /** The key that has to be allowed there. */
  key: string;
  last: BackupResult | null;
}

/**
 * How well StrataProx itself is prepared for a loss: `here` only on its own disk, `later` the first
 * backup is still to come, `old` the last one or its copy did not work.
 */
export type BackupStanding = 'ok' | 'here' | 'missing' | 'old' | 'later';

export interface BackupState {
  on: boolean;
  at: string;
  keep: BackupKeep;
  /** Since when a passphrase is set; null = none yet, so nothing can be backed up. */
  passphraseSince: string | null;
  folder: string;
  /** It lies on the same disk as the data, so it is lost together with it. */
  sameDisk: boolean;
  /** Free room there, in bytes; null = not known. */
  free: number | null;
  /** Newest first. */
  files: BackupFile[];
  /** The last one by the schedule. */
  last: BackupResult | null;
  working: 'making' | 'opening' | 'restoring' | 'copying' | null;
  target: BackupTarget | null;
  /**
   * The files of customers, which lie in the backup folder one by one. `kept` of `count` are there;
   * null = this StrataProx keeps none.
   */
  kept: { count: number; size: number; kept: number } | null;
  /** Unlocked for changes, in seconds. */
  unlocked: number;
  /** A backup that is open for a restore. */
  opened: RestoreView | null;
}

/** `gone`: it was deleted here since. `older`: the backup has an earlier version of the one here. */
export type RestoreState = 'new' | 'same' | 'older' | 'newer' | 'different' | 'gone';

export interface RestoreCustomer {
  id: string;
  name: string;
  state: Extract<RestoreState, 'new' | 'same' | 'different' | 'gone'>;
}
export interface RestoreProject {
  id: string;
  name: string;
  /** By its ID in the backup. */
  customer: string;
  state: RestoreState;
  savedAt: string;
  /** Of the one that is here now. */
  hereAt?: string;
  hereName?: string;
}
export interface RestoreConnection {
  id: string;
  name: string;
  address: string;
  state: 'new' | 'here';
  /** Kept nights that are missing here. */
  nights: number;
}
export interface RestorePerson {
  name: string;
  role: UserRole;
  /** `here`: keeps the login and the rights of today, whatever the backup says. */
  state: 'new' | 'here';
  /** Had a login when the backup was made, and was not only invited. */
  ready: boolean;
}
export const RESTORE_SETTINGS = [
  'zone',
  'night',
  'mail',
  'channels',
  'brand',
  'start',
  'holes',
  'certificate',
  'plan',
] as const;
export type RestoreSetting = (typeof RESTORE_SETTINGS)[number];

export interface RestoreView {
  name: string;
  at: string;
  build: string;
  parts: BackupPart[];
  some: boolean;
  /** Nothing is here yet that a restore could collide with. */
  fresh: boolean;
  customers: RestoreCustomer[];
  projects: RestoreProject[];
  connections: RestoreConnection[];
  /**
   * The key that reads the servers. `same`: they answer at once. `take`: the one of the backup is
   * taken, as nothing is connected here. `other`: each has to be connected again.
   */
  key: 'same' | 'take' | 'other';
  people: RestorePerson[];
  /** Nobody else can sign in here yet, so the logins of then may come back. */
  logins: boolean;
  settings: { id: RestoreSetting; state: 'new' | 'same' | 'different' }[];
  /** Entries of the log that are missing here. */
  log: number;
  /** Files that are missing here, and of those the ones whose bytes are nowhere to be found. */
  files: { count: number; size: number; lost: number };
  /** Snippets that are missing here. */
  snippets: number;
  deployments: { id: string; project: string; hosts: string[] }[];
}

/** What is taken from the backup; whatever is not named stays as it is here. */
export interface RestoreChoice {
  customers: string[];
  projects: Record<string, 'backup' | 'both'>;
  connections: string[];
  people: Record<string, 'login' | 'invite'>;
  settings: RestoreSetting[];
  log: boolean;
  files: boolean;
  snippets: boolean;
  deployments: string[];
}

export interface RestoreDone {
  /** The backup of before, to go back. */
  before: string;
  /** How whoever did it signs in now, beside the backup: as then, otherwise, or not in it. */
  own: 'same' | 'other' | 'none';
  /** Codes that are shown only this once. */
  invited: { name: string; code: string; until: string }[];
  counts: { projects: number; customers: number; connections: number; people: number; settings: number; files: number; snippets: number }; // prettier-ignore
  /** What could not be taken, by name. */
  failed: {
    what: 'project' | 'connection' | 'person' | 'setting' | 'deployment' | 'file';
    name: string;
  }[];
}

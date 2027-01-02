// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Right } from './rights.ts';

/** What the self-hosted service and the page tell each other about the files of customers. */

/** What a file is, in the order they are offered. */
export const FILE_KINDS = [
  'handover',
  'delivery',
  'contract',
  'before',
  'picture',
  'other',
] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const isFileKind = (v: unknown): v is FileKind =>
  (FILE_KINDS as readonly unknown[]).includes(v);

/** Those a browser can show without running anything in them; everything else is only downloaded. */
export const SHOWN_TYPES = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
} as const;
export type ShownType = keyof typeof SHOWN_TYPES;

export const FILE_MAX = 200 * 1024 * 1024;
export const FILE_NAME_MAX = 180;
export const FILE_NOTE_MAX = 500;
/** So long a removed one can be brought back. */
export const FILE_REMOVED_DAYS = 30;

/** So many days before the end of a contract it becomes a task. */
export const FILE_WARNS = [0, 30, 90] as const;
export type FileWarn = (typeof FILE_WARNS)[number];
export const FILE_WARN: FileWarn = 30;
/** `server-2`, `switch-0`, `rack-a0`, `rack.3`, `order` or `change-<when it began>`. */
export const PLACE_KEY = /^[A-Za-z][\w.:-]{0,99}$/;
export const PLACE_NAME_MAX = 80;

/** What in the project it belongs to, with the name that had then (lib/filePlace.ts). */
export interface FilePlace {
  key: string;
  /** '' = it had none of its own. */
  name: string;
}

export interface FileInfo {
  id: string;
  customer: string;
  /** Of one project of the customer; missing = of the customer. */
  project?: string;
  name: string;
  size: number;
  kind: FileKind;
  note?: string;
  /** What it is by its first bytes. */
  type?: ShownType;
  at: string;
  /** Who put it here; only for colleagues. */
  by?: string;
  /** The signed handover record of its project. */
  record?: true;
  /** Missing = of the project as a whole. */
  of?: FilePlace;
  /** The day a contract or a warranty ends, YYYY-MM-DD. */
  until?: string;
  /** Missing = `FILE_WARN`. */
  warn?: FileWarn;
  /** Somebody dealt with the end: no task any more. */
  settled?: true;
  removed?: { at: string; by?: string };
}
export interface ListedFile extends FileInfo {
  right: Right;
}

/**
 * `missing`: the folder has not the files that are known, as when a network share is not mounted.
 * `denied`: nothing can be written there.
 */
export type FolderState = 'ok' | 'missing' | 'denied';

export interface FileList {
  state: FolderState;
  /** The newest first, the removed ones too. */
  files: ListedFile[];
}
/** Everything somebody may see that has an end nobody has dealt with. */
export interface FileEnds {
  files: ListedFile[];
}
/** For administrators. */
export interface FileStanding {
  state: FolderState;
  folder: string;
  count: number;
  size: number;
  /** Free room there in bytes; null = not known. */
  free: number | null;
}

/** What comes with an upload. */
export interface NewFile {
  customer: string;
  project?: string;
  name: string;
  kind: FileKind;
  record?: true;
  of?: FilePlace;
}
/** What can be changed afterwards; a missing one stays as it is. */
export interface FileChange {
  id: string;
  /** Name and note as they were when the form was opened: another state meanwhile is not written over. */
  was?: { name: string; note: string };
  name?: string;
  kind?: FileKind;
  note?: string;
  /** '' = of the customer, no longer of a project. */
  project?: string;
  /** null = of the project as a whole. */
  of?: FilePlace | null;
  /** '' = no end. Another day is a new end to think of. */
  until?: string;
  warn?: FileWarn;
  settled?: boolean;
}

/** What a file most likely is, by its name; the person can change it. */
export function guessKind(name: string): FileKind {
  const n = name.toLowerCase();
  if (/handover|(?:ü|ue)bergabe|abnahme/.test(n)) return 'handover';
  if (/deliver|liefer|packing/.test(n)) return 'delivery';
  if (/contract|vertrag|offer|offerte|angebot|invoice|rechnung|agreement|warrant|garantie/.test(n))
    return 'contract';
  return /\.(png|jpe?g|webp|gif|heic)$/.test(n) ? 'picture' : 'other';
}

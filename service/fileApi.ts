// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Readable } from 'node:stream';
import {
  FILE_KINDS,
  isFileKind,
  type FileChange,
  type FileEnds,
  type FileInfo,
  type FilePlace,
  type FileWarn,
  type FileList,
  type FileStanding,
  type ListedFile,
  type NewFile,
} from '../src/lib/fileTypes.ts';
import { hasEnd } from '../src/lib/fileEnds.ts';
import type { Deed } from '../src/lib/journalEvents.ts';
import type { Right } from '../src/lib/rights.ts';
import type { Customers } from './customers.ts';
import type { FileStore, KeptFile } from './fileStore.ts';
import type { Projects } from './projects.ts';
import type { Scope } from './scope.ts';
import { ServiceError } from './servers.ts';

/**
 * Requests under `/api/files`. A file of a project is seen and changed by whoever may do so with
 * the project, one of the customer by whoever may with the customer. What is not theirs gets the
 * same answer as what is not there.
 */

export interface FileContext {
  files: FileStore;
  customers: Customers;
  projects: Projects;
  scope: Scope;
  /** Who asks, when several people can sign in. */
  by?: string | undefined;
}

type Given = Record<string, unknown>;
const text = (given: Given, name: string) => (typeof given[name] === 'string' ? given[name] : '');

function placeIn(v: unknown): FilePlace {
  const given = Object(v) as Given;
  return { key: text(given, 'key'), name: text(given, 'name') };
}

function rightOf({ customers, scope }: FileContext, f: KeptFile): Right | null {
  if (!customers.has(f.customer)) return null;
  if (!f.project) return scope.customer(f.customer);
  // Out of step, as after a restore of only one of them: not for others until that is clear.
  if (customers.ofProject(f.project) !== f.customer) return scope.admin ? 'edit' : null;
  return scope.project(f.project);
}
const colleague = ({ scope }: FileContext, f: KeptFile) =>
  f.project ? scope.notes(f.project) : scope.team(f.customer);

/** Offers and prices are for the own team, as on the order list; the page of the people says so (round 29). */
const isPrivate = (x: FileContext, f: KeptFile): boolean =>
  f.kind === 'contract' && !colleague(x, f);

/** The file, when they may do that with it. */
function mine(x: FileContext, id: string, needed: Right): KeptFile {
  const f = x.files.get(id);
  const right = rightOf(x, f);
  if (!right || isPrivate(x, f)) throw new ServiceError('notFound');
  if (needed === 'edit' && right !== 'edit') throw new ServiceError('denied');
  // What was removed is only for whoever may bring it back.
  if (f.removed && right !== 'edit') throw new ServiceError('notFound');
  return f;
}

/** Whether they may put something there; the customer it is of. */
function place(x: FileContext, customer: string, project: string) {
  const { customers, projects, scope } = x;
  if (project) {
    const right = scope.project(project);
    if (!right || !projects.ids().includes(project) || customers.ofProject(project) !== customer)
      throw new ServiceError('notFound');
    if (right !== 'edit') throw new ServiceError('denied');
    return;
  }
  if (!customers.has(customer) || !scope.seesCustomer(customer)) throw new ServiceError('notFound');
  if (scope.customer(customer) !== 'edit') throw new ServiceError('denied');
}

/** As they may see it; empty = not at all. */
function shown(x: FileContext, f: KeptFile): ListedFile[] {
  const right = rightOf(x, f);
  if (!right || isPrivate(x, f) || (f.removed && right !== 'edit')) return [];
  const { by, removed, ...rest } = f;
  const who = colleague(x, f);
  const info: FileInfo & { sha256?: string } = {
    ...{ ...rest, ...(!who && { note: '' }), ...(by && who && { by }) },
    ...(removed && {
      removed: { at: removed.at, ...(removed.by && who && { by: removed.by }) },
    }),
  };
  delete info.sha256;
  return [{ ...info, right }];
}

function listed(x: FileContext, customer: string): FileList {
  if (!x.customers.has(customer) || !x.scope.seesCustomer(customer))
    throw new ServiceError('notFound');
  const files = x.files.list((f) => f.customer === customer).flatMap((f) => shown(x, f));
  return { state: x.files.folder(), files };
}

/** null = no such path. `given` null = only looks. */
export function fileApi(
  x: FileContext,
  path: string,
  given: Given | null,
): FileList | FileStanding | FileEnds | object | null {
  const { files, scope } = x;
  if (!given) {
    if (path === '') return scope.admin ? files.standing() : null;
    if (path === 'ends') return { files: files.list(hasEnd).flatMap((f) => shown(x, f)) };
    return /^(own|[0-9a-f]{12})$/.test(path) ? listed(x, path) : null;
  }
  const id = text(given, 'id');
  switch (path) {
    case 'change': {
      const f = mine(x, id, 'edit');
      const change: FileChange = { id };
      const was = given.was as { name?: unknown; note?: unknown } | undefined;
      if (typeof was?.name === 'string' && typeof was.note === 'string')
        change.was = { name: was.name, note: was.note };
      if (typeof given.name === 'string') change.name = given.name;
      if (typeof given.note === 'string') change.note = given.note;
      if (given.kind !== undefined) {
        if (!isFileKind(given.kind)) throw new ServiceError('input');
        change.kind = given.kind;
      }
      if (given.of !== undefined) change.of = given.of === null ? null : placeIn(given.of);
      if (typeof given.until === 'string') change.until = given.until;
      if (typeof given.warn === 'number') change.warn = given.warn as FileWarn;
      if (typeof given.settled === 'boolean') change.settled = given.settled;
      if (typeof given.project === 'string' && given.project !== (f.project ?? '')) {
        place(x, f.customer, given.project);
        change.project = given.project;
      }
      files.change(change);
      return {};
    }
    case 'remove':
      mine(x, id, 'edit');
      files.remove(id, x.by);
      return {};
    case 'back':
      mine(x, id, 'edit');
      files.back(id);
      return {};
    // For good, and which folder is the right one: only whoever looks after StrataProx.
    case 'purge':
      if (!scope.admin) throw new ServiceError('denied');
      mine(x, id, 'edit');
      files.purge(id);
      return {};
    case 'begin':
      if (!scope.admin) throw new ServiceError('denied');
      files.begin();
      return {};
    default:
      return null;
  }
}

/** What a page sends along with the bytes, in one header: a name does not belong into an address. */
export function newFileFrom(header: string | string[] | undefined): NewFile {
  let v: Given;
  try {
    v = Object(
      JSON.parse(Buffer.from(String(header ?? ''), 'base64url').toString('utf8')),
    ) as Given;
  } catch {
    throw new ServiceError('input');
  }
  const kind = FILE_KINDS.find((k) => k === v.kind);
  if (!kind) throw new ServiceError('input');
  return {
    ...{ customer: text(v, 'customer'), name: text(v, 'name'), kind },
    ...(text(v, 'project') && { project: text(v, 'project') }),
    ...(v.record === true && { record: true as const }),
    ...(v.of !== undefined && { of: placeIn(v.of) }),
  };
}

/** Keeps a file somebody sends. What there is to say about it in the log. */
export async function takeFile(
  x: FileContext,
  about: NewFile,
  from: Readable,
  size: number,
): Promise<{ id: string; deed: Deed }> {
  place(x, about.customer, about.project ?? '');
  const f = await x.files.add(from, size, about, x.by);
  return { id: f.id, deed: fileDeed(x, 'fileAdded', f) };
}

export const fileDeed = (
  { projects }: Pick<FileContext, 'projects'>,
  event: Deed['event'],
  f: FileInfo,
): Deed => ({
  ...{ event, customer: f.customer, about: f.name },
  ...(f.project && { project: f.project, projectName: projects.nameOf(f.project) }),
});

/** One of them, to show it or to keep it. */
export function fetchFile(x: FileContext, id: string) {
  mine(x, id, 'view');
  return x.files.open(id);
}
/** What a browser calls it, also with letters no header can have. */
export const disposition = (how: 'inline' | 'attachment', name: string): string => {
  const plain = name.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\%;]/g, '_') || 'file'; // prettier-ignore
  const full = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); // prettier-ignore
  return `${how}; filename="${plain}"; filename*=UTF-8''${full}`;
};

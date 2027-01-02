// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { FileChange, FileEnds, FileInfo, FileList, NewFile } from './fileTypes.ts';
import { postJson, readJson, failureOf, ServiceFailure } from './serviceApi.ts';
import type { ServiceErrorCode } from './serviceTypes.ts';

/** Requests about the files of customers and projects (service/fileApi.ts). */

export const filesOf = (customer: string) => readJson<FileList>(`files/${customer}`);
export const fileEnds = () => readJson<FileEnds>('files/ends');
export const changeFile = (change: FileChange) => postJson('files/change', change);
export const removeFile = (id: string) => postJson('files/remove', { id });
export const bringBackFile = (id: string) => postJson('files/back', { id });
export const purgeFile = (id: string) => postJson('files/purge', { id });
/** The folder there is now is the right one. */
export const beginFolder = () => postJson('files/begin', {});

export const fileAddress = (f: Pick<FileInfo, 'id'>, show = false) =>
  `./api/files/file/${f.id}${show ? '?show' : ''}`;

/** What it is goes in a header: a name of a customer does not belong into an address. */
function packed(about: NewFile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(about));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The browser sends it as it is, without holding all of it. */
export async function uploadFile(file: File, about: NewFile): Promise<string> {
  let r: Response;
  try {
    r = await fetch('./api/files/upload', {
      ...{ method: 'POST', body: file, cache: 'no-store' },
      headers: { 'x-strataprox-file': packed(about) },
    });
  } catch {
    throw new ServiceFailure('offline');
  }
  const answer = (await r.json().catch(() => ({}))) as { id?: string; error?: ServiceErrorCode };
  if (r.ok) return answer.id ?? '';
  throw failureOf(r.status, answer.error);
}

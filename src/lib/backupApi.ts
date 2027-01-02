// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BackupKeep, BackupPart, BackupResult, BackupState, RestoreChoice, RestoreDone } from './backupTypes.ts'; // prettier-ignore
import { postJson, readJson, failureOf, ServiceFailure } from './serviceApi.ts';
import type { ServiceErrorCode } from './serviceTypes.ts';

/** Requests of the page “Backup of StrataProx” (service/backupApi.ts). */

export const backupState = () => readJson<BackupState>('backup');
export const setBackupPlan = (plan: {
  on: boolean;
  at: string;
  keep: BackupKeep;
  folder: string;
}) => postJson('backup/plan', plan);
export const setBackupPassphrase = (passphrase: string) =>
  postJson('backup/passphrase', { passphrase });
/** `projects` null = every one. */
export const makeBackup = (parts: readonly BackupPart[], projects: readonly string[] | null) =>
  postJson<{ name: string }>('backup/make', { parts, projects });
export const removeBackup = (name: string) => postJson('backup/remove', { name });
export const openBackup = (name: string, passphrase: string) =>
  postJson('backup/open', { name, passphrase });
export const closeBackup = () => postJson('backup/close', {});
export const restoreBackup = (name: string, suffix: string, choice: RestoreChoice) =>
  postJson<RestoreDone>('backup/restore', { name, suffix, ...choice });
export const backupFile = (name: string) => `./api/backup/file/${name}`;

export const scanTarget = (address: string) =>
  postJson<{ hostKey: string; fingerprint: string; line: string }>('backup/target/scan', {
    address,
  });
export const setTarget = (target: {
  address: string;
  user: string;
  folder: string;
  hostKey: string;
  password: string;
}) => postJson('backup/target', target);
export const targetOff = () => postJson('backup/target/off', {});
export const copyNow = async () => {
  const { result } = await postJson<{ result: BackupResult | null }>('backup/target/copy', {});
  if (result?.problem) throw new ServiceFailure('backupCopy');
};
export const targetList = async () =>
  (await postJson<{ names: string[] }>('backup/target/list', {})).names;
export const fetchFromTarget = (name: string) => postJson('backup/target/fetch', { name });

/** A file can be larger than what a page keeps in memory: the browser sends it as it is. */
export async function uploadBackup(file: File): Promise<string> {
  let r: Response;
  try {
    r = await fetch('./api/backup/upload', { method: 'POST', body: file, cache: 'no-store' });
  } catch {
    throw new ServiceFailure('offline');
  }
  const answer = (await r.json().catch(() => ({}))) as { name?: string; error?: ServiceErrorCode };
  if (r.ok) return answer.name ?? '';
  throw failureOf(r.status, answer.error);
}

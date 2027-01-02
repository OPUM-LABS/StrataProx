// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** Ticked or planned is not done: what the servers say weighs more, in every paper. Pure. */

/** The servers whose last read still let somebody in over SSH with a password. */
export const takesPasswords = (reads: Record<string, ServerFacts>): string[] =>
  Object.values(currentReads(reads))
    .filter((f) => f.setup?.sshPasswords === true)
    .map((f) => f.host);

/** The design, without what a read has shown not to be so: for sentences that say how it is. */
export function asRead(
  config: ProjectConfig,
  reads: Record<string, ServerFacts> | undefined,
): ProjectConfig {
  if (!config.security.sshKeysOnly || takesPasswords(reads ?? {}).length === 0) return config;
  return { ...config, security: { ...config.security, sshKeysOnly: false } };
}

export const POWER_TEST = 'validate.power';
export const RESTORE_TEST = 'validate.restore';

/** What is known of a clean stop when the power fails: only a test shows it. */
export function powerProof({
  testResults,
  checklistState,
}: Partial<Pick<ProjectData, 'testResults' | 'checklistState'>>): 'passed' | 'failed' | null {
  const said = testResults?.[POWER_TEST]?.result;
  if (checklistState?.[POWER_TEST] === true) return 'passed';
  return said && said !== 'skipped' ? said : null;
}

export interface LastDone {
  /** `2027-01-02`. */
  day: string;
  /** What was restored; '' = nobody said. */
  name: string;
  note: string;
}
/**
 * The last restore that went well: one StrataProx led through, or one somebody wrote down under Tasks.
 * The papers knew only the first, and said of the other that none was on record (round 32).
 */
export function lastRestore({
  restoreTests,
  taskLog,
}: Partial<Pick<ProjectData, 'restoreTests' | 'taskLog'>>): LastDone | null {
  const led = (restoreTests?.done ?? []).filter((x) => x.result === 'ok').map((x) => ({ day: x.day, name: x.name, note: x.note?.trim() ?? '' })); // prettier-ignore
  const noted = (taskLog ?? []).filter((e) => e.task === 'operate.restore-test' && e.result === 'ok' && e.by !== 'read').map((e) => ({ day: e.day, name: '', note: e.note.trim() })); // prettier-ignore
  // Of one day, the one that names its guest says more.
  return [...noted, ...led].toSorted((a, b) => a.day.localeCompare(b.day)).at(-1) ?? null;
}
/** The day somebody last installed the updates; '' = nobody wrote it down. */
export const lastUpdates = ({ taskLog }: Partial<Pick<ProjectData, 'taskLog'>>): string =>
  (taskLog ?? []).filter((e) => e.task === 'operate.updates' && e.result === 'ok' && e.by !== 'read').map((e) => e.day).sort().at(-1) ?? ''; // prettier-ignore

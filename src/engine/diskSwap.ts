// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Change } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';

/** Serial numbers of the disks a server told; without those nobody could tell one from another. */
export const serialsOf = (f: Pick<ServerFacts, 'disks'> | undefined): string[] =>
  [...new Set((f?.disks ?? []).map((d) => d.serial.trim()).filter((s) => s.length > 3))].slice(0, 512); // prettier-ignore

/**
 * Whether a disk was put in since the repair of one began: that as many run as before says nothing,
 * as they ran before it as well (round 27). Null = nobody can tell.
 */
export function wasSwapped(
  change: Pick<Change, 'had'>,
  f: ServerFacts | undefined,
): boolean | null {
  const now = serialsOf(f);
  if (!change.had?.length || now.length === 0) return null;
  return now.some((s) => !change.had!.includes(s));
}

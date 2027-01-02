// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';

/** The copy of a restore test bears this name, with the number of the guest it was made of. */
const NAME = /^restore-test-\d+$/;
export const testCopyName = (guest: number): string => `restore-test-${guest}`;
export const isTestCopy = (g: Pick<LiveGuest, 'name'>): boolean => NAME.test(g.name);

/** Those that are still on the servers, as last read. */
export function testCopies(servers: Record<string, ServerFacts>): LiveGuest[] {
  const newest = Object.values(currentReads(servers))
    .filter((f) => f.guests.list !== null)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0];
  return (newest?.guests.list ?? []).filter(isTestCopy);
}

/** Numbers on the servers that no list of guests shows: copies of a test, and templates. */
export const hiddenIds = (servers: Record<string, ServerFacts>): number[] => [
  ...testCopies(servers).map((g) => g.id),
  ...Object.values(currentReads(servers)).flatMap((f) => (f.templates ?? []).map((x) => x.id)),
];

/** Deletes one, and nothing else of that number. */
export const deleteCopy = (g: Pick<LiveGuest, 'id' | 'type' | 'name'>): string => {
  const tool = g.type === 'vm' ? 'qm' : 'pct';
  return `${tool} config ${g.id} | grep ${g.name} && { ${tool} stop ${g.id}; ${tool} destroy ${g.id} --purge 1; }`;
};

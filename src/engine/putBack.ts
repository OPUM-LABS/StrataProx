// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { jobsApart } from './jobsApart.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { ChangeLog, ProjectConfig } from '../model/schema.ts';

/**
 * A disk of Ceph was taken out for a change that was cancelled: a read from after it that shows as many
 * disks on that server as before, all of them up and in, says that it was put back. Then nobody has to
 * say so by hand, and it stays open as long as it is not so (round 29). Null = no read tells.
 */
/** The command for disks that are out, as the newest read shows them; for a change without any tick. */
export const putInAgain = (
  h: Pick<ChangeLog, 'osdsWere'>,
  servers: Record<string, ServerFacts> | undefined,
): string[] => {
  // prettier-ignore
  const newest = Object.values(currentReads(servers ?? {})).filter((f) => f.cephCluster).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]; // prettier-ignore
  return (newest?.cephCluster?.osds ?? []).filter((o) => !o.in && h.osdsWere?.includes(o.id)).map((o) => `ceph osd in ${o.id}`); // prettier-ignore
};

export function putBack(
  h: Pick<ChangeLog, 'left' | 'replaced' | 'osdsWere' | 'finishedAt' | 'about'>,
  servers: Record<string, ServerFacts> | undefined,
  config?: ProjectConfig,
): boolean | null {
  // Only backup jobs: a read from after it says whether they are as the design wants them again.
  if (
    h.left &&
    h.about?.length &&
    config &&
    h.about.every((id) => /(?:^|\.)backup\.jobs?$/.test(id))
  ) {
    const since = Object.fromEntries(Object.entries(currentReads(servers ?? {})).filter(([, f]) => Date.parse(f.collectedAt) > Date.parse(h.finishedAt))); // prettier-ignore
    const apart = jobsApart(config, since, 'en');
    return apart && apart.length === 0;
  }
  // The networks of the VMs: as many as the design wants again, and none more.
  if (
    h.left &&
    h.about?.length &&
    config &&
    h.about.every((id) => /^change\.vnets$|(?:^|\.)backup\.jobs?$/.test(id))
  ) {
    // prettier-ignore
    const since = Object.values(currentReads(servers ?? {})).filter((f) => Date.parse(f.collectedAt) > Date.parse(h.finishedAt)); // prettier-ignore
    const there = new Set(since.flatMap((f) => f.live.ifaces.filter((i) => i.kind === 'bridge' && /^vnet\d+$/.test(i.name)).map((i) => i.name))); // prettier-ignore
    const wanted = config.network.stack === 'sdn' ? config.network.sdn.vnets.map((v) => v.id) : [];
    if (since.every((f) => f.live.ifaces.length === 0)) return null;
    const jobs = h.about.some((id) => id.endsWith('.job') || id.endsWith('.jobs'));
    const apart = jobs ? jobsApart(config, Object.fromEntries(since.map((f) => [f.host, f])), 'en') : []; // prettier-ignore
    return apart && apart.length === 0 && wanted.every((v) => there.has(v)) && [...there].every((v) => wanted.includes(v)); // prettier-ignore
  }
  if (h.left === undefined || h.replaced?.kind !== 'osd' || !h.osdsWere?.length) return null;
  const { host } = h.replaced;
  const since = Date.parse(h.finishedAt);
  const read = Object.values(currentReads(servers ?? {}))
    .filter((f) => f.cephCluster && Date.parse(f.collectedAt) > since)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0];
  if (!read) return null;
  const mine = read.cephCluster!.osds.filter((o) => o.host === host);
  // Nothing was ticked: a disk that failed is down, one that runs and is out was taken out.
  if (h.left === 0) return h.osdsWere.every((n) => mine.some((o) => o.id === n && (o.in || !o.up)));
  return mine.length >= h.osdsWere.length && mine.every((o) => o.up && o.in);
}

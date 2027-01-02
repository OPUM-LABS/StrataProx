// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { stable } from './mergeProjects.ts';

/**
 * Whether two copies of a project hold the same work, and differ at most in what StrataProx wrote
 * by itself: what the servers said, the sum of the guests that comes of it, and the tasks a read has
 * completed. Every edit of the design moves the date of the project, so that has to be the same.
 */
export function sameWork(a: ProjectData, b: ProjectData): boolean {
  if (a.config.meta.updatedAt !== b.config.meta.updatedAt) return false;
  const byRead = new Set([a, b].flatMap((p) => (p.taskLog ?? []).flatMap((e) => (e.by === 'read' ? [e.task] : [])))); // prettier-ignore
  return stable(work(a, byRead)) === stable(work(b, byRead));
}

/** The same as a text, of one copy by itself. */
export const workOf = (p: ProjectData): string =>
  stable(work(p, new Set((p.taskLog ?? []).flatMap((e) => (e.by === 'read' ? [e.task] : [])))));

function load(config: ProjectConfig): ProjectConfig {
  const compute = { ...config.cluster.compute };
  delete compute.counted;
  if (compute.loadFrom !== 'guests') return { ...config, cluster: { ...config.cluster, compute } };
  return {
    ...config,
    cluster: { ...config.cluster, compute: { ...compute, plannedVcpu: 0, plannedRamGb: 0 } },
  };
}

function work(p: ProjectData, byRead: ReadonlySet<string>) {
  const rest = <T,>(r: Record<string, T> | undefined) => Object.entries(r ?? {}).filter(([key]) => !byRead.has(key)); // prettier-ignore
  return {
    ...p,
    servers: null,
    backupServer: null,
    config: load(p.config),
    asRuns: p.asRuns ? load(p.asRuns) : null,
    change: p.change ? { ...p.change, before: load(p.change.before) } : null,
    guests: p.guests.map((g) => ({ ...g, seen: null })),
    checklistState: rest(p.checklistState),
    routinesDone: rest(p.routinesDone),
    taskLog: (p.taskLog ?? []).filter((e) => e.by !== 'read'),
  };
}

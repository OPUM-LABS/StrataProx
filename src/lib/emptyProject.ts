// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createDefaultProject } from '../model/defaults.ts';
import { begunWith } from '../model/freeStart.ts';
import type { ProjectData } from '../model/schema.ts';

/**
 * Nobody has put anything into it: another project may take its place. A sample just opened is
 * as unchanged, but someone chose it.
 */
export function isEmptyProject(project: ProjectData): boolean {
  const { createdAt, updatedAt } = project.config.meta;
  return createdAt === updatedAt && nothingIn(project);
}

/** Empty, and nothing ticked, accepted or noted either: nobody misses it when it goes. */
export const isUntouched = (project: ProjectData): boolean =>
  isEmptyProject(project) &&
  Object.entries(project).every(
    ([key, v]) => key === 'config' || v === undefined || (typeof v === 'object' && v !== null && Object.keys(v).length === 0), // prettier-ignore
  );

/** The same for the same content: reading a file puts the fields into the order of the schema. */
export const inOrder = (_: string, v: unknown): unknown =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v;

export function nothingIn({ config, servers, guests }: ProjectData): boolean {
  if (guests.length > 0 || Object.keys(servers).length > 0) return false;
  // The name and dates are its own, the installer's language is this browser's.
  const rest = ({ meta: { pveVersion, mode, running }, ...c }: typeof config) =>
    JSON.stringify([pveVersion, mode, running, { ...c, install: null }], inOrder);
  // A further cluster of a customer begins with other networks and names.
  return rest(config) === rest(begunWith(config, createDefaultProject().config));
}

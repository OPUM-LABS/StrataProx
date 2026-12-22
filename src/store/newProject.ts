import { browserRegion } from '../lib/browserRegion.ts';
import { createDefaultProject } from '../model/defaults.ts';
import type { ProjectData } from '../model/schema.ts';

/** A new project, with the installer's keyboard, country and time zone from this browser. */
export function newProject(now: Date = new Date()): ProjectData {
  const project = createDefaultProject(now);
  Object.assign(project.config.install, browserRegion());
  return project;
}

/** The project of the start page: someone named it, so it is no empty one any more. */
export function namedProject(
  name: string,
  mode: 'new' | 'existing',
  now: Date = new Date(),
): ProjectData {
  const project = newProject(now);
  const updatedAt = new Date(now.getTime() + 1).toISOString();
  Object.assign(project.config.meta, { name, mode, updatedAt });
  return project;
}

/**
 * Nobody has put anything into it: another project may take its place. A sample just opened is
 * as unchanged, but someone chose it.
 */
export function isEmptyProject({ config, servers, guests }: ProjectData): boolean {
  const { createdAt, updatedAt } = config.meta;
  if (createdAt !== updatedAt) return false;
  if (guests.length > 0 || Object.keys(servers).length > 0) return false;
  // The name and dates are its own, the installer's language is this browser's.
  const rest = ({ meta: { pveVersion, mode, running }, ...c }: typeof config) =>
    JSON.stringify([pveVersion, mode, running, { ...c, install: null }]);
  return rest(config) === rest(createDefaultProject().config);
}

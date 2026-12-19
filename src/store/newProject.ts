import { browserRegion } from '../lib/browserRegion.ts';
import { createDefaultProject } from '../model/defaults.ts';
import type { ProjectData } from '../model/schema.ts';

/** A new project, with the installer's keyboard, country and time zone from this browser. */
export function newProject(now: Date = new Date()): ProjectData {
  const project = createDefaultProject(now);
  Object.assign(project.config.install, browserRegion());
  return project;
}

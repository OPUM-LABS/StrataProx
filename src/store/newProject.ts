import { browserRegion } from '../lib/browserRegion.ts';
import type { Route } from '../lib/routes.ts';
import { untouched } from '../lib/untouched.ts';
import { keptAs, type ServerState } from '../lib/serverState.ts';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { createDefaultProject } from '../model/defaults.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';

/** A new project, with the installer's keyboard, country and time zone from this browser. */
export function newProject(now: Date = new Date()): ProjectData {
  const project = createDefaultProject(now);
  project.config.meta.name = MESSAGES[currentLocale()].projects.start.newName;
  Object.assign(project.config.install, browserRegion());
  return project;
}

/** What the start page asks about a new cluster. */
export interface FirstAnswers {
  name: string;
  purpose: NonNullable<ProjectConfig['meta']['purpose']>;
  servers: ServerState;
}

/** The project of the start page: someone named it, so it is no empty one any more. */
export function namedProject(
  { name, purpose, servers }: FirstAnswers,
  now: Date = new Date(),
): ProjectData {
  const project = newProject(now);
  const updatedAt = new Date(now.getTime() + 1).toISOString();
  const { meta, install } = keptAs(servers);
  Object.assign(project.config.meta, { name, purpose, updatedAt, ...meta });
  Object.assign(project.config.install, install);
  return project;
}

/**
 * Nobody has put anything into it: another project may take its place. A sample just opened is
 * as unchanged, but someone chose it.
 */
export function isEmptyProject(project: ProjectData): boolean {
  const { createdAt, updatedAt } = project.config.meta;
  return createdAt === updatedAt && nothingIn(project);
}

/** At most the start page was answered: nothing to sum up yet, so it opens with its first question. */
export function isUnanswered({ config, ...project }: ProjectData): boolean {
  const { mode } = createDefaultProject().config.meta;
  return (
    untouched(config) &&
    nothingIn({ ...project, config: { ...config, meta: { ...config.meta, mode } } })
  );
}

/** Where a project opens. */
export const homeOf = (project: ProjectData): Route =>
  isUnanswered(project) ? { view: 'wizard', step: 'servers' } : { view: 'home' };

function nothingIn({ config, servers, guests }: ProjectData): boolean {
  if (guests.length > 0 || Object.keys(servers).length > 0) return false;
  // The name and dates are its own, the installer's language is this browser's.
  const rest = ({ meta: { pveVersion, mode, running }, ...c }: typeof config) =>
    JSON.stringify([pveVersion, mode, running, { ...c, install: null }]);
  return rest(config) === rest(createDefaultProject().config);
}

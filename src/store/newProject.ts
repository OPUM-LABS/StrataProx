// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { browserRegion } from '../lib/browserRegion.ts';
import type { Route } from '../lib/routes.ts';
import { untouched } from '../lib/untouched.ts';
import { keptAs, type ServerState } from '../lib/serverState.ts';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { nothingIn } from '../lib/emptyProject.ts';
import { createDefaultProject } from '../model/defaults.ts';
import { withFreeStart, type FreeStart } from '../model/freeStart.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { withStartValues, type StartValues } from '../model/startValues.ts';

export { isEmptyProject } from '../lib/emptyProject.ts';

/** A new project, with the installer's keyboard, country and time zone from this browser. */
export function newProject(now: Date = new Date(), start: StartValues = {}): ProjectData {
  const project = createDefaultProject(now);
  project.config = withStartValues(project.config, start);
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
  /** For a customer with other clusters: what those do not use. */
  free: FreeStart | null = null,
  /** The conventions of the company or this customer. */
  start: StartValues = {},
): ProjectData {
  const project = newProject(now, start);
  if (free) project.config = withFreeStart(project.config, free);
  const updatedAt = new Date(now.getTime() + 1).toISOString();
  const { meta, install } = keptAs(servers);
  Object.assign(project.config.meta, { name, purpose, updatedAt, ...meta });
  Object.assign(project.config.install, install);
  return project;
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

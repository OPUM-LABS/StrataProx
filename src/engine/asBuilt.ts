// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { asTheyLie } from './guestStatus.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { documentProject } from './report/documentProject.ts';

/**
 * A cluster that StrataProx has set up runs like one that was imported, but nothing about it is
 * unknown: it was built from its design. What describes or rates it works with this config. It is
 * only worked out, never saved: `meta.built` is in no project.
 */

type Deployed = Partial<Pick<ProjectData, 'deployed'>>;

export const builtConfig = (config: ProjectConfig, { deployed }: Deployed): ProjectConfig =>
  (deployed?.complete || config.meta.kept) && !config.meta.running
    ? { ...config, meta: { ...config.meta, running: true, unread: [], built: true } }
    : config;

export const asBuilt = <T extends { config: ProjectConfig } & Deployed>(project: T): T => {
  const config = builtConfig(project.config, project);
  return config === project.config ? project : { ...project, config };
};

/** What the documents describe: the cluster as it runs, without what an open change will bring. */
export const describedProject = <T extends Parameters<typeof documentProject>[0] & Deployed>(
  project: T,
): T => {
  const p = asBuilt(documentProject(project));
  // Where somebody wants a disk to be is no fact of a cluster that runs.
  return p.config.meta.running && p.guests?.some((g) => g.storageWas !== undefined) ? { ...p, guests: asTheyLie(p.guests) } : p; // prettier-ignore
};

/** The plan it was set up from; its steps are not those of a cluster that was imported. */
export const planOfBuilt = (config: ProjectConfig): ProjectConfig => {
  if (!config.meta.built) return config;
  const meta = { ...config.meta };
  delete meta.built;
  delete meta.running;
  delete meta.unread;
  return { ...config, meta };
};

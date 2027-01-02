// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestsBack } from '../engine/changeGuests.ts';
import { documentProject } from '../engine/report/documentProject.ts';
import { diffProjects, switchLinkChange } from '../engine/changePlan.ts';
import { isDone, type DeploymentPlan } from '../engine/deploymentPlan.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { FILED } from './handover.ts';

/**
 * When a plan has become a cluster. From then on the design says how it runs, so whatever means
 * work on its servers is a change (PLAN.md). Pure.
 */

type InUse = Pick<ProjectData, 'config' | 'deployed'>;

/**
 * The cluster is there: it was imported, or its deployment has ended with everything done. What is
 * kept from before a change was in use then.
 */
export const isInUse = ({ config, deployed }: InUse): boolean =>
  config.meta.running === true || deployed?.complete === true || config.meta.kept !== undefined;

/** The plan of its deployment is a record: signed and filed, or never carried out from here. */
export const isHandedOver = (
  p: InUse & Pick<ProjectData, 'recordSigned' | 'checklistState'>,
): boolean =>
  p.config.meta.running === true ||
  (p.deployed?.complete === true && p.recordSigned !== undefined && isDone(p.checklistState, FILED)); // prettier-ignore

/**
 * Whether an edit of the design has to be asked about first. Not while a change is open, and not
 * for a cluster that was imported and still has questions: there the design is being corrected.
 */
export const isSettled = (
  p: InUse & Partial<Pick<ProjectData, 'change' | 'asRuns'>> & { preparing?: unknown },
): boolean =>
  isInUse(p) &&
  !p.change &&
  !p.preparing &&
  !p.asRuns &&
  !(p.config.meta.running && (p.config.meta.unread?.length ?? 0) > 0);

/**
 * While something is being replaced, the design is that of the cluster as it runs: an edit would get
 * into the plan of the repair without a word.
 */
export const isRepairing = (
  p: Partial<Pick<ProjectData, 'change'>> & { preparing?: unknown },
): boolean => p.change?.repair !== undefined && !p.preparing;

/** Whether it means work on the servers; a label or a price does not. */
export function isWork(before: ProjectConfig, after: ProjectConfig): boolean {
  const { items, unplanned } = diffProjects(before, after);
  return items.length + unplanned.length > 0;
}

/** Whether a cable between two switches comes or goes: that is work, a label or a port is not. */
export function linksSwitches(before: ProjectConfig, after: ProjectConfig): boolean {
  const { added, removed } = switchLinkChange(before, after);
  return added + removed > 0;
}

/** Everything that sets the servers and the cluster up is ticked; the checks come after it. */
export function isSetUp(plan: DeploymentPlan, ticks: Record<string, boolean>): boolean {
  const steps = [...plan.perNode.flat(), ...plan.cluster].filter((s) => s.kind !== 'check');
  return steps.length > 0 && steps.every((s) => isDone(ticks, s.key));
}

/**
 * What a copy of a project begins with. Two projects never take the reads of the same servers, nor
 * remind of the same work on them: of a cluster in use, a copy has how it runs, without the change
 * and the rounds that are open. Of one StrataProx has set up, only the design goes along.
 */
export function asTemplate(project: ProjectData): ProjectData {
  const copy = { ...project };
  delete copy.follows;
  delete copy.followsBackup;
  if (!isInUse(project)) return copy;
  const { config, servers } = documentProject(project);
  const { guests } = guestsBack(project.guests, project.change?.guests);
  if (config.meta.running) {
    delete copy.change;
    delete copy.updateRound;
    delete copy.leftRound;
    delete copy.nicRound;
    delete copy.moves;
    const ticks = Object.entries(project.checklistState).filter(([k]) => !k.startsWith('change.'));
    return { ...copy, config, servers, guests, checklistState: Object.fromEntries(ticks) };
  }
  return {
    config: {
      ...config,
      meta: { ...config.meta, mode: 'new' },
      install: { ...config.install, done: false },
      // Its parts were delivered for the other one.
      ...(config.order && { order: { ...config.order, delivery: undefined } }),
    },
    riskAcceptances: project.riskAcceptances,
    checklistState: {},
    servers: {},
    // Those that were found on the servers are not planned here.
    guests: guests
      .filter((g) => !g.adopted)
      .map((g) => {
        const planned = { ...g };
        delete planned.seen;
        return planned;
      }),
  };
}

/** The change that was finished after the documents were filed: they describe the cluster before it. */
export const filedBefore = ({ history }: Pick<ProjectData, 'history'>): string | undefined =>
  history?.findLast((h) => h.unfiled)?.name;

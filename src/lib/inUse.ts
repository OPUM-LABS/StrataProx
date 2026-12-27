import { diffProjects } from '../engine/changePlan.ts';
import { isDone, type DeploymentPlan } from '../engine/deploymentPlan.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { FILED } from './handover.ts';

/**
 * When a plan has become a cluster. From then on the design says how it runs, so whatever means
 * work on its servers is a change (PLAN.md). Pure.
 */

type InUse = Pick<ProjectData, 'config' | 'deployed'>;

/** The cluster is there: it was imported, or its deployment has ended with everything done. */
export const isInUse = ({ config, deployed }: InUse): boolean =>
  config.meta.running === true || deployed?.complete === true;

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

/** Whether it means work on the servers; a label or a price does not. */
export function isWork(before: ProjectConfig, after: ProjectConfig): boolean {
  const { items, unplanned } = diffProjects(before, after);
  return items.length + unplanned.length > 0;
}

/** Everything that sets the servers and the cluster up is ticked; the checks come after it. */
export function isSetUp(plan: DeploymentPlan, ticks: Record<string, boolean>): boolean {
  const steps = [...plan.perNode.flat(), ...plan.cluster].filter((s) => s.kind !== 'check');
  return steps.length > 0 && steps.every((s) => isDone(ticks, s.key));
}

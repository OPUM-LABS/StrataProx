// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isDone, type DeploymentPlan, type PlanStep } from '../engine/deploymentPlan.ts';

/** How far a server is when its scripts are run by hand: what the ticks say. */
export type ServerPart = 'install' | 'script' | 'hand' | 'check';
export type PartState = 'done' | 'now' | 'later';

const partOf = (s: PlanStep): ServerPart => (s.id === 'install.nodes' ? 'install' : s.kind);

/** The parts of one server in order; one the servers show as done has no steps any more. */
export function serverParts(
  steps: PlanStep[],
  ticks: Record<string, boolean>,
): { id: ServerPart; state: PartState }[] {
  const of = (id: ServerPart) => steps.filter((s) => partOf(s) === id);
  const ids = (['install', 'script', 'hand', 'check'] as const).filter(
    (id) => id === 'install' || id === 'script' || of(id).length > 0,
  );
  const done = (id: ServerPart) => of(id).every((s) => isDone(ticks, s.key));
  const now = ids.find((id) => !done(id));
  return ids.map((id) => ({ id, state: done(id) ? 'done' : id === now ? 'now' : 'later' }));
}

/** What a server needs before the cluster script: Proxmox VE and its setup script. */
export const toBeReady = (steps: PlanStep[]): PlanStep[] =>
  steps.filter((s) => partOf(s) === 'install' || partOf(s) === 'script');

/** Positions of the servers that are not that far. */
export const notReady = (
  plan: Pick<DeploymentPlan, 'perNode'>,
  ticks: Record<string, boolean>,
): number[] =>
  plan.perNode.flatMap((steps, i) =>
    toBeReady(steps).every((s) => isDone(ticks, s.key)) ? [] : [i],
  );

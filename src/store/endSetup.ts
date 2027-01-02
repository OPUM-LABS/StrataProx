// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { verifyServers } from '../engine/verifyServers.ts';
import { usesPbs } from '../model/backupTargets.ts';
import { currentReads } from '../model/serverFacts.ts';
import { billOfMaterials, toOrder } from '../engine/billOfMaterials.ts';
import type { DeploymentPlan } from '../engine/deploymentPlan.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { orderKey } from '../lib/ordered.ts';
import type { Locale } from '../i18n/index.ts';
import { projectStore } from './projectStore.ts';

/** The deployment has ended. `complete`: everything is set up, so from now on it is a cluster. */
export function endSetup(complete: boolean, locale: Locale): void {
  const { setDeployed, tickSteps, deployed } = projectStore.getState();
  // Begun once more for one thing and given up: the cluster that runs is no plan again (round 32).
  if (!complete && deployed?.complete) return;
  setDeployed({ at: new Date().toISOString(), complete });
  if (!complete) return;
  // What the cluster is made of is there: nobody has to say so line by line.
  const { config } = projectStore.getState();
  const wanted = toOrder(billOfMaterials(config, planNetwork(config), locale));
  if (wanted.length > 0) tickSteps([orderKey(wanted)]);
}

/** Somebody says that the cluster is in use, whoever set it up: its plan is a record then. */
export function sayInUse(plan: DeploymentPlan, locale: Locale): void {
  const { setChecklistStep, config, servers } = projectStore.getState();
  const network = planNetwork(config);
  const reads = currentReads(servers);
  // What the servers say is not there is not done, whatever somebody accepts: a backup above all (round 32).
  const { failing } = verifyServers(config, network, reads, locale);
  const read = Object.keys(reads).length > 0;
  const saves = !read || !usesPbs(config) || Object.values(reads).some((f) => f.storages?.some((x) => x.type === 'pbs')); // prettier-ignore
  for (const s of [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster])
    // Whether a check passes, only a look at the servers can tell.
    if (s.kind !== 'check' && !failing.includes(s.key) && (saves || s.phase !== 'backup')) setChecklistStep(s.key, true); // prettier-ignore
  endSetup(true, locale);
}

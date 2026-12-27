import { billOfMaterials, toOrder } from '../engine/billOfMaterials.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { orderKey } from '../lib/ordered.ts';
import type { Locale } from '../i18n/index.ts';
import { projectStore } from './projectStore.ts';

/** The deployment has ended. `complete`: everything is set up, so from now on it is a cluster. */
export function endSetup(complete: boolean, locale: Locale): void {
  const { setDeployed, tickSteps } = projectStore.getState();
  setDeployed({ at: new Date().toISOString(), complete });
  if (!complete) return;
  // What the cluster is made of is there: nobody has to say so line by line.
  const { config } = projectStore.getState();
  const wanted = toOrder(billOfMaterials(config, planNetwork(config), locale));
  if (wanted.length > 0) tickSteps([orderKey(wanted)]);
}

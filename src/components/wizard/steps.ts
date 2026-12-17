import { DatabaseBackup, HardDrive, Network, Server, type LucideIcon } from 'lucide-react';
import type { WizardStep } from '../../lib/hashNav.ts';

/** Wizard steps in order. Titles and summaries live in the catalogs: t.common.steps[id]. */
export interface StepMeta {
  id: WizardStep;
  icon: LucideIcon;
}

export const STEP_META: readonly StepMeta[] = [
  { id: 'cluster', icon: Server },
  { id: 'network', icon: Network },
  { id: 'storage', icon: HardDrive },
  { id: 'backup', icon: DatabaseBackup },
];

import {
  Activity,
  Building2,
  DatabaseBackup,
  HardDrive,
  Network,
  Server,
  ServerCog,
  type LucideIcon,
} from 'lucide-react';
import type { WizardStep } from '../../lib/hashNav.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

/** Wizard steps in order. Titles and summaries live in the catalogs: t.common.steps[id]. */
export interface StepMeta {
  id: WizardStep;
  icon: LucideIcon;
}

export const STEP_META: readonly StepMeta[] = [
  { id: 'servers', icon: ServerCog },
  { id: 'cluster', icon: Server },
  { id: 'storage', icon: HardDrive },
  { id: 'network', icon: Network },
  { id: 'backup', icon: DatabaseBackup },
  { id: 'rooms', icon: Building2 },
  { id: 'operations', icon: Activity },
];

/** The steps of a project's mode: the Servers step only when the servers are there. */
export function stepsFor(mode: ProjectConfig['meta']['mode']): readonly StepMeta[] {
  return mode === 'existing' ? STEP_META : STEP_META.filter((s) => s.id !== 'servers');
}

export function useSteps(): readonly StepMeta[] {
  return stepsFor(useProject((s) => s.config.meta.mode));
}

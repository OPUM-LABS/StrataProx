// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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

import { DatabaseBackup, HardDrive, Network, Server, type LucideIcon } from 'lucide-react';
import type { WizardStep } from '../../lib/hashNav.ts';

export interface StepMeta {
  id: WizardStep;
  title: string;
  summary: string;
  icon: LucideIcon;
}

export const STEP_META: readonly StepMeta[] = [
  { id: 'cluster', title: 'Cluster & Compute', summary: 'Nodes, HA and quorum', icon: Server },
  { id: 'network', title: 'Networking', summary: 'NICs, switches and VLANs', icon: Network },
  { id: 'storage', title: 'Storage', summary: 'Primary storage and boot disks', icon: HardDrive },
  {
    id: 'backup',
    title: 'Backup & Operations',
    summary: 'Backups, repos and features',
    icon: DatabaseBackup,
  },
];

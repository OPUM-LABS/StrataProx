// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  ClipboardCheck,
  Download,
  LayoutDashboard,
  PackageOpen,
  Server,
  ServerCog,
  ShoppingCart,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Messages } from '../../i18n/index.ts';
import type { OutputTab } from '../../lib/hashNav.ts';

export const STAGE_ICONS: Record<OutputTab, LucideIcon> = {
  overview: LayoutDashboard,
  order: ShoppingCart,
  prepare: PackageOpen,
  node: Server,
  cluster: ServerCog,
  verify: ClipboardCheck,
  export: Download,
};

/** Title and intro of a stage; a single server has no cluster to form. */
export function stageText(
  t: Messages,
  tab: OutputTab | 'operate',
  isCluster: boolean,
  fromApp = false,
  backup = true,
) {
  const v = t.output.view;
  if (tab === 'node' && fromApp) return v.mode.stage;
  if (tab === 'cluster' && !isCluster)
    return { title: v.standaloneTitle, intro: v.standaloneIntro };
  if (tab === 'verify' && !backup) return { ...v.stages.verify, intro: v.verifyNoBackup };
  return v.stages[tab];
}

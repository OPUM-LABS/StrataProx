// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { buildChangePlan } from '../engine/changePlan.ts';
import type { KeptDisk } from '../engine/checklistGenerator.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';

/** The disks of a server that is being replaced which the installation must not erase. */
export function keptDisks(p: ProjectData, host: string, locale: Locale): KeptDisk[] {
  if (!p.change) return [];
  const plan = buildChangePlan(p.config, p.change, locale, p.servers, p.backupServer, p.guests);
  return plan.change.find((s) => s.id === `change.add.${host}.prepare`)?.keep ?? [];
}

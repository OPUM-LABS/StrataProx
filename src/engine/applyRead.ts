// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectData } from '../model/schema.ts';
import { readCollectorFile } from './collector.ts';
import { keepKnown } from './measuredPower.ts';
import { outagesAfter } from './outages.ts';
import { same } from './readHistory.ts';
import { matchNode } from './serverImport.ts';

/**
 * Puts what a read found into a project: the facts of each server it knows. The plan stays as
 * it is; a server the project has no place for is left out. Null when nothing changed.
 */
export function applyRead(project: ProjectData, text: string): ProjectData | null {
  let servers = { ...project.servers };
  let changed = false;
  let { backupServer } = project;
  for (const { parse, backup } of readCollectorFile(text)) {
    if (backup && !same(backup, backupServer)) {
      backupServer = backup;
      changed = true;
    }
    if (!parse.ok) continue;
    const node = matchNode(project.config, parse.value);
    if (node === null) continue;
    const before = servers[String(node)];
    const read = keepKnown(before, parse.value);
    if (before && same(before, read)) continue;
    servers = outagesAfter(project, { ...servers, [String(node)]: read }, node);
    changed = true;
  }
  return changed ? { ...project, servers, ...(backupServer && { backupServer }) } : null;
}

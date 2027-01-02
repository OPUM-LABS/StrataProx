// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createDefaultProject } from '../model/defaults.ts';
import { inOrder } from './emptyProject.ts';
import { begunWith } from '../model/freeStart.ts';
import type { ProjectConfig } from '../model/schema.ts';

/** The design itself: not its name and dates, nor what this browser fills in for the installer. */
const designOf = (config: ProjectConfig): string =>
  JSON.stringify({ ...config, meta: null, install: null }, inOrder);
let fresh: ProjectConfig | null = null;

/**
 * Nobody has answered anything in it yet: a health score would rate the examples. Naming a new
 * project counts one millisecond on (see `namedProject`). A plan from a file is one, even if
 * nobody has changed it here.
 */
export const untouched = (config: ProjectConfig): boolean =>
  Date.parse(config.meta.updatedAt) - Date.parse(config.meta.createdAt) <= 1 &&
  !config.meta.running &&
  // A further cluster of a customer begins with other networks and names.
  designOf(config) === designOf(begunWith(config, (fresh ??= createDefaultProject().config)));

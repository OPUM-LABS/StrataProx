// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceName } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { letterOf, switchKey } from '../model/switches.ts';

/** What stands after the word “Switch”: the name somebody gave it, else its letter. */
export const switchWord = (config: ProjectConfig, index: number): string =>
  deviceName(config, switchKey(index)) ?? letterOf(config, index);

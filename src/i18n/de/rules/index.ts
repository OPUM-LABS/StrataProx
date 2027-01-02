// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { backup } from './backup.ts';
import { cluster } from './cluster.ts';
import { live } from './live.ts';
import { network } from './network.ts';
import { running } from './running.ts';
import { storage } from './storage.ts';
import type { rules as en } from '../../en/rules/index.ts';
import type { Translation } from '../../types.ts';

export const rules: Translation<typeof en> = { cluster, network, running, storage, backup, live };

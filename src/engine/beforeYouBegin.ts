// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { derive } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { channelsOf } from './notifications.ts';

/**
 * What somebody has to know before the first server is touched: how long it takes, how often they
 * stand in the server room, and what to have at hand. The times are of people, rounded up; a
 * script that waits for nobody is faster. Pure.
 */

export type NeedId =
  'rack' | 'stick' | 'switches' | 'dhcp' | 'keys' | 'mail' | 'backup' | 'qdevice' | 'passphrase';

export interface BeforeYouBegin {
  /** Minutes in all, and those of them in the server room. */
  minutes: number;
  atRack: number;
  servers: number;
  needs: NeedId[];
}

/** Boot it, name it, take the stick out again; the installation itself runs side by side. */
const RACK_EACH = 10;
/** Installing, the first start, two dry runs and the scripts of a server. */
const DESK_FIRST = 60;
const DESK_MORE = 10;

export function beforeYouBegin(config: ProjectConfig, install: boolean): BeforeYouBegin {
  const d = derive(config);
  const servers = d.nodeCount;
  const atRack = install ? servers * RACK_EACH : 0;
  const total = atRack + (install ? DESK_FIRST : DESK_FIRST / 2) + (servers - 1) * DESK_MORE;
  const { backup } = config;
  return {
    minutes: Math.ceil(total / 30) * 30,
    ...{ atRack, servers },
    needs: [
      ...(install ? (['rack', 'stick', 'dhcp'] as const) : []),
      'switches',
      ...(backup.repository === 'enterprise' ? (['keys'] as const) : []),
      ...(channelsOf(config).includes('smtp') ? (['mail'] as const) : []),
      ...(d.usesPbs && backup.pbsPlacement !== 'vm' ? (['backup'] as const) : []),
      ...(d.hasQDevice ? (['qdevice'] as const) : []),
      'passphrase',
    ],
  };
}

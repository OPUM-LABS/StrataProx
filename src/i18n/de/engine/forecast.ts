// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { forecast as en } from '../../en/engine/forecast.ts';
import type { Translation } from '../../types.ts';

export const forecast: Translation<typeof en> = {
  now: 'jetzt',
  days: (n) => (n === 1 ? 'in 1 Tag' : `in ${n} Tagen`),
  months: (n) => `in etwa ${n} Monaten`,
  slowDisk: (disk, host, slow, reads) =>
    `Ceph: Die Disk ${disk}${host ? ` in ${host}` : ''} war bei ${slow} der letzten ${reads} Male viel langsamer als die anderen.`,
  full: (storage, percent, when) =>
    `${storage} ist zu ${percent} % voll und ${when} ganz, wenn es so weitergeht.`,
};

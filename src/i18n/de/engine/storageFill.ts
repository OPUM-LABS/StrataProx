// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { storageFill as en } from '../../en/engine/storageFill.ts';
import type { Translation } from '../../types.ts';

/** German texts — namespace "engine.storageFill". */
export const storageFill: Translation<typeof en> = {
  full: (name, percent) => `${name} ist zu ${percent} % voll`,
  ceph: (name, percent, safe) =>
    `Ceph ist fast voll: ${name} mit ${percent} %${safe === null ? '' : `. Eine ausgefallene Disk oder ein Server passt nicht mehr hinein; dafür braucht es weniger als ${safe} %`}`,
  cephTight: (name, percent, safe) =>
    `${name} ist zu ${percent} % voll. Damit eine ausgefallene Disk oder ein Server hineinpasst, sollte er unter ${safe} % bleiben`,
};

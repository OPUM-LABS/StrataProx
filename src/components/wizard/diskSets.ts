// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { DiskSet } from '../../model/schema.ts';

export const selectClass =
  'h-8 rounded-sm border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950';
/** A disk to begin with where nobody has said yet what is there. */
export const EXAMPLE: DiskSet = { disks: 2, sizeTb: 1.92, media: 'ssd' };

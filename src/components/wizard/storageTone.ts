// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * One colour for each storage on disks of the servers, the same on its card and on its disks. Its
 * name stands beside it everywhere, so the colour alone never has to tell anything.
 */
const TONES = [
  'border-sky-500 bg-sky-500/15',
  'border-violet-500 bg-violet-500/15',
  'border-emerald-500 bg-emerald-500/15',
  'border-amber-500 bg-amber-500/20',
  'border-rose-500 bg-rose-500/15',
  'border-cyan-500 bg-cyan-500/15',
  'border-lime-500 bg-lime-500/20',
];
export const BOOT_TONE = 'border-slate-500 bg-slate-500/15';
/** By its place in the list of storages. */
export const storageTone = (at: number): string => TONES[at % TONES.length]!;

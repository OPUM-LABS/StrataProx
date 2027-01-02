// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "engine.forecast" (src/engine/forecast.ts). */
export const forecast = {
  now: 'now',
  days: (n: number) => (n === 1 ? 'in 1 day' : `in ${n} days`),
  months: (n: number) => `in about ${n} months`,
  slowDisk: (disk: string, host: string, slow: number, reads: number) =>
    `Ceph: the disk ${disk}${host ? ` in ${host}` : ''} was much slower than the others in ${slow} of the last ${reads} reads.`,
  full: (storage: string, percent: number, when: string) =>
    `${storage} is ${percent} % full, and completely ${when} if it goes on like this.`,
};

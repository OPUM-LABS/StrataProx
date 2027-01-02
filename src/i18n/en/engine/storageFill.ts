// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "engine.storageFill" (engine/storageFill.ts). */
export const storageFill = {
  full: (name: string, percent: number) => `${name} is ${percent} % full`,
  ceph: (name: string, percent: number, safe: number | null) =>
    `Ceph is almost full: ${name} at ${percent} %${safe === null ? '' : `. A failed disk or server no longer fits; that needs less than ${safe} %`}`,
  cephTight: (name: string, percent: number, safe: number) =>
    `${name} is ${percent} % full. For a failed disk or server to fit, it should stay below ${safe} %`,
};

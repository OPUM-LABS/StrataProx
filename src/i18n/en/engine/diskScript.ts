// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Clearing old data disks from the app (engine/diskScript.ts). */
export const diskScript = {
  onlyApp: 'This script runs only from StrataProx, which asks which disks to clear.',
  inCluster:
    'This server is in a cluster whose settings cannot be read: which disks belong to it is not known, so nothing is cleared.',
  kept: '= Not offered: %s. It belongs to this cluster, or nobody can tell that it does not.',
  noSystem: 'The disks of the running system could not be told apart, so nothing is cleared.',
  none: '= No other disk holds data.',
  nothing: '= No disk was chosen, nothing was changed.',
  unknown: '! %s is not one of the disks shown.',
  changed: '! %s is not as it was shown any more, or is in use now. Nothing was changed on it.',
  busy: '! %s could not be cleared: something still uses it, or it reported an error.',
  cleared: '> %s is empty now (serial number %s).',
};

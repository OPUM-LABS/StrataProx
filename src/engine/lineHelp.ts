// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What a red line of the last read means: how urgent it is, and where to go for it. The words are
 * in the texts (`engine.lineHelp`), so that every page says the same about one matter.
 */

/** `now`: something stands still, or is about to. `today`: the next fault would hurt. */
export type Urgency = 'now' | 'today' | 'week';

export const LINE_HELP = {
  notQuorate: 'now',
  offline: 'now',
  offlineOut: 'now',
  // Said only while a dead server is replaced, and a step of that brings the guest back.
  guestGone: 'today',
  guestsGone: 'now',
  serviceOff: 'now',
  linksDown: 'today',
  ceph: 'now',
  noout: 'today',
  ha: 'today',
  storageOff: 'now',
  cephFullNow: 'now',
  cephFull: 'today',
  cephTight: 'week',
  osdSlow: 'week',
  storageFullNow: 'now',
  storageFull: 'today',
  poolFull: 'week',
  zfs: 'today',
  firewallOff: 'week',
  firewallStopped: 'today',
  moveLate: 'today',
  uncovered: 'today',
  backupFailed: 'today',
  storedNone: 'today',
  storedOld: 'today',
  storedLate: 'today',
  storedNowhere: 'today',
  storedDamaged: 'today',
  testCopy: 'week',
  storeGone: 'now',
  storeFull: 'today',
  filling: 'week',
  noGc: 'week',
  jobSync: 'week',
  jobVerify: 'week',
  jobPrune: 'week',
  jobGc: 'week',
  noVerify: 'week',
  oldKey: 'week',
  osdsDown: 'now',
  osdsMissing: 'today',
  serviceFailed: 'today',
  updatesLeft: 'week',
  attacked: 'today',
} as const satisfies Record<string, Urgency>;
export type HelpId = keyof typeof LINE_HELP;

export const URGENCIES: readonly Urgency[] = ['now', 'today', 'week'];

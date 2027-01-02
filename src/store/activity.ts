// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { noteSelfBackup } from '../engine/selfBackup.ts';
import type { PublishedVersion } from '../lib/versionTypes.ts';
import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { hasService } from '../lib/service.ts';
import { activityNow, ASKED } from '../lib/serviceApi.ts';
import { stillRead, type Notice } from '../lib/notices.ts';
import type { BackupResult, BackupStanding } from '../lib/backupTypes.ts';
import type { ActivityItem, Unsent } from '../lib/serviceTypes.ts';

/** What StrataProx does and has done, asked for on every page; and the panel that shows it. */

const SEEN = `${STORAGE_PREFIX}:activity-seen`;
const HIDDEN = `${STORAGE_PREFIX}:activity-hidden`;
const READ = `${STORAGE_PREFIX}:activity-read`;
const BUSY_MS = 2000;
const QUIET_MS = 20_000;
/** In a tab nobody looks at; its title still says when something waits. */
const HIDDEN_MS = 10_000;

export interface ActivityView {
  items: readonly ActivityItem[];
  /** Messages that did not get through. */
  unsent: readonly Unsent[];
  /** A newer StrataProx than this one. */
  newer: PublishedVersion | null;
  /** The backup of StrataProx itself that did not work. */
  backup: BackupResult | null;
  /** How well StrataProx itself is backed up; null for whoever cannot do anything about it. */
  self: BackupStanding | null;
  /** The service has answered. */
  known: boolean;
  open: boolean;
  /** What ended after it is news. */
  seen: string;
  /** What has ended and was put away, by ID; only in this browser. */
  hidden: ReadonlySet<string>;
  /** Marked as read, by ID; it stays in the list. */
  read: ReadonlySet<string>;
}

const readSeen = (): string => {
  try {
    const kept = localStorage.getItem(SEEN);
    if (kept) return kept;
    // The first time here: what was before is no news.
    const now = new Date().toISOString();
    localStorage.setItem(SEEN, now);
    return now;
  } catch {
    // Storage blocked: then it is news again after a reload.
  }
  return new Date().toISOString();
};

const readIds = (where: string): ReadonlySet<string> => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(where) ?? '[]');
    return new Set(Array.isArray(kept) ? kept.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
};

let view: ActivityView = {
  ...{ items: [], unsent: [], backup: null, self: null, newer: null, known: false, open: false },
  ...{ seen: readSeen(), hidden: readIds(HIDDEN), read: readIds(READ) },
};
const listeners = new Set<() => void>();
const set = (patch: Partial<ActivityView>) => {
  view = { ...view, ...patch };
  for (const l of listeners) l();
};

/** Goes on by itself; a server that hands out addresses does so for days. */
export const isBusy = (i: ActivityItem): boolean =>
  (i.state === 'running' && i.kind !== 'dhcp') || i.state === 'waiting';

let timer = 0;
async function look() {
  window.clearTimeout(timer);
  try {
    const { items, unsent = [], backup = null, self = null, newer = null } = await activityNow();
    noteSelfBackup(self);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (
      !view.known ||
      !same(items, view.items) ||
      !same(unsent, view.unsent) ||
      !same(backup, view.backup) ||
      self !== view.self ||
      !same(newer, view.newer)
    )
      set({ items, unsent, backup, self, newer, known: true });
  } catch {
    // Not reachable for a moment: what is known stays.
  }
  window.clearTimeout(timer);
  const wait = document.visibilityState === 'hidden' ? HIDDEN_MS : view.items.some(isBusy) || view.open ? BUSY_MS : QUIET_MS; // prettier-ignore
  timer = window.setTimeout(() => void look(), wait);
}
const soon = () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void look(), 250);
};

let started = false;
function start() {
  if (started || !hasService) return;
  started = true;
  void look();
  // Something was just asked for, or has just been answered.
  window.addEventListener(ASKED, soon);
  document.addEventListener('visibilitychange', soon);
  // Put away or read in another tab.
  window.addEventListener('storage', (e) => {
    if (e.key === HIDDEN) set({ hidden: readIds(HIDDEN) });
    if (e.key === READ) set({ read: readIds(READ) });
    if (e.key === SEEN) set({ seen: readSeen() });
  });
}

function keepRead(ids: readonly string[]) {
  try {
    localStorage.setItem(READ, JSON.stringify(ids));
  } catch {
    // Only for this page then.
  }
  set({ read: new Set(ids) });
}

/** It is no news any more, and stays in the list. */
export function markRead(ids: readonly string[]): void {
  if (ids.some((id) => !view.read.has(id))) keepRead([...new Set([...readIds(READ), ...ids])]);
}

/** Marks of what is no longer there go. `notices` = all there are now. */
export function forgetMarks(notices: readonly Notice[]): void {
  const left = stillRead(view.read, view.items, notices);
  if (left.length < view.read.size) keepRead(left);
}

function see() {
  const seen = new Date().toISOString();
  try {
    localStorage.setItem(SEEN, seen);
  } catch {
    // Only for this page then.
  }
  set({ seen });
}

/** Puts away what has ended; what runs or waits stays until it is over. */
export function hideActivity(ids: readonly string[]): void {
  // Those the service has forgotten need not be remembered here either.
  const there = new Set(view.items.map((i) => i.id));
  const hidden = new Set([...readIds(HIDDEN), ...ids].filter((id) => there.has(id)));
  try {
    localStorage.setItem(HIDDEN, JSON.stringify([...hidden]));
  } catch {
    // Only for this page then.
  }
  set({ hidden });
}

/** Everything there is now. */
export function markAllRead(ids: readonly string[]): void {
  see();
  markRead(ids);
}

export function showActivity(open: boolean): void {
  // What ended well is read once somebody had it before their eyes. The rest needs more.
  if (!open && view.open) markRead(view.items.filter((i) => i.state === 'done').map((i) => i.id));
  set({ open });
  if (open) soon();
}

const subscribe = (l: () => void) => {
  start();
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** For what is no component. */
export const watchActivity = subscribe;
const snapshot = () => view;
export const knownActivity = (): readonly ActivityItem[] => view.items;
export const useActivity = (): ActivityView => useSyncExternalStore(subscribe, snapshot, snapshot);

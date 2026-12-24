import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { hasService } from '../lib/service.ts';
import { activityNow, ASKED } from '../lib/serviceApi.ts';
import type { ActivityItem } from '../lib/serviceTypes.ts';

/** What StrataProx does and has done, asked for on every page; and the panel that shows it. */

const SEEN = `${STORAGE_PREFIX}:activity-seen`;
const BUSY_MS = 2000;
const QUIET_MS = 20_000;
/** In a tab nobody looks at; its title still says when something waits. */
const HIDDEN_MS = 10_000;

export interface ActivityView {
  items: readonly ActivityItem[];
  open: boolean;
  /** What ended after it is news. */
  seen: string;
}

const readSeen = (): string => {
  try {
    const kept = localStorage.getItem(SEEN);
    if (kept) return kept;
  } catch {
    // Storage blocked: then it is news again after a reload.
  }
  return new Date().toISOString();
};

let view: ActivityView = { items: [], open: false, seen: readSeen() };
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
    const items = await activityNow();
    if (JSON.stringify(items) !== JSON.stringify(view.items)) set({ items });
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

export function showActivity(open: boolean): void {
  see();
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

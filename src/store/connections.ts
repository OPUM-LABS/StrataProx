// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { hasService } from '../lib/service.ts';
import { ASKED, ServiceFailure, serviceState } from '../lib/serviceApi.ts';
import type { ServiceState } from '../lib/serviceTypes.ts';
import { knownActivity, watchActivity } from './activity.ts';

/** The connections StrataProx has, shared by the panel, their page and every line about a read. */

export interface ConnectionsView {
  /** null = not known yet. */
  state: ServiceState | null;
  error: ServiceFailure['code'] | null;
}

const BUSY_MS = 2000;
const NONE: ConnectionsView = { state: null, error: null };

let view = NONE;
const listeners = new Set<() => void>();
let timer = 0;
let reads = '';

export async function refreshConnections(): Promise<void> {
  if (!hasService) return;
  window.clearTimeout(timer);
  let next: ConnectionsView;
  try {
    next = { state: await serviceState(), error: null };
  } catch (e) {
    next = { ...view, error: e instanceof ServiceFailure ? e.code : 'offline' };
  }
  if (JSON.stringify(next) !== JSON.stringify(view)) {
    view = next;
    for (const l of listeners) l();
  }
  window.clearTimeout(timer);
  if (listeners.size > 0 && view.state?.servers.some((s) => s.reading)) soon(BUSY_MS);
}
/** As last asked, for what is no component. */
export const knownConnections = (): ServiceState | null => view.state;

function soon(ms: number) {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void refreshConnections(), ms);
}

/** A read has begun or ended, wherever it was started. */
function onActivity() {
  const now = knownActivity()
    .filter((i) => i.kind === 'read' || i.kind === 'connect')
    .map((i) => `${i.id} ${i.state}`)
    .join();
  if (now === reads) return;
  reads = now;
  soon(0);
}
const onAsked = () => soon(250);
let unwatch: (() => void) | null = null;

const subscribe = (l: () => void) => {
  if (listeners.size === 0 && hasService) {
    window.addEventListener(ASKED, onAsked);
    unwatch = watchActivity(onActivity);
  }
  // Somebody looks: it may have changed since.
  if (hasService) soon(0);
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size > 0) return;
    window.clearTimeout(timer);
    window.removeEventListener(ASKED, onAsked);
    unwatch?.();
    unwatch = null;
  };
};
const snapshot = () => view;
export const useConnections = (): ConnectionsView => useSyncExternalStore(subscribe, snapshot);

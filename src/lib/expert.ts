// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { setExpertView } from './accessApi.ts';
import { STORAGE_PREFIX, VIEW_MARK } from './appInfo.ts';
import { hasService } from './service.ts';

/**
 * The expert view, for whoever knows Proxmox VE: commands are open, the explanations in the design
 * and the score are away. Findings, warnings and locked steps are the same for everybody. It
 * belongs to the person, not to the project: with the service to their account, so it is the same
 * in every browser, otherwise to this browser.
 */
const KEY = `${STORAGE_PREFIX}:expert`;
const listeners = new Set<() => void>();

function first(): boolean {
  if (typeof document === 'undefined') return false;
  // The page itself says it, so nothing jumps while it loads.
  if (hasService) return document.querySelector(`meta[name="${VIEW_MARK}"]`) !== null;
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

let expert = first();
/** The last choice did not reach the service: it counts until the page is loaded again. */
let unsaved = false;

const tell = () => listeners.forEach((l) => l());

export async function setExpert(on: boolean): Promise<void> {
  expert = on;
  unsaved = false;
  tell();
  if (hasService) {
    try {
      await setExpertView(on);
    } catch {
      // Unless it was changed again meanwhile.
      unsaved = expert === on;
      tell();
    }
    return;
  }
  try {
    localStorage.setItem(KEY, String(on));
  } catch {
    unsaved = true;
    tell();
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const isExpert = () => expert;
const isUnsaved = () => unsaved;
export const useExpert = (): boolean => useSyncExternalStore(subscribe, isExpert, isExpert);
export const useExpertUnsaved = (): boolean =>
  useSyncExternalStore(subscribe, isUnsaved, isUnsaved);

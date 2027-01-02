// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { canDeploy } from './service.ts';

/**
 * How the deployment plan sets up new servers: by hand with its scripts, or from the app by the
 * self-hosted service. A choice of this browser, not of the project; only where the service may
 * set up servers, and there “from the app” unless chosen otherwise.
 */
export type DeployMode = 'hand' | 'app';

const KEY = 'strataprox:deploy-mode';
const listeners = new Set<() => void>();

const read = (): DeployMode => {
  if (!canDeploy) return 'hand';
  try {
    return localStorage.getItem(KEY) === 'hand' ? 'hand' : 'app';
  } catch {
    return 'app';
  }
};

export function setDeployMode(mode: DeployMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // Kept for this visit only.
  }
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useDeployMode = (): DeployMode => useSyncExternalStore(subscribe, read);

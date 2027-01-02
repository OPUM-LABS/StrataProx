// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import type { Brand } from '../engine/report/brand.ts';
import { hasService } from '../lib/service.ts';
import { branding } from '../lib/serviceApi.ts';
import type { BrandingState } from '../lib/serviceTypes.ts';

/** The company's own logo and colour for every document this page makes; null = StrataProx's mark. */

let brand: Brand | null = null;
/** For administrators: with the licence. */
let all: BrandingState | null = null;
let asked = false;
const listeners = new Set<() => void>();

export async function refreshBranding(): Promise<void> {
  asked = true;
  const next = await branding();
  brand = next.brand;
  all = next.all ?? null;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (hasService && !asked)
    // Not reachable now: the next page that needs it asks again.
    refreshBranding().catch(() => (asked = false));
  return () => listeners.delete(listener);
};

export const currentBrand = (): Brand | null => brand;
export const useBrand = () => useSyncExternalStore(subscribe, currentBrand);
export const useBranding = () => useSyncExternalStore(subscribe, () => all);

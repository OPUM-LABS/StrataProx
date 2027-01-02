// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Customer } from './rights.ts';

/** In bytes: a logo of the size it is shown at needs far less. */
export const CUSTOMER_LOGO_MAX = 100_000;
/** Twice as sharp as it is shown at most. */
export const CUSTOMER_LOGO_SIZE = { width: 480, height: 240 };

/** Where the picture is; another one has another address, so the browser may keep it. */
export const logoAddress = (c: Customer): string | null =>
  c.logo ? `/api/customer-logo/${c.id}?v=${c.logo}` : null;

/**
 * What a picture has to stand on: one that fills its whole area brings its own ground, and one of
 * which almost only white can be seen is made for a dark one. `pixels`: red, green, blue and how
 * opaque, one after the other. Pure.
 */
export function groundOf(pixels: ArrayLike<number>): 'own' | 'light' | 'dark' {
  let [light, seen] = [0, 0];
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const opaque = pixels[i + 3]! / 255;
    const bright = (0.299 * pixels[i]! + 0.587 * pixels[i + 1]! + 0.114 * pixels[i + 2]!) / 255;
    light += bright * opaque;
    seen += opaque;
  }
  const all = pixels.length / 4;
  if (seen >= all * 0.98) return 'own';
  return seen > 0 && light / seen > 0.85 ? 'dark' : 'light';
}

/** The letters shown as long as there is no logo: of the first two words. */
export const initials = (name: string): string =>
  name
    .split(/[\s\-_.&/]+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join('');

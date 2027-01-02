// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { APP_NAME } from '../../lib/appInfo.ts';
import type { Report } from './model.ts';

/**
 * Whose document it is. Without a licence every document has the mark of StrataProx at its end;
 * with one it has the company's own logo at the top, its colour, and the line “Created with
 * StrataProx” only if they want it. The emergency sheet has no logo at all: it is read in a hurry.
 */

export interface Logo {
  /** A PNG in base64. */
  png: string;
  width: number;
  height: number;
}
export interface Brand {
  logo: Logo | null;
  /** #rrggbb; '' = none. */
  color: string;
  /** Says at the end what it was made with. */
  credit: boolean;
}

/** The small logo (lib/logo.ts) in the colours for paper, as Word takes no SVG. */
export const MARK: Logo = {
  ...{ width: 160, height: 160 },
  png: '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',
};

export const LOGO_MAX = { width: 1600, height: 1600, bytes: 400_000 };
export const isColor = (text: unknown): text is string =>
  typeof text === 'string' && /^#[0-9a-f]{6}$/.test(text);

/** The colour for text; '' when it could not be read on white paper, and only lines have it. */
export function inkOf(color: string): string {
  if (!isColor(color)) return '';
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05) >= 4.5 ? color : '';
}

/** How it is drawn, from whose it is. `footer.madeBy` '' = nobody is named. */
export type Look = Pick<Report, 'logo' | 'mark' | 'color'>;
export function lookOf(brand: Brand | null, level?: Report['level']): Look {
  if (level === 'emergency') return {};
  if (!brand) return { mark: MARK };
  return {
    ...(brand.logo ? { logo: brand.logo } : {}),
    ...(brand.color ? { color: brand.color } : {}),
    ...(brand.credit ? { mark: MARK } : {}),
  };
}

type Footer = Report['footer'];
export const footerOf = (footer: Footer, brand: Brand | null): Footer =>
  brand && !brand.credit ? { ...footer, madeBy: '' } : footer;

/** “Created with StrataProx by …” with a space behind it, or nothing. */
export const creditOf = ({ madeBy, org }: Footer): string => (madeBy ? `${madeBy} ${org}. ` : '');

/** The size in a box, never larger than it is. */
export function within({ width, height }: Logo, box: { width: number; height: number }) {
  const scale = Math.min(box.width / width, box.height / height, 1);
  return { width: width * scale, height: height * scale };
}
export const MARK_ALT = APP_NAME;

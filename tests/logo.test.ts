// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loginPage } from '../service/pages.ts';
import { pngIn } from '../service/branding.ts';
import { MARK } from '../src/engine/report/brand.ts';
import { LOGO_FILES, LOGO_ON_DARK, LOGO_ON_LIGHT, logoShapes, logoSvg } from '../src/lib/logo.ts';

/** How well two colours can be told apart, as WCAG counts it. */
const contrast = (a: string, b: string) => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe('the logo', () => {
  it('is the same in every file', () => {
    for (const [file, made] of Object.entries(LOGO_FILES))
      expect(readFileSync(`public/${file}`, 'utf8'), file).toBe(made());
    const { icons } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
      icons: { src: string }[];
    };
    for (const { src } of icons) expect(Object.keys(LOGO_FILES)).toContain(src);
    const readme = readFileSync('README.md', 'utf8');
    for (const f of ['logo.svg', 'logo-dark.svg']) expect(readme).toContain(`public/${f}`);
  });

  it('can be seen on paper and on a dark ground', () => {
    for (const color of Object.values(LOGO_ON_LIGHT))
      expect(contrast(color, '#ffffff'), color).toBeGreaterThan(3);
    for (const color of Object.values(LOGO_ON_DARK))
      expect(contrast(color, '#1e2835'), color).toBeGreaterThan(3);
  });

  it('has its tiles only where they are large enough, and stays in its square', () => {
    expect(logoShapes(false).centre).toHaveLength(4);
    expect(logoShapes(true).centre).toHaveLength(1);
    const all = [true, false].flatMap((s) => Object.values(logoShapes(s)).flat());
    const numbers = all.flatMap((p) => p.split(/[ ,]/).map(Number));
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThanOrEqual(32);
    expect(logoSvg(LOGO_ON_LIGHT)).not.toContain('<rect');
  });

  it('is on the pages before the login, in the colours of light and dark', () => {
    const page = loginPage('en', false);
    for (const p of logoShapes(false).layers) expect(page).toContain(p);
    const { layers, centre } = { layers: 'layers', centre: 'centre' } as const;
    for (const part of [layers, centre] as const)
      expect(page).toContain(`.${part}{fill:light-dark(${LOGO_ON_LIGHT[part]},${LOGO_ON_DARK[part]})}`); // prettier-ignore
  });

  it('is a picture Word can show at the end of a document', () => {
    expect(pngIn(MARK.png)).toMatchObject({ width: MARK.width, height: MARK.height });
  });
});

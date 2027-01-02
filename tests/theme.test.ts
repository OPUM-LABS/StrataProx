// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Light and dark show the same parts: the same levels, and text that can be read on each. */

const css = readFileSync('src/styles/index.css', 'utf8');
const colours = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  );
const base = colours(css.slice(css.indexOf('@theme {'), css.indexOf('/* Sharp edges')));
const light: Record<string, string> = {
  ...base,
  ...colours(/:root:not\(\.dark\) \{([^}]*)\}/.exec(css)![1]!),
};
const dark: Record<string, string> = { ...base, white: '#ffffff' };

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe('the light and the dark mode', () => {
  it('have the same levels: the page, what lies on it, and headers', () => {
    const levels = [
      [light, 'slate-50', 'white', 'slate-100'],
      [dark, 'slate-950', 'slate-900', 'slate-800'],
    ] as const;
    for (const [c, page, surface, header] of levels) {
      expect(contrast(c[page]!, c[surface]!), surface).toBeGreaterThan(1.13);
      expect(contrast(c[page]!, c[header]!), header).toBeGreaterThan(1.05);
      expect(contrast(c[surface]!, c[header]!), header).toBeGreaterThan(1.2);
    }
    // A note is more than its line.
    for (const tint of ['amber-50', 'red-50', 'emerald-50', 'accent-50'])
      expect(new Set([light[tint], light.white, light['slate-50']]).size, tint).toBe(3);
  });

  it('have text that can be read on every level', () => {
    const inks = {
      light: ['slate-500', 'slate-600', 'slate-700', 'accent-700', 'amber-700', 'emerald-700'],
      dark: [
        'slate-400',
        'slate-300',
        'slate-100',
        'accent-400',
        'emerald-400',
        'red-400',
        'blue-400',
      ],
    };
    for (const ink of inks.light)
      for (const on of ['slate-50', 'white', 'slate-100'])
        expect(contrast(light[ink]!, light[on]!), `${ink} on ${on}`).toBeGreaterThanOrEqual(4.5);
    for (const ink of inks.dark)
      for (const on of ['slate-950', 'slate-900', 'slate-800'])
        expect(contrast(dark[ink]!, dark[on]!), `${ink} on ${on}`).toBeGreaterThanOrEqual(4.5);
  });

  it('do not glare, and quiet text is no strain either', () => {
    // Bright text on black seems to bleed; that made the first dark mode tiring.
    expect(contrast(dark['slate-100']!, dark['slate-900']!)).toBeLessThan(13);
    expect(contrast(dark['slate-100']!, dark['slate-950']!)).toBeLessThan(15);
    for (const on of ['slate-950', 'slate-900', 'slate-800'])
      expect(contrast(dark['slate-400']!, dark[on]!), on).toBeGreaterThan(6);
    for (const on of ['slate-50', 'white', 'slate-100'])
      expect(contrast(light['slate-600']!, light[on]!), on).toBeGreaterThan(6);
    expect(css).toContain('--text-xs: 0.8125rem;');
    expect(css).toContain('--text-sm: 0.9375rem;');
  });

  it('draw a section on a surface of its own', () => {
    const section = readFileSync('src/components/ui/FormSection.tsx', 'utf8');
    expect(section).toMatch(/className="[^"]*bg-white dark:bg-slate-900 rounded-sm border/);
  });

  it('do not lose the colour of a line in the dark', () => {
    // `dark:border-slate-…` on the same element wins over a side without a dark colour.
    const lines = readFileSync('src/components/health/severity.ts', 'utf8').match(/border: '.*'/g)!;
    expect(lines).toHaveLength(4);
    for (const l of lines) expect(l).toMatch(/border-l-(\S+) dark:border-l-\1'/);
    const sources = readdirSync('src/components', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')); // prettier-ignore
    const lost = sources.flatMap((f) =>
      [...readFileSync(`src/components/${f}`, 'utf8').matchAll(/"[^"\n]*"/g)]
        .map((m) => m[0])
        .filter(
          (c) =>
            /dark:border-slate-/.test(c) &&
            /(?<![:\w-])border-[lrtb]-(accent|amber|red|emerald|blue)-/.test(c) &&
            !/dark:border-[lrtb]-/.test(c),
        ) // prettier-ignore
        .map((c) => `${f}: ${c}`),
    );
    expect(lost).toEqual([]);
  });
});

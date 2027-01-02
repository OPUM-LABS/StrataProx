// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Picture, type PictureOf } from '../src/components/ui/Picture.tsx';

const file = readFileSync('src/components/ui/Picture.tsx', 'utf8');
const NAMES = [...file.matchAll(/^ {2}'([a-z]+-[a-z]+)':/gm)].map((m) => m[1] as PictureOf);

/** The drawings above the text of a choice. */
describe('the drawings of the choices', () => {
  const svg = (of: PictureOf) => renderToStaticMarkup(createElement(Picture, { of }));

  it('are there, each another one, and hidden from screen readers', () => {
    expect(NAMES.length).toBeGreaterThan(20);
    expect(new Set(NAMES.map(svg)).size).toBe(NAMES.length);
    for (const n of NAMES) expect(svg(n), n).toContain('aria-hidden="true"');
  });

  it('draw what is not there yet dashed, and what is there not', () => {
    for (const n of ['servers-planned', 'racks-new', 'rooms-none', 'start-new'] as const)
      expect(svg(n), n).toContain('stroke-dasharray="4 3"');
    for (const n of [
      'servers-bare',
      'servers-installed',
      'racks-existing',
      'rooms-direct',
    ] as const)
      expect(svg(n), n).not.toContain('stroke-dasharray');
  });

  it('use no red, which means failed, and no colour that knows no dark mode', () => {
    expect(file).not.toMatch(/red-\d|#[0-9a-f]{3,6}\b/i);
  });

  it('are all used', () => {
    const all = (dir: string): string =>
      readdirSync(dir, { withFileTypes: true })
        .map((e) =>
          e.isDirectory()
            ? all(join(dir, e.name))
            : e.name === 'Picture.tsx'
              ? ''
              : readFileSync(join(dir, e.name), 'utf8'),
        ) // prettier-ignore
        .join('\n');
    const text = all('src/components');
    for (const n of NAMES)
      expect(text.includes(`'${n}'`) || text.includes(`\`${n.split('-')[0]}-\${`), n).toBe(true);
  });
});

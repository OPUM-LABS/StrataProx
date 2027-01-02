// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { registry } from '../src/engine/rulesEngine.ts';
import { DOCS } from '../src/engine/rules/types.ts';

/** Every documentation link must point to a section, not a chapter start or a home page. */
const hasSection = (url: string) => /#[^#\s]+$/.test(url);

// All app sources as text (Vite glob), so every hard-coded link is checked.
const SOURCES = import.meta.glob<string>('../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('documentation links', () => {
  it('every DOCS entry points to a section', () => {
    expect(
      Object.entries(DOCS).filter(
        ([, url]) => !hasSection(url) && !/veeam\.com|microsoft\.com\/licensing/.test(url),
      ),
    ).toEqual([]);
  });

  it('every rule links to the docs', () => {
    // Proxmox has nothing to say about racks.
    expect(registry.filter((r) => !r.docs).map((r) => r.id)).toEqual(['rooms.rack-full']);
  });

  it('no Proxmox link in the sources lacks a section', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
    const bad: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const [url] of text.matchAll(/https:\/\/(?:pve|pbs)\.proxmox\.com\/[^\s'"`)]+/g)) {
        if (url.endsWith('/')) continue; // base prefixes like `${PVE}…`
        if (!hasSection(url)) bad.push(`${file}: ${url}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

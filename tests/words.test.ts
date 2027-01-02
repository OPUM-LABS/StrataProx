// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { fileSlug } from '../src/engine/markdownExport.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { MIN_BAND, rackRows } from '../src/lib/rackRows.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';

/** Every text of a language; functions are called with something of each kind. */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => texts(v, `${path}[${i}]`));
  if (typeof value === 'function') return [[path, String(value)]];
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
  return [];
}

describe('what stands on the screen', () => {
  it('has a name for every check, and never the one the program uses', () => {
    for (const locale of ['en', 'de'] as const)
      for (const c of [createDefaultConfig(), ...SAMPLES.map((s) => s.build().config)]) {
        c.racks = { use: 'new' };
        const { passed, unchecked, findings } = evaluate(c, {}, undefined, locale);
        const names = [...passed, ...unchecked, ...findings].map((x) =>
          'title' in x ? x.title : x.label,
        );
        expect(names.filter((n) => /^[a-z-]+\.[a-z-]+$/.test(n))).toEqual([]);
      }
  });

  it('has a name and a sentence for every explained word', () => {
    for (const { common } of Object.values(MESSAGES))
      expect(Object.keys(common.glossary).sort()).toEqual(Object.keys(common.termName).sort());
  });

  it('uses one word for one thing in German', () => {
    const wrong = /Subskription|gefenc|\bUPS an|Plattenausfall|QDevice-(Zeuge|Witness)|Tie-Break|ß/;
    expect(texts(MESSAGES.de).filter(([, t]) => wrong.test(t))).toEqual([]);
    // The menus of Proxmox VE are in the reader's language too.
    expect(texts(MESSAGES.de).filter(([, t]) => /Datacenter →/.test(t))).toEqual([]);
  });

  it('spells file names as German is written without umlauts', () => {
    expect(fileSlug('Ablösung für Zürich & Übersee')).toBe('abloesung-fuer-zuerich-uebersee');
    expect(fileSlug('Café 2')).toBe('cafe-2');
  });

  it('offers the samples in the language of the reader', () => {
    for (const { app } of Object.values(MESSAGES))
      expect(Object.keys(app.samples.items).sort()).toEqual(SAMPLES.map((s) => s.id).sort());
  });
});

describe('the rows of a rack', () => {
  const devices = [
    { at: 1, units: 2 },
    { at: 3, units: 1 },
    { at: 40, units: 1 },
  ];

  it('draws a long run of free units as one, and short ones as they are', () => {
    const r = rackRows(42, devices, false);
    expect(r.bands.map((b) => [b.from, b.units, b.free])).toEqual([
      [1, 3, false],
      [4, 36, true],
      [40, 1, false],
      [41, 2, false],
    ]);
    expect(r.height).toBe(3 + 2 + 1 + 2);
    expect(r.bottomOf(1)).toBe(0);
    expect(r.bottomOf(4)).toBe(3);
    expect(r.bottomOf(40)).toBe(5);
    expect(r.bottomOf(43)).toBe(r.height);
    // Back and forth, outside the band to the unit.
    for (const u of [1, 2, 3, 40, 41, 42]) expect(r.unitAt(r.bottomOf(u) + 0.001)).toBe(u);
    expect(r.unitAt(4)).toBe(22);
  });

  it('draws every unit when asked, or when there is no long run', () => {
    expect(rackRows(42, devices, true).height).toBe(42);
    expect(rackRows(MIN_BAND - 1, [], false).height).toBe(MIN_BAND - 1);
    expect(rackRows(42, devices, true).bottomOf(40)).toBe(39);
  });
});

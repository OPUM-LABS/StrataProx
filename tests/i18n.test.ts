// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { dateLocale, preferredLocale } from '../src/i18n/locale.ts';
import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { qdeviceGuide } from '../src/engine/qdeviceGuide.ts';
import { evaluate, registry } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { MESSAGES, en } from '../src/i18n/index.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

type Tree = { [k: string]: unknown };

/** Walks both catalogs side by side and reports structural mismatches. */
function compare(a: unknown, b: unknown, path: string, problems: string[]) {
  if (typeof a === 'string') {
    if (typeof b !== 'string') problems.push(`${path}: expected a string`);
    else if (b.trim() === '') problems.push(`${path}: empty translation`);
    return;
  }
  if (typeof a === 'function') {
    if (typeof b !== 'function') problems.push(`${path}: expected a function`);
    else if (a.length !== b.length)
      problems.push(`${path}: takes ${b.length} arguments instead of ${a.length}`);
    return;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) problems.push(`${path}: array length differs`);
    return;
  }
  if (a && typeof a === 'object') {
    if (!b || typeof b !== 'object') {
      problems.push(`${path}: missing`);
      return;
    }
    for (const k of Object.keys(a))
      compare((a as Tree)[k], (b as Tree)[k], `${path}.${k}`, problems);
    for (const k of Object.keys(b)) if (!(k in a)) problems.push(`${path}.${k}: not in English`);
  }
}

describe('catalogs', () => {
  it('German has every English key with the same shape', () => {
    const problems: string[] = [];
    compare(en, MESSAGES.de, 't', problems);
    expect(problems).toEqual([]);
  });

  it('German texts are not just copies of long English sentences', () => {
    const copies: string[] = [];
    const walk = (a: unknown, b: unknown, path: string) => {
      if (typeof a === 'string' && typeof b === 'string') {
        // Product names ("Veeam Backup & Replication") may stay; English prose may not.
        if (a === b && /\b(the|and|or|to|of|is|are|with|for|on|in|a)\b/.test(a)) copies.push(path);
      } else if (a && typeof a === 'object' && b && typeof b === 'object') {
        for (const k of Object.keys(a)) walk((a as Tree)[k], (b as Tree)[k], `${path}.${k}`);
      }
    };
    walk(en, MESSAGES.de, 't');
    expect(copies).toEqual([]);
  });
});

describe('common helpers', () => {
  const de = MESSAGES.de.common;

  it('uses a decimal comma in German but leaves addresses alone', () => {
    expect(de.num('15.4 TB')).toBe('15,4 TB');
    expect(en.common.num('15.4 TB')).toBe('15.4 TB');
  });

  it('translates known validation messages and patterns', () => {
    expect(de.validationError('Enter an IPv4 address')).toBe('IPv4-Adresse eingeben');
    expect(de.validationError('Must be between 0.1 and 100 TB')).toBe(
      'Muss zwischen 0,1 und 100 TB liegen',
    );
    expect(de.validationError('VNI must be between 1 and 16777215')).toBe(
      'Die VNI muss zwischen 1 und 16777215 liegen',
    );
    expect(de.validationError('“vmbr0” is already used by another NIC')).toBe(
      '„vmbr0“ wird bereits von einer anderen NIC verwendet',
    );
  });

  it('leaves unknown messages and English unchanged', () => {
    expect(de.validationError('Something new')).toBe('Something new');
    expect(en.common.validationError('Enter an IPv4 address')).toBe('Enter an IPv4 address');
  });
});

describe('health checks', () => {
  it('every rule has a label in every language', () => {
    for (const locale of ['en', 'de'] as const) {
      const t = MESSAGES[locale].rules;
      const all: Record<string, unknown> = {
        ...t.cluster,
        ...t.network,
        ...t.storage,
        ...t.backup,
        ...t.live,
      };
      const missing = registry.map((r) => r.id).filter((id) => !(id in all));
      expect(missing, locale).toEqual([]);
    }
  });

  it('German findings keep the English fingerprints, so acceptances survive a language switch', () => {
    for (const s of SAMPLES) {
      const { config } = s.build();
      const en = evaluate(config, {}, registry, 'en');
      const de = evaluate(config, {}, registry, 'de');
      expect(de.findings.map((f) => [f.ruleId, f.fingerprint])).toEqual(
        en.findings.map((f) => [f.ruleId, f.fingerprint]),
      );
      expect(de.score).toBe(en.score);
      for (const [i, f] of de.findings.entries()) {
        expect(f.title, f.ruleId).not.toBe(en.findings[i]!.title);
      }
    }
  });
});

describe('engine-built finding texts', () => {
  const find = (c: ProjectConfig, id: string, locale: 'en' | 'de') =>
    evaluate(c, {}, registry, locale).findings.find((f) => f.ruleId === id);

  it('translates SDN problems but keeps the fingerprint', () => {
    const c = cleanConfig();
    c.network.stack = 'sdn';
    const v = { alias: '', subnet: '10.20.0.0/24', gateway: '10.30.0.1', snat: false };
    c.network.sdn.vnets = [{ ...v, id: 'web', tag: 200 }];
    const en = find(c, 'sdn.config', 'en')!;
    const de = find(c, 'sdn.config', 'de')!;
    expect(en.detail).toBe('web: gateway 10.30.0.1 is outside 10.20.0.0/24.');
    expect(de.detail).toBe('web: Gateway 10.30.0.1 liegt ausserhalb von 10.20.0.0/24.');
    expect(de.fingerprint).toBe(en.fingerprint);
  });

  it('translates NIC name conflicts', () => {
    const c = cleanConfig({
      network: { nicGroups: [{ count: 2, speed: '1G', names: ['vmbr0', 'eno2'] }] },
    });
    expect(find(c, 'network.nic-names', 'de')!.detail).toBe(
      'nic0: „vmbr0“ ist für ein erzeugtes Bond-, Bridge- oder Loopback-Interface reserviert. Die erzeugte /etc/network/interfaces wäre ungültig.',
    );
  });
});

describe('engine output in German', () => {
  // Prose that is clearly English; commands and identifiers are excluded by the callers.
  const ENGLISH = /\b(the|and|with|your|each|should|must|before|after|which|when|only|every)\b/;
  const prose = (texts: string[]) => texts.filter((s) => ENGLISH.test(s));

  for (const s of SAMPLES) {
    it(`${s.title}: same structure, German prose`, () => {
      const { config } = s.build();
      const plan = planNetwork(config, undefined, 'de');

      const en = generateChecklist(config, planNetwork(config));
      const de = generateChecklist(config, plan, 'de');
      expect(de.map((x) => x.id)).toEqual(en.map((x) => x.id));
      expect(prose(de.flatMap((x) => [x.title, x.detail]))).toEqual([]);

      const guide = qdeviceGuide(config, plan, 'de');
      expect(guide.sections.map((x) => x.id)).toEqual(
        qdeviceGuide(config, planNetwork(config)).sections.map((x) => x.id),
      );
      expect(
        prose([
          guide.verdict,
          ...guide.sections.flatMap((x) => [x.title, ...x.paragraphs, ...(x.bullets ?? [])]),
        ]),
      ).toEqual([]);

      const facts = summaryFacts(config, plan, 'de');
      expect(prose(facts.flatMap((g) => [g.title, ...g.facts.flat()]))).toEqual([]);

      const topo = buildTopology(config, plan, 'de');
      expect(prose([topo.caption, ...topo.legend.map((l) => l.label)])).toEqual([]);
      expect(prose(plan.notes)).toEqual([]);
    });
  }
});

describe('language of a first visit', () => {
  it('takes the first browser language the app has', () => {
    expect(preferredLocale(['en-US', 'de-CH', 'fr-CH'])).toBe('en');
    expect(preferredLocale(['de-CH', 'en-US'])).toBe('de');
    expect(preferredLocale(['fr-CH', 'de-CH', 'en'])).toBe('de');
    expect(preferredLocale(['fr-FR'])).toBe('en');
    expect(preferredLocale([])).toBe('en');
  });
});

describe('dates and times', () => {
  const at = new Date('2026-12-21T15:36:00');
  const write = (locale: 'en' | 'de', languages: string[]) =>
    new Intl.DateTimeFormat(dateLocale(locale, languages), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(at);

  it('are in the language of the app, with 24 hours', () => {
    expect(dateLocale('en', ['en-GB', 'de-CH'])).toBe('en-GB-u-hc-h23');
    expect(dateLocale('en', ['de-CH', 'en-US'])).toBe('en-US-u-hc-h23');
    expect(dateLocale('en', ['de-CH'])).toBe('en-CH-u-hc-h23');
    expect(dateLocale('de', ['de-CH'])).toBe('de-CH-u-hc-h23');
    expect(dateLocale('de', ['en-US'])).toBe('de-US-u-hc-h23');
    expect(dateLocale('en', [])).toBe('en-u-hc-h23');
    expect(dateLocale('en', ['fr'])).toBe('en-u-hc-h23');
    for (const language of ['de-CH', 'en-US']) expect(write('en', [language])).toMatch(/15:36$/);
  });
});

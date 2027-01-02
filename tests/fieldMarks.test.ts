// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Finding } from '../src/engine/rulesEngine.ts';
import { framedFindings, markFields, type FieldMark } from '../src/lib/fieldMarks.ts';

/** As much of an element as the marks need: its data attributes, and what is inside. */
type Fake = { dataset: { field?: string; finding?: string }; inside: Fake[] };
const fake = (field?: string, inside: Fake[] = []): Fake => ({
  dataset: field ? { field } : {},
  inside,
});
const all = (n: Fake): Fake[] => n.inside.flatMap((c) => [c, ...all(c)]);
const asNode = (n: Fake): ParentNode =>
  Object.assign(n, {
    querySelectorAll: (q: string) =>
      all(n)
        .filter(
          (c) =>
            (q.includes('[data-field]') && c.dataset.field !== undefined) ||
            (q.includes('[data-finding]') && c.dataset.finding !== undefined),
        )
        .map(asNode),
    querySelector: (q: string) => all(n).find((c) => q === `[data-field="${c.dataset.field}"]`) ?? null, // prettier-ignore
  }) as unknown as ParentNode;

const PORTS = 'network.switch.portsPerSwitch';
const critical = new Map<string, FieldMark>([[PORTS, 'critical']]);

describe('the frame around what a finding is about', () => {
  beforeEach(() => vi.stubGlobal('CSS', { escape: (s: string) => s }));
  afterEach(() => vi.unstubAllGlobals());

  it('goes when the element is the place of the field no more', () => {
    const [a, b] = [fake(), fake(PORTS)];
    const root = asNode(fake(undefined, [a, b]));
    markFields(root, critical);
    expect([a.dataset.finding, b.dataset.finding]).toEqual([undefined, 'critical']);
    // Put right: the first switch is the place again, and nothing is wrong.
    delete b.dataset.field;
    a.dataset.field = PORTS;
    markFields(root, new Map());
    expect([a.dataset.finding, b.dataset.finding]).toEqual([undefined, undefined]);
  });

  it('moves with the field to another switch', () => {
    const [a, b] = [fake(PORTS), fake()];
    const root = asNode(fake(undefined, [a, b]));
    markFields(root, critical);
    delete a.dataset.field;
    b.dataset.field = PORTS;
    markFields(root, critical);
    expect([a.dataset.finding, b.dataset.finding]).toEqual([undefined, 'critical']);
  });

  it('is around the innermost of two with the same field', () => {
    const control = fake(PORTS);
    const section = fake(PORTS, [control]);
    markFields(asNode(fake(undefined, [section])), critical);
    expect([section.dataset.finding, control.dataset.finding]).toEqual([undefined, 'critical']);
  });
});

it('a frame knows every warning it is about, the critical one first', () => {
  const f = (ruleId: string, field: string | undefined, severity: string, status = 'open') =>
    ({ ruleId, field, severity, status }) as unknown as Finding;
  const of = framedFindings([
    f('a', 'x', 'warning'),
    f('b', 'x', 'critical'),
    f('c', 'y', 'info'),
    f('d', 'z', 'warning', 'accepted'),
    f('e', undefined, 'critical'),
  ]);
  expect([...of].map(([field, list]) => [field, list.map((x) => x.ruleId)])).toEqual([['x', ['b', 'a']]]); // prettier-ignore
});

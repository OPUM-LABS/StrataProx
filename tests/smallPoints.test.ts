// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { portSets, portsRenamed, withServerPorts } from '../src/engine/serverPorts.ts';
import { withoutServers } from '../src/model/serverEdit.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withServerThere } from '../src/model/order.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const SOURCES = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }); // prettier-ignore

it('dates have one style: no bare ones, and none with the month as a number', () => {
  const bad = Object.entries(SOURCES).flatMap(
    ([file, text]) =>
    /toLocale(?:Date)?String\((?:dates|dateLocale)\)|dateStyle: 'short', timeStyle|toLocaleDateString\([^,()]+\)/.test(text) && !/firstSteps/.test(file) ? [file] : [], // prettier-ignore
  );
  expect(bad).toEqual([]);
});

describe('servers that are there already', () => {
  const c = cleanConfig({});
  const count = (x: ProjectConfig) =>
    new Map(toOrder(billOfMaterials(x, planNetwork(x))).map((l) => [l.id, l.count]));

  it('are not ordered, nor what is in them', () => {
    const [all, two] = [count(c), count(withServerThere(c, 2, true))];
    for (const id of ['servers', 'cpu-open', 'nic-1G', 'boot'])
      expect(two.get(id), id).toBe((all.get(id)! / 3) * 2);
    // Cables and switches are bought all the same.
    expect(two.get('switches')).toBe(all.get('switches'));
    const none = [1, 2, 3].reduce((x, n) => withServerThere(x, n, true), c);
    expect(count(none).has('servers')).toBe(false);
    expect(withServerThere(withServerThere(c, 2, true), 2, false)).toEqual(c);
  });

  it('keep it when another server goes', () => {
    expect(withoutServers(withServerThere(c, 3, true), [1]).order?.serversThere).toEqual([2]);
  });
});

it('ports that are called otherwise after another speed are named', () => {
  const c = cleanConfig({});
  const at = portSets(c)[0]!;
  const nics = planNetwork(c).nics;
  const last = nics.at(-1)!;
  const next = withServerPorts(c, at, [last.ref], { speed: '1G' });
  const said = portsRenamed(c, next, at);
  expect(said).toContainEqual({ from: last.name, to: 'nic2' });
  expect(portsRenamed(c, c, at)).toEqual([]);
});

it('a document that nobody has approved says so', () => {
  const text = (level: 'design' | 'page' | 'emergency') => {
    const config = cleanConfig({});
    config.report = { ...config.report, level };
    return reportMarkdown(buildReport({ ...createDefaultProject(), config }, { now: new Date('2026-12-31T12:00:00Z') }).report); // prettier-ignore
  };
  for (const level of ['design', 'page'] as const)
    expect(text(level)).toMatch(/Checked and approved\W+not yet/);
  expect(text('emergency')).not.toContain('not yet');
});

it('a table that scrolls keeps its hidden texts, or a phone could move the whole page sideways', () => {
  const bad = Object.entries(SOURCES).flatMap(
    ([file, text]) =>
    [...text.matchAll(/className="([^"]*overflow-x-auto[^"]*)"[^>]*>\s*<table/g)].some((m) => !/\b(relative|sticky|absolute)\b/.test(m[1]!)) ? [file] : [], // prettier-ignore
  );
  expect(bad).toEqual([]);
});

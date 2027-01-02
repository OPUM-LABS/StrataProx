// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { LOCALES } from '../src/i18n/types.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const bacula = (product = 'Bacula') =>
  cleanConfig({ backup: { solution: 'other', product, offsiteCopy: true } });
const project = (config: ProjectConfig) => ({ ...createDefaultProject(), config });

describe('a backup product StrataProx does not set up', () => {
  it('counts as a backup', () => {
    const ids = evaluate(bacula()).findings.map((f) => f.ruleId);
    expect(ids).not.toContain('backup.none');
    expect(ids).not.toContain('backup.no-offsite');
    const inside = bacula();
    inside.backup.offsiteCopy = false;
    const f = evaluate(inside).findings.find((x) => x.ruleId === 'backup.no-offsite')!;
    // Its own words: no job of Proxmox Backup Server helps here.
    expect(f.detail).not.toMatch(/PBS|Veeam/);
  });

  it('stands in the plan with its name, and brings no steps, parts or cables of its own', () => {
    for (const locale of LOCALES)
      for (const product of ['Bacula', '']) {
        const c = bacula(product);
        const plan = planNetwork(c);
        const steps = buildDeploymentPlan(c, plan, locale);
        const all = [...steps.prepare, ...steps.perNode.flat(), ...steps.cluster];
        const own = all.filter((s) => s.id.startsWith('backup.'));
        expect(own.map((s) => s.id)).toEqual(['backup.other', 'backup.offsite']);
        if (product) expect(own[0]!.title).toContain('Bacula');
        expect(`${own[0]!.title} ${own[0]!.detail}`).not.toMatch(/undefined|Veeam/);
        const parts = billOfMaterials(c, plan, locale).map((l) => l.id);
        for (const id of ['pbs', 'veeam', 'offsite']) expect(parts).not.toContain(id);
        expect(cableRuns(c, plan).filter((r) => r.device === 'pbs' || r.device === 'veeam')).toEqual([]); // prettier-ignore
        const box = buildTopology(c, plan, locale, { width: 900 }).boxes;
        expect(box.map((b) => b.id)).toContain('other-backup');
        expect(box.map((b) => b.id)).not.toContain('no-backup');
        if (product) expect(exportMarkdown(project(c), { locale })).toContain('Bacula');
      }
  });
});

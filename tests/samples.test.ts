// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { openItems } from '../src/engine/openItems.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';

const NOW = new Date('2026-12-17T12:00:00Z');

describe('sample projects', () => {
  it('have unique ids', () => {
    expect(new Set(SAMPLES.map((s) => s.id)).size).toBe(SAMPLES.length);
  });

  for (const s of SAMPLES) {
    describe(s.title, () => {
      const project = s.build(NOW);

      it('is a valid project', () => {
        expect(ProjectDataSchema.safeParse(project).success).toBe(true);
      });

      it('follows the recommendations (no open warnings or critical findings)', () => {
        const e = evaluate(project.config, project.riskAcceptances);
        const open = e.findings.filter((f) => f.severity !== 'info' && f.status === 'open');
        expect(open.map((f) => f.ruleId)).toEqual([]);
      });

      // The start page calls them finished, and they are the first thing somebody new sees.
      it('is finished: nothing is asked, and everything can be ordered', () => {
        const { config, riskAcceptances } = project;
        const items = openItems(config, evaluate(config, riskAcceptances).findings, 0);
        expect(items.map((i) => ('id' in i ? i.id : i.finding.ruleId))).toEqual([]);
        const open = billOfMaterials(config, planNetwork(config)).filter((l) => l.open);
        // How far two rooms are apart is known only on site.
        expect(open.map((l) => l.item).filter((x) => !/cable/i.test(x))).toEqual([]);
      });

      it('explains every deliberate deviation', () => {
        const e = evaluate(project.config, project.riskAcceptances);
        for (const id of Object.keys(project.riskAcceptances))
          expect(e.findings.find((f) => f.ruleId === id)?.status, id).toBe('accepted');
      });

      it('plans the network without fallbacks', () => {
        const plan = planNetwork(project.config);
        expect(plan.notes.join(' ')).not.toMatch(/does not fit|not enough/i);
      });

      it('exports to Markdown', () => {
        expect(exportMarkdown(project, { now: NOW })).toMatchSnapshot();
      });
    });
  }
});

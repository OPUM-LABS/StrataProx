import { describe, expect, it } from 'vitest';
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

      it('has no critical findings', () => {
        const e = evaluate(project.config);
        expect(e.findings.filter((f) => f.severity === 'critical').map((f) => f.ruleId)).toEqual(
          [],
        );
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

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { switchLoop } from '../src/engine/switchLoop.ts';
import { withSecondLink } from '../src/engine/plugIn.ts';
import { plainLinks } from '../src/engine/cables.ts';
import { withAsOne } from '../src/engine/haveAnswers.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

/** Sven, round 29: two switches that cannot act as one, and the cable between them. */
const apart = (): ProjectConfig => {
  const s = SAMPLES.map((x) => x.build().config).find((c) => c.storage.primary === 'shared-file' && c.network.switch.redundantSwitches)!; // prettier-ignore
  const c = withAsOne(s, 'no');
  const without = (c.switchFaces?.own ?? []).filter((o) => !o.far);
  return { ...c, switchFaces: { faces: {}, ...c.switchFaces, own: without } };
};
const linked = () => withSecondLink(apart(), [0, 1]);
const plan = (c: ProjectConfig) => planNetwork(c);

describe('a cable of a server', () => {
  const bond = (c: ProjectConfig) => plan(c).links.find((l) => l.kind === 'bond')!.name;
  const says = (c: ProjectConfig) => simulateFailure(c, plan(c), { kind: 'bond-cable', node: 1, link: bond(c) }, 'en').effects.map((e) => e.text).join(' '); // prettier-ignore
  it('leaves the server alone where no cable joins the switches', () => {
    expect(plainLinks(apart())).toHaveLength(0);
    expect(says(apart())).toContain('no cable leads from there');
  });
  it('is harmless where the cable between them is as fast, and slow where it is not', () => {
    const c = linked();
    expect(says(c)).toContain('nothing else changes');
    const key = switchFaces(c, plan(c), {}, 'en', true)
      .flatMap((f) => f.cables)
      .find((k) => k.far)!;
    expect(key.speed).toBeTruthy();
  });
});

describe('the cable between the switches', () => {
  const c = linked();
  it('is drawn red, and in the failover tests and on the emergency sheet', () => {
    expect(evaluate(c).findings.some((f) => f.ruleId === 'network.pair-one-cable')).toBe(true);
    const sim = simulateFailure(c, plan(c), { kind: 'peer', pair: [0, 1] }, 'en');
    expect(sim.effects.map((e) => e.text).join(' ')).not.toContain('only from the same network');
    const ids = failoverTests(c, plan(c)).map((s) => s.id);
    expect(ids.includes('validate.fail-peer')).toBe(sim.verdict !== 'outage');
    const s = SAMPLES.map((x) => x.build()).find((x) => x.config.storage.primary === 'shared-file' && x.config.network.switch.redundantSwitches)!; // prettier-ignore
    const paper = JSON.stringify(buildReport({ ...s, config: { ...c, report: { ...c.report, level: 'emergency' } } })); // prettier-ignore
    expect(paper).toContain('lit at both ends');
  });
  it('gets a second one without a loop, or none is offered', () => {
    const finding = evaluate(c).findings.find((f) => f.ruleId === 'network.pair-one-cable')!;
    const p = { ...SAMPLES[0]!.build(), config: c };
    for (const x of fixesFor(p, finding, 'en'))
      expect(switchLoop(x.config, plan(x.config))).toBeNull();
  });
});

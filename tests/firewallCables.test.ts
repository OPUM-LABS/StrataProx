// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cableTables } from '../src/engine/cableTable.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { staysHere, withCablesOn } from '../src/engine/plugIn.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { routerCables } from '../src/engine/switchFailure.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig, type RouterConfig, type SwitchId } from '../src/model/schema.ts'; // prettier-ignore
import { withoutSwitch, withSwitchCount } from '../src/model/switchEdit.ts';

const design = (router: Partial<RouterConfig>, switches = 2) => {
  const { config } = structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0))); // prettier-ignore
  const c = withSwitchCount(config, switches);
  c.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [], ...router };
  return c;
};
const on = (c: ProjectConfig) => routerCables(c).map((x) => x.switch);
const drawn = (c: ProjectConfig) => {
  const faces = switchFaces(c, planNetwork(c), {}, 'en', true);
  return faces.flatMap((f) => f.cables.filter((k) => k.key.startsWith('router')).map((k) => `${k.key} ${f.id}`)).sort(); // prettier-ignore
};
const move = (c: ProjectConfig, key: string, from: SwitchId, to: SwitchId) => withCablesOn(c, { from, keys: [key], to }); // prettier-ignore
const alone = (c: ProjectConfig) => evaluate(c).findings.some((f) => f.ruleId === 'spof.router-one-switch'); // prettier-ignore

describe('the cables of a firewall', () => {
  it('two of them go to one switch each, as long as nobody says otherwise', () => {
    const c = design({ pair: true });
    expect([on(c), drawn(c), alone(c)]).toEqual([[0, 1], ['router 0', 'router-2 1'], false]);
  });
  it('the second one can go to the other switch, also with one room only', () => {
    const c = design({ pair: true });
    const cable = switchFaces(c, planNetwork(c), {}, 'en', true)[1]!.cables.find((k) => k.key === 'router-2')!; // prettier-ignore
    expect(staysHere(c, planNetwork(c), cable, '0')).toBeNull();
    const next = move(c, 'router-2', '1', '0');
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    expect([on(next), drawn(next)]).toEqual([
      [0, 0],
      ['router 0', 'router-2 0'],
    ]);
    // The lists have it there, and the check says what that means.
    const [a, b] = cableTables(next, planNetwork(next));
    expect(a!.rows.filter((r) => r.key.startsWith('router'))).toHaveLength(2);
    expect(b!.rows.filter((r) => r.key.startsWith('router'))).toEqual([]);
    expect(alone(next)).toBe(true);
    // And back: nothing of it is left.
    const back = move(next, 'router-2', '0', '1');
    expect(back.network.router).toEqual(c.network.router);
  });
  it('the first one moves without the second', () => {
    const next = move(design({ pair: true }), 'router', '0', '1');
    expect(drawn(next)).toEqual(['router 1', 'router-2 1']);
  });
  it('also those of one firewall with two cables, and of one with a single cable', () => {
    expect(drawn(move(design({ bothSwitches: true }), 'router/2', '1', '0'))).toEqual(['router 0', 'router/2 0']); // prettier-ignore
    expect(drawn(move(design({}), 'router', '0', '1'))).toEqual(['router 1']);
  });
  it('one that is arranged by hand keeps the other cables where they are', () => {
    const c = design({ pair: true });
    for (const f of switchFaces(c, planNetwork(c), {}, 'en', true)) c.switchFaces = withDrawn(c.switchFaces, f); // prettier-ignore
    const at = (x: ProjectConfig) => switchFaces(x, planNetwork(x), {}, 'en', true).flatMap((f) => f.ports.flatMap((p) => (p.cable && p.cable.key !== 'router-2' ? [`${f.id} ${p.number} ${p.cable.key}`] : []))); // prettier-ignore
    expect(at(move(c, 'router-2', '1', '0'))).toEqual(at(c));
  });
  it('goes back to its usual switch when the chosen one goes', () => {
    const next = move(design({}, 3), 'router', '0', '1');
    expect(on(next)).toEqual([1]);
    const less = withoutSwitch(next, 1);
    expect(on(less)).toEqual([0]);
    expect(ProjectConfigSchema.safeParse(less).success).toBe(true);
  });
});

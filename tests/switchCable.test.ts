// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { linkedPairs } from '../src/engine/peerFailure.ts';
import { withSwitchesLinked } from '../src/engine/plugIn.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { withAbility } from '../src/model/switchEdit.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** What Ulrike needed in round 28: two switches that cannot act as one, and a NAS with two controllers. */

const nas = (): ProjectConfig => {
  const c = SAMPLES.map((x) => x.build().config).find((x) => x.storage.primary === 'shared-file')!;
  c.network.switch.redundantSwitches = true;
  c.network.switch = withAbility(c, 0, { with: null }).network.switch;
  c.cluster.haRequired = true;
  return withSwitchesLinked(c);
};
const fails = (c: ProjectConfig, kind: string) => {
  const plan = planNetwork(c);
  const o = failureOptions(c, plan, 'en', true).filter((x) => x.scenario.kind === kind);
  return o.map((x) => ({ label: x.label, ...simulateFailure(c, plan, x.scenario, 'en') }));
};
const ids = (c: ProjectConfig) => evaluate(c, {}).findings.map((f) => f.ruleId);

describe('the cable between two switches that cannot act as one', () => {
  it('is among the failures, and says that nothing changes over', () => {
    const c = nas();
    expect(linkedPairs(c)).toHaveLength(1);
    const [cable] = fails(c, 'peer');
    expect(cable!.label).toBe('The cable between Switch A and B breaks');
    const text = cable!.effects.map((e) => e.text).join('\n');
    expect(text).toContain('no server changes over');
    expect(text).toContain('A second cable');
    // No cable of a server goes down with it.
    expect(new Set(Object.values(cable!.links))).toEqual(new Set(['up']));
  });
  it('is a warning as long as it is the only one, and the solution plugs in a second', () => {
    const c = nas();
    expect(ids(c)).toContain('network.pair-one-cable');
    const p = { ...SAMPLES[0]!.build(), config: c };
    const finding = evaluate(c, {}).findings.find((f) => f.ruleId === 'network.pair-one-cable')!;
    const solved = fixesFor(p, finding)[0]!.config;
    expect(linkedPairs(solved)[0]!.cables).toBe(2);
    expect(ids(solved)).not.toContain('network.pair-one-cable');
    expect(fails(solved, 'peer')[0]!.verdict).toBe('degraded');
  });
  it('gets no second one where the switches know no LACP: that would be a loop', () => {
    const c = nas();
    c.network.switch = withAbility(c, 0, { lacp: false }).network.switch;
    const finding = evaluate(c, {}).findings.find((f) => f.ruleId === 'network.pair-one-cable')!;
    expect(fixesFor({ ...SAMPLES[0]!.build(), config: c }, finding)).toEqual([]);
  });
  it('leaves no switch out of the tests', () => {
    const c = nas();
    const tests = failoverTests(c, planNetwork(c)).map((s) => s.id);
    expect(tests).toEqual(expect.arrayContaining(['validate.fail-switch-a', 'validate.fail-switch-b'])); // prettier-ignore
  });
});

describe('a NAS', () => {
  it('can fail as a whole, and one of two controllers takes over', () => {
    const c = nas();
    expect(fails(c, 'storage').map((x) => x.verdict)).toEqual(['outage']);
    expect(ids(c)).toContain('spof.nas');
    c.storage.nasControllers = 2;
    expect(fails(c, 'storage').map((x) => x.verdict)).toEqual(['outage', 'degraded']);
    expect(ids(c)).not.toContain('spof.nas');
  });
  it('in a network of its own keeps the VLAN of that one', () => {
    const c = nas();
    c.network.serverNets = [{ id: 'net1', name: 'Second NAS', vlan: 33, subnet: '10.10.33.0/24' }];
    c.storage.extra = [{ ...structuredClone(SAMPLES[0]!.build().config.storage.extra[0] ?? {}), id: 'nas2', kind: 'shared-file', fileProtocol: 'nfs', content: ['iso'], addresses: ['10.10.33.5'] } as never]; // prettier-ignore
    expect(ids(c)).not.toContain('network.address-outside');
    const rows = cableTables(c, planNetwork(c)).flatMap((t) => t.rows).filter((r) => r.key.startsWith('nas-nas2')); // prettier-ignore
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.untagged === 33)).toBe(true);
  });
});

describe('Ceph in a design that had none', () => {
  it('takes no VLAN that is in use', () => {
    const c = nas();
    c.network.stack = 'linux';
    c.network.guestVlans = [{ vlan: 30, name: 'Cameras', subnet: '10.10.30.0/24' } as never];
    const s = createProjectStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }); // prettier-ignore
    s.getState().loadProject({ ...SAMPLES[0]!.build(), config: c });
    s.getState().updateStorage({ primary: 'ceph' });
    const { cephPublic } = s.getState().config.network.addressing.vlans;
    expect(cephPublic.id).not.toBe(30);
    expect(cephPublic.subnet).not.toBe('10.10.30.0/24');
  });
});

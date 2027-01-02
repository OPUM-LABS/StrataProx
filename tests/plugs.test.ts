// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { misfitOf, plugName, usualPlug } from '../src/engine/plugs.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  portKinds,
  switchFaces,
  switchSvg,
  withDrawn,
  withGroups,
  withPortPlug,
  withPortsLike,
} from '../src/engine/switchFaces.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withPortCables } from '../src/model/order.ts';
import {
  ProjectConfigSchema,
  type CableKind,
  type ProjectConfig,
  type SwitchId,
  type SwitchPortGroup,
} from '../src/model/schema.ts';

/** Which cable goes into which port (2026-12-29). */

/** Three servers with two ports of 1 GbE and two of 10 GbE, these with this cable. */
const design = (fast: CableKind, groups?: SwitchPortGroup[]): ProjectConfig => {
  let c = createDefaultProject().config;
  c.network.switch.redundantSwitches = true;
  c.network.oob.placement = 'none';
  c.backup.solution = 'none';
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 2, speed: '10G' },
  ];
  c = withPortCables(c, ['1.0', '1.1'], { kind: fast });
  // As somebody entered them, not as StrataProx suggests them.
  if (groups) c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
  return c;
};
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const face = (c: ProjectConfig, id: SwitchId = '0') => facesOf(c).find((f) => f.id === id)!;
const USUAL: SwitchPortGroup[] = [
  { count: 8, speed: '1G', name: '' },
  { count: 8, speed: '10G', name: '' },
];
const found = (c: ProjectConfig) =>
  evaluate(c).findings.find((f) => f.ruleId === 'network.plug-fits' && f.severity !== undefined);

describe('a cable and a port', () => {
  it('fit when both are jacks or both are slots', () => {
    expect(misfitOf({ plug: 'rj45', speed: '10G' }, { plug: 'rj45', speed: '10G' })).toBeNull();
    expect(misfitOf({ plug: 'sfp', speed: '10G' }, { plug: 'sfp', speed: '10G' })).toBeNull();
    // Nobody knows what an own device has.
    expect(misfitOf({ speed: null }, { plug: 'sfp', speed: '10G' })).toBeNull();
  });

  it('RJ45 goes into SFP+ with a module only, and the other way round not at all', () => {
    expect(misfitOf({ plug: 'rj45', speed: '10G' }, { plug: 'sfp', speed: '10G' })).toBe('module');
    // As large as SFP+; a QSFP slot takes none.
    expect(misfitOf({ plug: 'rj45', speed: '10G' }, { plug: 'sfp', speed: '25G' })).toBe('module');
    expect(misfitOf({ plug: 'rj45', speed: '10G' }, { plug: 'sfp', speed: '40G' })).toBe('no');
    expect(misfitOf({ plug: 'sfp', speed: '10G' }, { plug: 'rj45', speed: '10G' })).toBe('no');
  });

  it('has the connector switches usually have, or the one its name says', () => {
    expect([usualPlug('1G'), usualPlug('2.5G'), usualPlug('10G'), usualPlug('100G')]).toEqual(['rj45', 'rj45', 'sfp', 'sfp']); // prettier-ignore
    expect([usualPlug('1G', 'sfp'), usualPlug('10G', 'ether')]).toEqual(['sfp', 'rj45']);
    expect([plugName('rj45', '10G'), plugName('sfp', '10G'), plugName('sfp', '25G')]).toEqual(['RJ45', 'SFP+', 'SFP28']); // prettier-ignore
  });
});

describe('the ports of a switch', () => {
  it('are suggested as the cables need them, and stay so', () => {
    const c = design('copper');
    const kinds = (x: ProjectConfig) => face(x).ports.filter((p) => p.cable).every((p) => p.misfit === null); // prettier-ignore
    expect(kinds(c)).toBe(true);
    const drawn = { ...c, switchFaces: withDrawn(c.switchFaces, face(c)) };
    expect(kinds(drawn)).toBe(true);
    expect(ProjectConfigSchema.safeParse(drawn).success).toBe(true);
    expect(found(c)).toBeUndefined();
  });

  it('with 10 GbE RJ45 in SFP+ need a module each: said, and on the order list', () => {
    const c = design('copper', USUAL);
    // The switch has slots, as somebody said; else it is taken to have what the servers have.
    c.network.jacks = { switches: { a: 'sfp', b: 'sfp', '0': 'sfp', '1': 'sfp' } as never };
    const odd = facesOf(c).flatMap((f) => f.ports.filter((p) => p.misfit));
    expect(odd).toHaveLength(6);
    expect(found(c)).toMatchObject({ severity: 'info', title: '6 cables need a module at the switch' }); // prettier-ignore
    const line = billOfMaterials(c, planNetwork(c), 'en').find((l) => /10GBASE-T/.test(l.item));
    expect([line?.count, line?.item]).toEqual([6, 'Transceiver SFP+ RJ45 (10GBASE-T)']);
    expect(billOfMaterials(design('dac', USUAL), planNetwork(design('dac', USUAL)), 'en').some((l) => /BASE-T\)/.test(l.item))).toBe(false); // prettier-ignore
  });

  it('that are RJ45 take no DAC: it cannot be built like that', () => {
    let c = design('dac', USUAL);
    expect(found(c)).toBeUndefined();
    // Somebody said that they are plugged in like this.
    for (const f of facesOf(c))
      c = { ...c, switchFaces: withPortPlug(c.switchFaces, { ...f, byUser: true }, f.ports.slice(8), 'rj45') }; // prettier-ignore
    expect(found(c)).toMatchObject({ severity: 'critical', title: '6 cables do not fit their switch ports' }); // prettier-ignore
    // Those between the switches have the plug of the ports, until somebody chooses another one.
    const order = { cables: {} };
    // The other cable is all it takes.
    expect(
      found({ ...withPortCables(c, ['1.0', '1.1'], { kind: 'copper' }), order }),
    ).toBeUndefined();
  });

  it('take the cable of a device as it fits, until somebody chooses one', () => {
    const c = design('copper', [{ count: 16, speed: '10G', name: 'ether' }]);
    Object.assign(c.backup, { solution: 'pbs', pbsPlacement: 'dedicated', dualUplink: false, uplink: 'a' }); // prettier-ignore
    c.order = { cables: { peer: { kind: 'copper' } } };
    const pbs = (x: ProjectConfig) => face(x).ports.find((p) => p.cable?.key === 'pbs/1')!;
    // StrataProx only assumes a DAC: that is no reason for an error.
    expect([pbs(c).misfit, pbs(c).cable!.order?.kind]).toEqual([null, 'copper']);
    expect(found(c)).toBeUndefined();
    const dacs = (x: ProjectConfig) => billOfMaterials(x, planNetwork(x), 'en').filter((l) => /DAC/.test(l.item)); // prettier-ignore
    expect(dacs(c)).toEqual([]);
    const said = { ...c, order: { cables: { ...c.order.cables, pbs: { kind: 'dac' as const } } } };
    // Then StrataProx puts it into no port rather than into a wrong one, and says so.
    expect(pbs(said)).toBeUndefined();
    expect(face(said).homeless.map((x) => x.key)).toEqual(['pbs/1']);
    expect(evaluate(said).findings.some((f) => f.ruleId === 'network.switch-ports')).toBe(true);
    expect(dacs(said)).toHaveLength(1);
  });

  it('are filled where the plug fits first', () => {
    const c = design('copper', [
      { count: 8, speed: '1G', name: '' },
      { count: 4, speed: '10G', name: 'sfp' },
      { count: 4, speed: '10G', name: 'ether' },
    ]);
    const fast = face(c).ports.filter((p) => p.cable?.speed === '10G' && p.cable.of === 'server');
    expect(fast.map((p) => p.label)).toEqual(['ether1', 'ether2', 'ether3']);
    // The DACs between the switches went into the slots.
    expect(face(c).ports.filter((p) => p.cable?.of === 'peer').map((p) => p.label)).toEqual(['sfp3', 'sfp4']); // prettier-ignore
  });

  it('keep their connectors with other ports before them, and on a copy', () => {
    const c = design('dac', USUAL);
    const all = withPortPlug(c.switchFaces, face(c), face(c).ports.slice(8, 10), 'rj45');
    const one = { ...c, switchFaces: all };
    expect(portKinds(face(one))).toEqual([
      { speed: '1G', plug: 'rj45', count: 8 },
      { speed: '10G', plug: 'rj45', count: 2 },
      { speed: '10G', plug: 'sfp', count: 6 },
    ]);
    const more = { ...one, switchFaces: withGroups(all, face(one), [{ ...USUAL[0]!, count: 12 }, USUAL[1]!]) }; // prettier-ignore
    expect(face(more).ports.filter((p) => p.speed === '10G' && p.plug === 'rj45').map((p) => p.number)).toEqual([13, 14]); // prettier-ignore
    const copied = { ...one, switchFaces: withPortsLike(all, face(one, '1'), face(one)) };
    expect(portKinds(face(copied, '1'))).toEqual(portKinds(face(one)));
    expect(switchSvg(face(one))).toContain('6 × 10 GbE SFP+');
  });
});

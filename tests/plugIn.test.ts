// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { plugChoices, withDeviceAt, withLinkAt, withMovedHere } from '../src/engine/plugIn.ts';
import { cableName, switchFaces, withDrawn, withoutFace, withoutItems } from '../src/engine/switchFaces.ts'; // prettier-ignore
import { ownAlone, simulateSwitchFailure } from '../src/engine/switchFailure.ts';
import { itemsAlone } from '../src/engine/switchItems.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig, type ProjectData } from '../src/model/schema.ts';
import { withoutSwitch } from '../src/model/switchEdit.ts';

/** Everything that stands there can be plugged into a switch, also another switch (2026-12-29). */

const design = (edit: (c: ProjectConfig) => void = () => undefined): ProjectConfig => {
  const c = createDefaultProject().config;
  c.network.switch.redundantSwitches = true;
  c.network.switch.lacp8023ad = false;
  c.network.nicGroups = [{ count: 2, speed: '1G' }];
  c.network.oob.placement = 'none';
  c.network.naming.devices = { 'switch-0': 'core', 'switch-1': 'desk' };
  Object.assign(c.backup, { solution: 'pbs', pbsPlacement: 'dedicated', dualUplink: false, uplink: 'b' }); // prettier-ignore
  c.switchFaces = {
    faces: {
      '0': { groups: [{ count: 16, speed: '10G', name: '' }] },
      '1': { groups: [{ count: 7, speed: '2.5G', name: '' }, { count: 1, speed: '10G', name: '' }] }, // prettier-ignore
    },
  };
  edit(c);
  return c;
};
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const face = (c: ProjectConfig, id: string) => facesOf(c).find((f) => f.id === id)!;
const choices = (c: ProjectConfig, id = '0', noted: string[] = []) =>
  plugChoices(c, planNetwork(c), facesOf(c), face(c, id), 'en', noted);
const linked = (c: ProjectConfig): ProjectConfig => {
  const [a, b] = [face(c, '0'), face(c, '1')];
  return { ...c, switchFaces: withLinkAt(withDrawn(c.switchFaces, a), a, a.ports[15]!, b) };
};
const cables = (c: ProjectConfig, item: RegExp) =>
  billOfMaterials(c, planNetwork(c), 'en').filter((l) => l.group === 'cables' && item.test(l.reason)); // prettier-ignore

describe('what can go into a port', () => {
  it('is every switch and every device that stands there', () => {
    const c = design((x) => {
      x.racks = {
        use: 'existing',
        own: [
          { id: 'rack.1', name: 'Panel', room: 'a', units: 1, feeds: 0 },
          { id: 'rack.2', name: 'Others', room: 'a', units: 1, feeds: 0, placeholder: true },
        ],
      };
      x.power.ups = 'one';
    });
    const list = choices(c, '0', ['Camera', 'Panel']);
    expect(list.switches).toEqual([{ key: 'switch-1', name: 'desk (Switch B)' }]);
    const names = list.devices.map((d) => d.name);
    expect(names).toEqual(expect.arrayContaining(['pve1', 'pve2', 'pve3', 'Panel', 'UPS']));
    expect(names).not.toContain('Others');
    expect(list.devices.some((d) => d.key.startsWith('switch'))).toBe(false);
    // Noted by hand, and not known under that name already.
    expect(list.names).toEqual(['Camera']);
  });

  it('is no backup server that is virtual, or somewhere else', () => {
    const has = (pbsPlacement: 'dedicated' | 'vm' | 'remote') => {
      const list = choices(design((x) => void (x.backup.pbsPlacement = pbsPlacement)));
      return [...list.devices.map((d) => d.key), ...list.here.map((h) => h.key), ...list.elsewhere.map((e) => e.cable.key)].some((k) => k.startsWith('pbs')); // prettier-ignore
    };
    expect([has('dedicated'), has('vm'), has('remote')]).toEqual([true, false, false]);
  });
});

describe('a cable to another switch', () => {
  it('has both ends, in ports as fast as each other', () => {
    const c = linked(design());
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    const [a, b] = [face(c, '0').ports[15]!, face(c, '1').ports[7]!];
    expect(cableName(a.cable!)).toBe('desk Port 8');
    expect(cableName(b.cable!)).toBe('core Port 16');
    expect([a.cable!.of, b.cable!.of]).toEqual(['peer', 'peer']);
  });

  it('is one cable on the order list and in what changed', () => {
    const before = design();
    const c = linked(before);
    expect(cables(before, /between two switches/)).toEqual([]);
    expect(cables(c, /between two switches/)).toHaveLength(1);
    const as = (config: ProjectConfig) => ({ config }) as ProjectData;
    const rows = whatChanged(as(before), as(c), MESSAGES.en).filter((r) => /core|desk/.test(`${r.label} ${r.to}`)); // prettier-ignore
    expect(rows).toHaveLength(1);
  });

  it('goes with either end, and with the switch', () => {
    const c = linked(design());
    const ids = c.switchFaces!.own!.map((o) => o.id);
    for (const id of ids) expect(withoutItems(c.switchFaces!, [id]).own).toBeUndefined();
    expect(withoutFace(c.switchFaces!, '1')?.own).toBeUndefined();
    expect(withoutSwitch(c, 1).switchFaces?.own).toBeUndefined();
    // Another one goes: this cable stays, under the new letters.
    const three = linked(design((x) => void (x.network.switch.third = true)));
    const left = withoutSwitch(three, 2);
    expect(left.switchFaces?.own?.map((o) => o.device)).toEqual(['switch-1', 'switch-0']);
  });

  it('is nothing that fails by itself', () => {
    const c = linked(design());
    expect(itemsAlone(c)).toEqual([]);
    const said = simulateSwitchFailure(c, planNetwork(c), 1)
      .effects.map((e) => e.text)
      .join(' ');
    expect(said).not.toMatch(/undefined|Other device/);
  });
});

describe('a device of the project', () => {
  it('keeps the name it has there, and is told when its switch fails', () => {
    const c = design((x) => void (x.power.ups = 'one'));
    const a = face(c, '0');
    const key = choices(c).devices.find((d) => /^ups/.test(d.key))!.key;
    c.switchFaces = withDeviceAt(c.switchFaces!, a, 10, { device: key });
    expect(face(c, '0').ports[9]!.cable).toMatchObject({ device: 'UPS', of: 'own' });
    c.network.naming.devices![key] = 'power-1';
    expect(face(c, '0').ports[9]!.cable!.device).toBe('power-1');
    const said = () => simulateSwitchFailure(c, planNetwork(c), 0).effects.map((e) => e.text).join(' '); // prettier-ignore
    expect(said()).toContain('power-1');
    // With a cable to the other switch it goes on.
    c.switchFaces = withDeviceAt(c.switchFaces!, face(c, '1'), 6, { device: key });
    expect(ownAlone(c, c.switchFaces.own![0]!)).toBe(false);
    expect(said()).not.toContain('power-1');
  });

  it('comes over from another switch, with the design', () => {
    const c = design();
    const list = choices(c);
    const pbs = list.elsewhere.find((e) => e.cable.key === 'pbs/1')!;
    expect(pbs.face.id).toBe('1');
    const next = withMovedHere(c, pbs, face(c, '0'), 12);
    expect(face(next, '0').ports[11]!.cable?.key).toBe('pbs/1');
    expect(face(next, '1').cables.some((x) => x.key === 'pbs/1')).toBe(false);
    expect(next.backup).toMatchObject({ dualUplink: false, uplink: 'a' });
    // One with a cable to each switch is on both already.
    expect(choices(design((x) => void (x.backup.dualUplink = true))).elsewhere).toEqual([]);
  });

  it('takes no name of a storage into a shared link', () => {
    const c = design();
    c.switchFaces!.own = [
      { id: 'port.1', on: '0', name: '', note: '', device: 'nas-zebra' },
      { id: 'port.2', on: '0', name: '', note: '', device: 'server-1' },
    ];
    expect(configWithoutNames(c).switchFaces!.own!.map((o) => o.device)).toEqual([undefined, 'server-1']); // prettier-ignore
  });
});

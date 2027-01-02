// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { sectionInfos } from '../src/components/wizard/sectionInfos.ts';
import { oobCollision } from '../src/engine/networks.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { sameOnOthers, staysHere, withCablesOn, withSameOnOthers } from '../src/engine/plugIn.ts';
import {
  planVlans,
  onlyVlans,
  portVlans,
  VLAN_COLOR,
  vlanColorOf,
  vlanMarks,
  vlanPicture,
} from '../src/engine/portVlans.ts';
import { switchFaces, switchSvg, withDrawn, withItem } from '../src/engine/switchFaces.ts';
import { switchCabling } from '../src/engine/switchFailure.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { addOwnDevice } from '../src/model/ownDevices.ts';
import { ProjectConfigSchema, type ProjectConfig, type SwitchId } from '../src/model/schema.ts';
import { withColorKept, withVlanColor } from '../src/model/vlanColors.ts';

/** Cables from one switch to another, and the VLANs on each port (2026-12-29). */

const design = (edit: (c: ProjectConfig) => void = () => undefined): ProjectConfig => {
  const c = createDefaultProject().config;
  c.network.switch.redundantSwitches = true;
  c.network.nicGroups = [{ count: 2, speed: '1G' }, { count: 2, speed: '10G' }]; // prettier-ignore
  Object.assign(c.backup, { solution: 'pbs', pbsPlacement: 'dedicated', dualUplink: false, uplink: 'a' }); // prettier-ignore
  edit(c);
  return c;
};
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const face = (c: ProjectConfig, id: SwitchId) => facesOf(c).find((f) => f.id === id)!;
const keysOn = (c: ProjectConfig, id: SwitchId) => face(c, id).cables.map((x) => x.key);
const portOf = (c: ProjectConfig, id: SwitchId, key: string) =>
  face(c, id).ports.find((p) => p.cable?.key === key)?.number;
const send = (c: ProjectConfig, key: string, from: SwitchId, to: SwitchId, port?: number) =>
  withCablesOn(c, { from, keys: [key], to, ...(port !== undefined && { port }) });

describe('a cable that goes to another switch', () => {
  it('goes alone, into the port it was dropped on; the others can follow', () => {
    const c = design();
    const same = (id: SwitchId, x: ProjectConfig) =>
      keysOn(x, id).filter((k) => k.endsWith('/0.0'));
    const [from, to] = same('0', c).length > 0 ? (['0', '1'] as const) : (['1', '0'] as const);
    const key = 'server-1/0.0';
    const cable = face(c, from).cables.find((x) => x.key === key)!;
    expect(sameOnOthers(face(c, from), cable)).toHaveLength(2);
    const next = send(c, key, from, to, 12);
    expect(same(from, next)).toEqual(['server-2/0.0', 'server-3/0.0']);
    expect([same(to, next), portOf(next, to, key)]).toEqual([[key], 12]);
    expect(next.network.nodeSwitches).toEqual({ '1': { '0.0': to } });
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);

    const all = withSameOnOthers(next, { from, key, to });
    expect([same(from, all), same(to, all).length, portOf(all, to, key)]).toEqual([[], 3, 12]);
    // It is the rule then, and no server is an exception.
    expect(all.network.nodeSwitches).toBeUndefined();
    expect(facesOf(all).flatMap((f) => f.homeless)).toEqual([]);
  });

  it('changes nothing else: not the ports of a switch, and not where the others are', () => {
    // Nobody has said yet which ports the switches have.
    const c = design();
    const others = (x: ProjectConfig, id: SwitchId) => face(x, id).ports.flatMap((p) => (p.cable && !p.cable.key.endsWith('/0.0') ? [`${p.number} ${p.cable.key}`] : [])); // prettier-ignore
    const [from, to] = keysOn(c, '0').includes('server-1/0.0') ? (['0', '1'] as const) : (['1', '0'] as const); // prettier-ignore
    const next = send(c, 'server-1/0.0', from, to, 14);
    for (const id of [from, to]) {
      expect(face(next, id).ports.map((p) => p.speed)).toEqual(face(c, id).ports.map((p) => p.speed)); // prettier-ignore
      expect(others(next, id)).toEqual(others(c, id));
    }
  });

  it('of a bond leaves the other ports of the bond where they are', () => {
    const c = design();
    const plan = planNetwork(c);
    const bond = plan.links.find((l) => l.kind === 'bond')!;
    expect(switchCabling(c, plan)[bond.name]).toEqual([0, 1]);
    const next = send(c, `server-1/${bond.members[1]!.ref}`, '1', '0');
    expect(switchCabling(next, planNetwork(next), 1)[bond.name]).toEqual([0, 0]);
    // On the others nothing changes.
    expect(switchCabling(next, planNetwork(next), 2)[bond.name]).toEqual([0, 1]);
    expect(switchCabling(next, planNetwork(next))[bond.name]).toEqual([0, 1]);
  });

  it('of the backup server, and of a device of one’s own', () => {
    const c = design();
    expect(keysOn(c, '0')).toContain('pbs/1');
    const taken = face(c, '1').ports.find((p) => p.cable)!;
    const next = send(c, 'pbs/1', '0', '1', taken.number);
    expect([keysOn(next, '0').includes('pbs/1'), portOf(next, '1', 'pbs/1')]).toEqual([false, taken.number]); // prettier-ignore
    // What was there has another port now.
    expect(portOf(next, '1', taken.cable!.key)).not.toBe(taken.number);
    expect(face(next, '1').homeless).toEqual([]);

    const f = face(c, '0');
    const own = {
      ...c,
      switchFaces: withItem(withDrawn(c.switchFaces, f), f, f.ports.length).next,
    };
    const moved = send(own, 'port.1', '0', '1', 3);
    expect(moved.switchFaces!.own![0]!.on).toBe('1');
    expect(portOf(moved, '1', 'port.1')).toBe(3);
  });

  it('several at once stay beside each other', () => {
    const c = design();
    const f = face(c, '0');
    let own = { ...c, switchFaces: withItem(withDrawn(c.switchFaces, f), f, 13).next };
    own = { ...own, switchFaces: withItem(own.switchFaces, face(own, '0'), 14).next };
    const next = withCablesOn(own, { from: '0', keys: ['port.1', 'port.2'], to: '1', port: 9 });
    expect([portOf(next, '1', 'port.1'), portOf(next, '1', 'port.2')]).toEqual([9, 10]);
  });

  it('says why another one stays', () => {
    const why = (c: ProjectConfig, from: SwitchId, test: (key: string) => boolean, to: SwitchId) =>
      staysHere(
        c,
        planNetwork(c),
        face(c, from).cables.find((x) => test(x.key))!,
        to,
      );
    const c = design((x) => void (x.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [] })); // prettier-ignore
    expect(why(c, 'oob', (k) => k.startsWith('oob/'), '0')).toBe('maintenance');
    expect(why(c, '0', (k) => k === 'router', '1')).toBeNull();
    expect(why(c, '0', (k) => k === 'router', 'oob')).toBe('only');
    expect(why(c, '0', (k) => k === 'pbs/1', 'oob')).toBe('only');
    const two = design((x) => void (x.backup.dualUplink = true));
    expect(why(two, '0', (k) => k.startsWith('pbs/'), '1')).toBe('both');
    // Nothing happens then, wherever it was dropped.
    expect(send(two, 'pbs/1', '0', '1', 3)).toEqual(two);
  });
});

describe('the VLANs of a port', () => {
  const at = (c: ProjectConfig) => portVlans(c, planNetwork(c), facesOf(c));

  it('are those of its networks: untagged, and tagged', () => {
    const c = design();
    for (const f of facesOf(c))
      for (const x of f.cables)
        if (x.row) expect(at(c).get(f.id)!.get(x.key)).toEqual({ untagged: x.row.untagged, tagged: x.row.tagged }); // prettier-ignore
    // Remote maintenance on a switch of its own needs no number.
    const [mgmt] = face(c, 'oob').cables;
    expect(at(c).get('oob')!.get(mgmt!.key)).toEqual({ untagged: 'native', tagged: [] });
  });

  it('of a device of one’s own are the network of its address', () => {
    let c = design((x) => void (x.network.addressing.vlans.management.id = 10));
    c = addOwnDevice(c, { name: 'Printer', address: '10.10.10.60' });
    const f = face(c, '0');
    const { next } = withItem(withDrawn(c.switchFaces, f), f, 20);
    c = { ...c, switchFaces: { ...next, own: [{ ...next.own![0]!, device: 'device.1' }] } };
    expect(at(c).get('0')!.get('port.1')).toEqual({ untagged: 10, tagged: [] });
    // Nobody knows what an own thing without an address is in.
    const bare = { ...c, switchFaces: next };
    expect(at(bare).get('0')!.has('port.1')).toBe(false);
  });

  it('between two switches are those that are on both', () => {
    const c = design();
    const peer = face(c, '0').cables.find((x) => x.of === 'peer')!;
    const v = at(c).get('0')!.get(peer.key)!;
    const others = [...at(c).get('1')!].filter(([k]) => !k.startsWith('peer')).flatMap(([, x]) => x.tagged); // prettier-ignore
    expect(v.tagged.length).toBeGreaterThan(0);
    for (const x of v.tagged) expect(others).toContain(x);
  });

  it('are drawn as a line and squares, and many of them end in a sign', () => {
    const color = (key: string) => `#${key.padStart(6, '0')}`;
    expect(vlanMarks({ untagged: 10, tagged: [20, 30] }, color)).toEqual({ line: '#000010', squares: ['#000020', '#000030'], more: false }); // prettier-ignore
    const many = vlanMarks({ untagged: null, tagged: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, color);
    expect([many.line, many.squares.length, many.more]).toEqual([null, 6, true]);
  });

  it('can be shown alone: a port has only the chosen ones, or none', () => {
    const v = { untagged: 10, tagged: [20, 30] };
    expect(onlyVlans(v, new Set(['30', '99']))).toEqual({ untagged: null, tagged: [30] });
    expect(onlyVlans(v, new Set(['10']))).toEqual({ untagged: 10, tagged: [] });
    expect(onlyVlans({ untagged: 'native', tagged: [] }, new Set(['native']))).toEqual({ untagged: 'native', tagged: [] }); // prettier-ignore
    expect([onlyVlans(v, new Set(['99'])), onlyVlans(undefined, new Set(['10']))]).toEqual([undefined, undefined]); // prettier-ignore
  });

  it('are in the pictures of the documents, with a list of those on the switch', () => {
    const c = design();
    const plan = planNetwork(c);
    const f = face(c, '0');
    const svg = switchSvg(f, 'en', vlanPicture(c, plan, at(c), f, 'en'));
    expect(svg).toContain('VLAN 30: Ceph public');
    expect(svg).toContain(`fill="${VLAN_COLOR.cephPublic}"`);
  });
});

describe('the colour of a VLAN', () => {
  it('is another one for each, until somebody chooses', () => {
    const c = design();
    const list = planVlans(c, planNetwork(c));
    expect(new Set(list.map((v) => v.key)).size).toBe(list.length);
    expect(new Set(list.map((v) => v.color)).size).toBe(list.length);
    const own = withVlanColor(c, '30', '#ABCDEF');
    expect(ProjectConfigSchema.parse(own).network.vlanColors).toEqual({ '30': '#abcdef' });
    expect(vlanColorOf(own, planNetwork(own))('30')).toBe('#abcdef');
    expect(withVlanColor(own, '30', null)).toEqual(c);
  });

  it('stays with the network when its number changes', () => {
    const own = withVlanColor(design(), '30', '#abcdef');
    expect(withColorKept(own, 30, 35).network.vlanColors).toEqual({ '35': '#abcdef' });
    const both = withVlanColor(own, '35', '#111111');
    expect(withColorKept(both, 30, 35)).toEqual(both);
    expect(withColorKept(own, 30, undefined)).toEqual(own);
  });
});

describe('remote maintenance in the VLAN of another network', () => {
  const shared = (vlan: number | null, subnet = '10.10.99.0/24') =>
    design((c) => void Object.assign(c.network.oob, { placement: 'shared', vlan, subnet }));
  const said = (c: ProjectConfig) => oobCollision(c, planNetwork(c));

  it('is told with a number that is free', () => {
    const c = shared(99);
    expect(said(c)).toBeNull();
    c.network.addressing.vlans.migration.id = 99;
    expect(said(c)).toEqual({ name: 'Migration', vlan: 99, free: 100 === c.network.addressing.vlans.vm.id ? 101 : 100 }); // prettier-ignore
  });

  it('is none with the same addresses, without a number, or on a switch of its own', () => {
    const { id, subnet } = design().network.addressing.vlans.migration;
    expect(said(shared(id))?.name).toBe('Migration');
    expect(said(shared(id, subnet))).toBeNull();
    expect(said(shared(null))).toBeNull();
    const own = design();
    own.network.oob.vlan = id;
    expect(said(own)).toBeNull();
  });
});

describe('the folded line of the switches', () => {
  it('says what is only assumed', () => {
    const c = design();
    const line = () => sectionInfos(c, planNetwork(c), MESSAGES.en)['switch-ports']!.text;
    expect(line()).not.toContain('assumed');
    c.meta.running = true;
    c.meta.unread = ['network.oob-none'];
    c.network.oob.placement = 'none';
    expect(line()).toContain('Remote maintenance: Not planned (assumed)');
  });
});

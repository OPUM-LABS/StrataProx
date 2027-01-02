// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { addressesSaid, asOneAnswer, asOneOpen, laterId, withAddressesOpen, withAsOne, withOwnNetworkAt } from '../src/engine/haveAnswers.ts'; // prettier-ignore
import { portInWords } from '../src/engine/installSheet.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { networkWays, withNetworkWay } from '../src/engine/networkWays.ts';
import { openItems } from '../src/engine/openItems.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces, withCableAt, withDrawn, withPortKinds } from '../src/engine/switchFaces.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { jackOpen, plannedSwitchJack, serversJack, withServersJack, withSwitchJack } from '../src/model/jacks.ts'; // prettier-ignore
import { ProjectConfigSchema, type NicSpeed, type ProjectConfig } from '../src/model/schema.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { networkSwitches, switchId } from '../src/model/switches.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** What two people without any idea of networks met on the Networking page (round 18). */

const group = (count: number, speed: NicSpeed) => ({ count, speed, name: '' });
function plan(servers: number, switches: number, tenG: number, at?: [slow: number, fast: number]) {
  const c = withSwitchCount(createDefaultConfig(new Date(0)), switches);
  c.cluster.nodeCount = servers;
  c.network.nicGroups = [
    { count: 4, speed: '1G' },
    { count: tenG, speed: '10G' },
  ];
  if (at) {
    const groups = [group(at[0], '1G'), group(at[1], '10G')];
    c.switchFaces = { faces: Object.fromEntries(networkSwitches(c).map((i) => [switchId(i), { groups }])) }; // prettier-ignore
  }
  return c;
}
const faces = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const way = (c: ProjectConfig, id: string) => networkWays(c).find((w) => w.id === id)!;
const lines = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c), 'en');
const asked = (c: ProjectConfig) =>
  openItems(c, [], 0).flatMap((i) => (i.kind === 'confirm' && !i.later ? [i.id] : []));

describe('RJ45 or SFP+', () => {
  it('is asked, and the order list says so as long as nobody has', () => {
    const c = plan(2, 1, 2, [16, 2]);
    expect(jackOpen(c)).toBe(true);
    expect(asked(c)).toContain('jacks');
    const open = lines(c).filter((l) => /RJ45 or SFP\+: nobody has said/.test(l.reason));
    expect(open.map((l) => l.group)).toEqual(expect.arrayContaining(['servers', 'cables']));
    expect(open.every((l) => typeof l.open === 'object' && l.open.field === 'network.have')).toBe(true); // prettier-ignore
  });

  it('is told once: servers, switch, cables and the order list follow', () => {
    const c = withServersJack(plan(2, 1, 2, [16, 2]), 'rj45');
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(plannedSwitchJack(c, '0')).toBe('rj45');
    for (const id of ['direct', 'switched'] as const) {
      const next = withNetworkWay(c, id)!;
      const text = lines(next).map((l) => `${l.item} ${l.reason}`).join('\n'); // prettier-ignore
      expect(text).not.toMatch(/SFP|DAC|nobody has said/);
      expect(text).toContain('Patch cable RJ45 Cat 6A');
      expect(
        faces(next)
          .flatMap((f) => f.ports)
          .some((p) => p.misfit),
      ).toBe(false);
    }
    expect(asked(c)).not.toContain('jacks');
  });

  it('can differ, and then the card says that no cable fits both', () => {
    let c = withServersJack(plan(2, 1, 2, [16, 4]), 'sfp');
    c = withSwitchJack(c, ['0'], 'rj45');
    expect(way(c, 'switched')).toMatchObject({ mixed: ['Switch'], tone: 'no' });
    // RJ45 at the servers goes into slots, with a module.
    c = withSwitchJack(withServersJack(c, 'rj45'), ['0'], 'sfp');
    expect(way(c, 'switched').mixed).toEqual([]);
    expect(way(c, 'switched').modules).toBeGreaterThan(0);
  });

  it('takes the answer back, and what was chosen at single ports against it', () => {
    const c = plan(2, 1, 2);
    c.network.cables = { '1.0': { kind: 'dac', lengthM: 5 }, '1.1': { kind: 'dac' } };
    expect(serversJack(c)).toBe('sfp');
    const next = withServersJack(c, 'rj45');
    expect(next.network.cables).toEqual({ '1.0': { lengthM: 5 } });
    expect(withServersJack(next, null).network.jacks).toBeUndefined();
    // Of a cluster that runs nothing is guessed from one to the other.
    next.meta.running = true;
    expect(plannedSwitchJack(next, '0')).toBe('sfp');
  });
});

describe('answers that can stay open', () => {
  it('two switches as one: planned so, asked, and “No” goes with any two', () => {
    const c = plan(3, 2, 4, [24, 8]);
    expect([asOneAnswer(c), asOneOpen(c)]).toEqual([null, true]);
    expect(asked(c)).toContain('asOne');
    expect(way(c, 'switched').asOne).toBe(true);
    const yes = withAsOne(c, 'yes');
    expect([asOneAnswer(yes), asOneOpen(yes)]).toEqual(['yes', false]);
    const no = withAsOne(yes, 'no');
    expect([asOneAnswer(no), asOneOpen(no)]).toEqual(['no', false]);
    expect(lines(no).map((l) => l.item).join()).not.toContain('MLAG'); // prettier-ignore
    expect(asOneAnswer(withAsOne(no, null))).toBeNull();
    expect(asOneOpen(plan(3, 1, 4))).toBe(false);
  });

  it('the address of the router is enough for the network of the servers', () => {
    const c = createDefaultConfig(new Date(0));
    expect(addressesSaid(c)).toBe(false);
    const own = withOwnNetworkAt(c, '192.0.2.254');
    const { addressing } = own.network;
    expect(addressing.vlans.management.subnet).toBe('192.0.2.0/24');
    expect([addressing.gateway, addressing.dnsServer]).toEqual(['192.0.2.254', '192.0.2.254']);
    expect(asked(own)).not.toEqual(expect.arrayContaining(['addresses']));
    expect(asked(own)).not.toEqual(expect.arrayContaining(['dns']));
    const back = withAddressesOpen(own);
    expect(back.network.addressing).toEqual(c.network.addressing);
  });

  it('“I do not know yet” leaves the step in peace, and is asked before the setup', () => {
    const c = createDefaultConfig(new Date(0));
    c.meta.confirmed = [laterId('addresses')];
    expect(asked(c)).not.toContain('addresses');
    expect(openItems(c, [], 0).some((i) => i.kind === 'confirm' && i.id === 'addresses')).toBe(true); // prettier-ignore
  });
});

describe('the cards', () => {
  it('name the ports that are enough, and for whom one more would be good', () => {
    const c = withNetworkWay(plan(2, 1, 2), 'direct')!;
    const card = way(c, 'direct');
    // One for each server; the backup server does with a slower one.
    expect(card.needs.find((n) => n.speed === '10G')?.count).toBe(2);
    expect(card.needs.find((n) => n.speed === '1G')!.count).toBeGreaterThan(2);
    expect(card.better).toMatchObject({ speed: '10G', names: ['Proxmox Backup Server'] });
    const known = way(plan(3, 2, 4, [24, 8]), 'direct');
    expect(known.others.map((o) => o.name)).toContain('Proxmox Backup Server');
  });

  it('say when a switch is full, and what the VMs get', () => {
    const c = plan(3, 1, 2, [14, 2]);
    const cards = networkWays(c);
    expect(cards.every((w) => w.vms !== null)).toBe(true);
    const full = cards.filter((w) => faces(w.config).some((f) => f.ports.every((p) => p.cable)));
    for (const w of full) {
      expect(w.full).toHaveLength(1);
      expect(w.tone).not.toBe('yes');
    }
  });

  it('give each server one cable before any gets its second', () => {
    const c = withNetworkWay(plan(2, 1, 2, [16, 2]), 'switched')!;
    const [face] = faces(c);
    const fast = face!.ports.filter((p) => p.speed === '10G').map((p) => p.cable?.row?.node);
    expect(fast.toSorted()).toEqual([1, 2]);
    expect(face!.homeless.length).toBeGreaterThan(0);
    // And leaving out the second ones is a solution.
    const finding = evaluate(c).findings.find((f) => f.ruleId === 'network.switch-ports')!;
    const fix = fixesFor({ config: c, riskAcceptances: {}, servers: {}, guests: [] } as never, finding, 'en').find((f) => f.id === 'oneCable'); // prettier-ignore
    expect(fix).toBeDefined();
  });

  it('do not change because somebody put one cable elsewhere', () => {
    const start = withNetworkWay(plan(3, 2, 4, [24, 8]), 'direct')!;
    const before = way(start, 'switched');
    expect(before.missing).toEqual([]);
    const [a] = faces(start);
    const slow = a!.ports.find((p) => p.cable && p.speed === '1G')!;
    const moved = {
      ...start,
      switchFaces: withCableAt(withDrawn(start.switchFaces, a!), a!, slow.cable!.key, 12),
    };
    const after = way(moved, 'switched');
    expect(after.missing).toEqual([]);
    expect(after.against).toEqual(before.against);
    // What was put there stays there.
    const at = faces(after.config)[0]!.ports[11]!;
    expect(at.cable?.key).toBe(slow.cable!.key);
  });

  it('work after the ports are entered anew, too', () => {
    const c = plan(2, 2, 2, [24, 8]);
    const [a] = faces(c);
    const next = withPortKinds(c.switchFaces, a!, [{ speed: '1G', count: 8 }, { speed: '10G', count: 4 }]); // prettier-ignore
    expect(next.faces['0']!.groups.map((g) => g.count)).toEqual([8, 4]);
  });
});

describe('words for people', () => {
  it('name each port at the back, also those between the servers', () => {
    const c = withNetworkWay(plan(3, 2, 4, [24, 8]), 'direct')!;
    const p = planNetwork(c);
    const fast = p.nics.filter((n) => n.speed === '10G').map((n) => portInWords(c, p, 1, n.slot, 'en')); // prettier-ignore
    expect(fast).toHaveLength(4);
    expect(fast.every((x) => x.endsWith('(of 4)'))).toBe(true);
  });

  it('give a further network for VMs addresses like those of the first', () => {
    const store = createProjectStore();
    const { vnets } = store.getState().config.network.sdn;
    if (vnets.length === 0) return;
    store.getState().addVnet();
    const last = store.getState().config.network.sdn.vnets.at(-1)!;
    expect(last.subnet).toBe(`10.10.${last.tag}.0/24`);
  });
});

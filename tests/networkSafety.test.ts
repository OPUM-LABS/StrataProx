// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { networkMoves } from '../src/engine/changedDevices.ts';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { guestsSwitched, movedGuests } from '../src/engine/guestReach.ts';
import { addBridge, bridgeNameTaken, changeBridge } from '../src/engine/moreBridges.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { besideStorage, jumboBlocked, usesOf, vlanUsed } from '../src/engine/networkUse.ts';
import { withoutNetwork } from '../src/engine/networks.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import { mtuDiffers } from '../src/engine/perServer.ts';
import { portLayoutProblems } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  addServerNet,
  asVlan,
  seatName,
  seatNow,
  seats,
  seatsNow,
  vlanInstead,
  withSeat,
} from '../src/engine/serverNets.ts';
import {
  portSets,
  setServerVlan,
  splitBond,
  withLinks,
  withoutDefaultVlan,
  withServerPortCount,
} from '../src/engine/serverPorts.ts';
import { serverInterfaces } from '../src/engine/serverInterfaces.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { switchCabling } from '../src/engine/switchFailure.ts';
import { linkVlans } from '../src/engine/switchPortPlan.ts';
import { guestVlanId } from '../src/engine/guestVlans.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { GuestSchema } from '../src/model/guests.ts';
import { configForNode } from '../src/model/nicNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, pveAlias, VnetSchema, type ProjectConfig } from '../src/model/schema.ts'; // prettier-ignore
import { createProjectStore } from '../src/store/projectStore.ts';
import { cleanConfig } from './helpers.ts';

/**
 * What four testers found on the page of the networks (2026-12-30): VMs that lose their network
 * without a word, and moves that change more than was asked.
 */

const NOW = new Date('2026-12-30T10:00:00Z');
const vm = (id: number, network: string) =>
  GuestSchema.parse({
    ...{ id, name: `vm${id}`, storage: '', kind: 'cloud', cores: 2, memoryGb: 4, diskGb: 20 },
    ...{ network, address: '', gateway: '', onboot: true, ha: false, device: 'none' },
    ...{ folders: [], seen: true },
  });

/** Bridges, with a DMZ on a port of its own, and VMs on both. */
const design = (): ProjectConfig => {
  const c = withStack(cleanConfig({}), 'linux');
  c.backup.features.vlanAwareBridges = true;
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'DMZ' });
  return withBridgeOn(on, portSets(on)[0]!, 'vmbr1', `${c.network.nicGroups.length - 1}.0`);
};
const VMS = [vm(100, 'vmbr0'), vm(101, 'vmbr1')];
const ref = (c: ProjectConfig, name: string) =>
  planNetwork(c).nics.find((n) => n.name === name)!.ref;
const linkOf = (c: ProjectConfig, role: string) =>
  planNetwork(c).assignments.find((a) => a.role === role)!.link;
const found = (before: ProjectConfig, c: ProjectConfig, id: string, guests = VMS) =>
  evaluate(c, {}, undefined, 'en', {}, guests, [], before).findings.find((f) => f.ruleId === id);

describe('VMs nobody touched', () => {
  it('are named when their bridge gets the port of another network', () => {
    const c = design();
    const port = ref(c, linkOf(c, 'management'));
    const next = withBridgeOn(c, portSets(c)[0]!, 'vmbr1', port);
    expect(movedGuests(c, next, VMS)).toMatchObject([{ id: 'vmbr1', into: 'management' }]);
    expect(found(c, next, 'network.vms-moved')).toMatchObject({ severity: 'warning' });
    expect(found(c, next, 'network.vms-moved')!.items.map((i) => i.guest)).toEqual([101]);
  });

  it('are named when their bridge loses its port', () => {
    const c = design();
    const next = withBridgeOn(c, portSets(c)[0]!, 'vmbr1', null);
    expect(movedGuests(c, next, VMS)).toMatchObject([{ id: 'vmbr1', into: null }]);
    expect(found(c, next, 'network.vms-moved')!.severity).toBe('critical');
    const plan = buildChangePlan(next, { name: 'x', startedAt: NOW.toISOString(), before: c, guests: VMS }, 'en', {}, undefined, VMS); // prettier-ignore
    expect(plan.change.find((s) => s.id === 'change.vlans.taken')!.commands).toContain('vm101 (101)'); // prettier-ignore
  });

  it('are named when the network of the VMs goes into that of the servers', () => {
    const c = design();
    const next = withoutNetwork(c, 'vm', 'management');
    expect(movedGuests(c, next, VMS)).toMatchObject([{ id: 'vmbr0', into: 'management' }]);
  });

  it('are left alone by an edit that is not about them', () => {
    const c = design();
    expect(movedGuests(c, c, VMS)).toEqual([]);
    for (const role of ['migration', 'cephPublic', 'corosync1'] as const)
      for (const s of seats(c)) expect(movedGuests(c, withSeat(c, role, s), VMS), `${role} ${seatName(s)}`).toEqual([]); // prettier-ignore
    expect(found(c, c, 'network.vms-moved')).toBeUndefined();
    // Of a cluster nobody changes there is nothing to compare.
    expect(evaluate(c, {}, undefined, 'en', {}, VMS).passed.some((p) => p.id === 'network.vms-moved')).toBe(false); // prettier-ignore
  });

  it('keep their untagged network when a network of the servers comes to the bridge', () => {
    const c = design();
    const a = withSeat(c, 'migration', { bridge: 'vmbr1' });
    const b = withSeat(addServerNet(c), { net: 'net1' }, { bridge: 'vmbr1' });
    for (const x of [a, b]) {
      const plan = planNetwork(x);
      const link = plan.links.find((l) => l.bridge === 'vmbr1')!;
      expect(linkVlans(x, plan, link).untagged).toBe('native');
      expect(ProjectConfigSchema.parse(x)).toEqual(x);
    }
    expect(planNetwork(a).assignments.find((x) => x.role === 'migration')!.iface).toBe('vmbr1.40');
  });

  it('go along when their bridge gets another name, also when the edit waits for an answer', () => {
    const c = design();
    c.meta.running = true;
    for (const answer of ['change', 'runs', 'leave'] as const) {
      const store = createProjectStore(undefined, () => NOW);
      const project = createDefaultProject();
      project.config = ProjectConfigSchema.parse(c);
      project.guests = VMS;
      store.getState().loadProject(project);
      const s = store.getState;
      s().changeBridge('vmbr1', { name: 'vmbr9' });
      expect(s().held).toBeDefined();
      expect(s().guests[1]!.network).toBe('vmbr1');
      s().answerHeld(answer, 'Rename');
      expect(s().guests[1]!.network).toBe(answer === 'leave' ? 'vmbr1' : 'vmbr9');
      if (answer === 'change') expect(s().change!.guests![1]!.network).toBe('vmbr1');
    }
  });

  it('get commands that keep their MAC address when their bridge is called otherwise', () => {
    const c = design();
    const next = changeBridge(c, 'vmbr1', { name: 'vmbr9' });
    const now = [VMS[0]!, { ...VMS[1]!, network: 'vmbr9' }];
    expect(guestsSwitched(VMS, now)).toMatchObject([{ from: 'vmbr1', to: 'vmbr9' }]);
    const plan = buildChangePlan(next, { name: 'x', startedAt: NOW.toISOString(), before: c, guests: VMS }, 'en', {}, undefined, now); // prettier-ignore
    // In the step of each server, as they are without a network from there on.
    const { commands } = plan.change.find((s) => s.id === 'change.net.pve1')!;
    expect(commands).toContain('for id in 101; do');
    expect(commands).toContain('s/bridge=vmbr1(,|$)/bridge=vmbr9\\1/');
    expect(plan.change.some((s) => s.id === 'change.vlans.taken')).toBe(false);
  });
});

describe('one server with other ports', () => {
  it('cannot have smaller packets than the others without a finding', () => {
    const c = withOwnPorts(cleanConfig({ network: { jumboFramesStorage: true } }), 2);
    const at = portSets(c).find((p) => p.own)!;
    const view = configForNode(c, 2);
    const ceph = planNetwork(view).links.find((l) => l.name === linkOf(c, 'cephPublic'))!;
    const r = setServerVlan(view, ceph.members[0]!.ref, 'native', 'untagged');
    if ('no' in r) throw new Error(r.no);
    const next = withLinks(c, at, () => r.layout);
    expect(mtuDiffers(c)).toEqual([]);
    expect(mtuDiffers(next).map((n) => n.role)).toContain('cephPublic');
    expect(found(c, next, 'network.mtu-differs')!.severity).toBe('critical');
    expect(jumboBlocked(next, planNetwork(next))).toMatchObject([{ hosts: ['pve2'] }]);
  });

  it('still lets a network go to a port all of them have', () => {
    const c = cleanConfig({});
    const all = seats(c).map(seatName);
    expect(seats(withOwnPorts(c, 2)).map(seatName)).toEqual(all);
    const moved = withLinks(
      withOwnPorts(c, 2),
      portSets(withOwnPorts(c, 2)).find((p) => p.own)!,
      (v) => {
        // prettier-ignore
        const r = setServerVlan(v, ref(v, 'nic1'), 40, 'tagged');
        return 'no' in r ? v.network.portLayout : r.layout;
      },
    );
    expect(seatNow(moved, 'migration')).toBeNull();
    expect(seatsNow(moved, 'migration')).toMatch(/pve2: nic1/);
  });
});

describe('moving a network', () => {
  const ROLES = ['management', 'corosync0', 'corosync1', 'cephPublic', 'migration', 'storage'] as const; // prettier-ignore
  const facts = (c: ProjectConfig) => {
    const plan = planNetwork(c);
    return new Map(plan.assignments.filter((a) => a.role !== 'vm' && !a.sharesAddressWith).map((a) => [a.role, `${a.link} ${a.vlan}`])); // prettier-ignore
  };

  it('changes no other one, and there and back is as before', () => {
    for (const s of SAMPLES) {
      const { config: c } = s.build(NOW);
      const was = facts(c);
      for (const role of ROLES) {
        const home = was.has(role) ? seatNow(c, role) : null;
        if (!home) continue;
        for (const to of seats(c)) {
          const there = withSeat(c, role, to);
          const what = `${s.id}: ${role} to ${seatName(to)}`;
          for (const [r, text] of facts(there)) {
            // Management has no number, so what was untagged on that port has to get a tag.
            const gives = role === 'management' && /null$/.test(was.get(r) ?? '');
            if (r !== role && was.has(r) && !gives) expect(text, `${what}, ${r}`).toBe(was.get(r));
          }
          // As StrataProx arranges it anyway: nothing says any more that it was otherwise before.
          if (!there.network.portLayout) continue;
          const back = withSeat(there, role, home);
          expect(Object.fromEntries(facts(back)), what).toEqual(Object.fromEntries(was));
        }
      }
    }
  });

  it('leaves a cable on its switch when the other Corosync link comes to it', () => {
    const c = cleanConfig({});
    const [a, b] = [linkOf(c, 'corosync0'), linkOf(c, 'corosync1')];
    const was = switchCabling(c, planNetwork(c));
    for (const [role, to] of [
      ['corosync0', b],
      ['corosync1', a],
    ] as const) {
      // prettier-ignore
      const next = withSeat(c, role, { link: to });
      expect(switchCabling(next, planNetwork(next))[to]).toEqual(was[to]);
    }
  });

  it('is said in the name of the change', () => {
    const c = design();
    const t = MESSAGES.en;
    const next = withSeat(c, 'migration', { bridge: 'vmbr1' });
    // The bridge has to let the tag through now, which is told too.
    expect(networkMoves(c, next, t)[0]).toMatchObject({ label: 'Migration', to: 'vmbr1.40' });
    expect(networkMoves(c, changeBridge(c, 'vmbr1', { name: 'vmbr9' }), t)).toMatchObject([
      { from: 'vmbr1', to: 'vmbr9' },
    ]);
    expect(networkMoves(c, c, t)).toEqual([]);
  });

  it('shows what is planned, not what was read before it', () => {
    const c = design();
    const next = withSeat(c, 'migration', { bridge: 'vmbr1' });
    const text = (x: ProjectConfig) => serverInterfaces(x, planNetwork(x), {}, c).get('migration')!.text; // prettier-ignore
    expect([text(c), text(next)]).toEqual([expect.not.stringContaining('vmbr1'), 'vmbr1.40']);
  });
});

describe('ports that go', () => {
  it('leave the bridge of the VMs where it runs now, and nothing to complain about', () => {
    let c = cleanConfig({});
    const [at] = portSets(c);
    c = withLinks(c, at!, (v) => splitBond(v, ref(v, 'nic2')));
    c = withBridgeOn(c, at!, 'vmbr0', planNetwork(c).nics.at(-1)!.ref);
    c = withServerPortCount(c, at!, planNetwork(c).nics.length - 1);
    expect(portLayoutProblems(c)).toEqual([]);
    expect(planNetwork(c).bridges[0]!.port).not.toBe('');
  });
});

describe('what stands beside a choice', () => {
  it('names who has a VLAN, and one that is free', () => {
    const c = addServerNet(design());
    expect(vlanUsed(c, 60, 'net:0', 'en')).toBeNull();
    expect(vlanUsed(c, 60, 'vlan:0', 'en')).toEqual({ by: 'VLAN 60', free: 61 });
    expect(vlanUsed(c, 40, 'net:0', 'en')).toEqual({ by: 'Migration', free: 41 });
  });

  it('says what runs on a port, and nothing about a free one', () => {
    const c = cleanConfig({});
    c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
    const plan = planNetwork(c);
    const uses = Object.fromEntries(plan.links.map((l) => [l.name, usesOf(c, plan, l, 'en')]));
    expect(uses[linkOf(c, 'management')]).toContain('Management');
    expect(Object.values(uses).some((u) => u.length === 0)).toBe(true);
  });

  it('takes a VLAN typed on a bond to the bridge that has the bond', () => {
    const c = design();
    const bond = planNetwork(c).bridges[0]!.port;
    expect(asVlan(c, `${bond}.70`)).toMatchObject({ on: 'vmbr0', vlan: 70, no: null, under: bond });
    expect(asVlan(c, 'vmbr0.70')).toMatchObject({ on: 'vmbr0', under: null });
  });

  it('keeps what the bridge was for when it becomes a VLAN', () => {
    const c = changeBridge(addBridge(cleanConfig({})), 'vmbr1', { note: 'Backup' });
    const next = vlanInstead(c, 85, { bridge: 'vmbr0' }, 'vmbr1', []);
    expect(next.network.serverNets).toMatchObject([{ name: 'Backup', vlan: 85 }]);
    expect(next.network.bridges).toBeUndefined();
  });

  it('does not take VMBR1 beside vmbr1', () => {
    const c = design();
    expect(bridgeNameTaken(c, 'VMBR1')).toBe(true);
    expect(bridgeNameTaken(c, 'VMBR1', 'vmbr1')).toBe(false);
  });

  it('knows whether the storage is really alone on its ports', () => {
    const c = cleanConfig({});
    expect(besideStorage(c, planNetwork(c), 'en')).toEqual([]);
    const next = withSeat(c, 'cephPublic', { link: linkOf(c, 'management') });
    expect(besideStorage(next, planNetwork(next), 'en')).toContain('Management');
  });
});

describe('names with umlauts', () => {
  it('stay as they are, and Proxmox VE gets them spelled out', () => {
    expect(VnetSchema.shape.alias.safeParse('Gäste Prüfung').success).toBe(true);
    expect(VnetSchema.shape.alias.safeParse('a;b').success).toBe(false);
    expect(pveAlias('Schüler Café Süd')).toBe('Schueler Cafe Sued');
    const c = withStack(cleanConfig({}), 'linux');
    c.network.guestVlans = [{ vlan: 302, name: 'Schüler', subnet: '' }];
    expect(withStack(c, 'sdn').network.sdn.vnets.map((v) => v.alias)).toContain('Schüler');
  });
});

describe('the drawings and documents', () => {
  it('show the VMs of tunnels on the port that carries them', () => {
    const c = cleanConfig({});
    c.network.stack = 'sdn';
    c.network.sdn.zoneType = 'vxlan';
    const on = portStrip(c)[0]!
      .ports.filter((p) => p.traffic.includes('vm'))
      .map((p) => p.link);
    expect([...new Set(on)]).toEqual([linkOf(c, 'management')]);
  });

  it('show a further network of the servers as such, not as management', () => {
    const c = addServerNet(cleanConfig({}));
    const main = planNetwork(c).bridges[0]!.port;
    const port = portStrip(c)[0]!.ports.find((p) => p.link === main)!;
    expect(port.traffic).toContain('server');
    expect(port.traffic).not.toContain('management');
  });

  it('list the bridges, and the untagged network of each port of one', () => {
    const project = { ...createDefaultProject(), config: design(), guests: VMS };
    project.config.network.guestVlans = [{ vlan: 210, name: 'Accounting', subnet: '' }];
    const text = exportMarkdown(project);
    expect(text).toMatch(/\| `vmbr1` \| nic\d \| untagged \| DMZ \|/);
    expect(text).toMatch(/\| Accounting \| .* \| 210 \|/);
    expect(guestVlanId(project.config, 210)).toBe('vmbr0 VLAN 210');
  });

  it('have no VLANs on the ports of switches that know none', () => {
    const c = cleanConfig({});
    c.network.switch.vlan8021q = false;
    const plan = planNetwork(c);
    for (const l of planForNode(c, 1, plan).links) expect(linkVlans(c, plan, l).tagged).toEqual([]);
  });

  it('can say on every port that nothing goes untagged', () => {
    const c = design();
    const port = planNetwork(c).links.find((l) => l.bridge === 'vmbr1')!.members[0]!.ref;
    const r = withoutDefaultVlan(c, port);
    if ('no' in r) throw new Error(r.no);
    const next = withLinks(c, portSets(c)[0]!, () => r.layout);
    expect(movedGuests(c, next, VMS)).toMatchObject([{ id: 'vmbr1', into: null }]);
  });
});

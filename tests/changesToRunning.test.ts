// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan, interruptionOf, quickChanges } from '../src/engine/changePlan.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { logLines } from '../src/engine/changeLog.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import {
  addGuestVlan,
  changeGuestVlan,
  guestVlanId,
  guestVlans,
  removeGuestVlan,
} from '../src/engine/guestVlans.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { Change, ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { newGuest } from '../src/engine/guestList.ts';

const ceph = (): ProjectConfig => {
  const c = structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0)).config);
  c.network.stack = 'linux';
  return c;
};
const change = (before: ProjectConfig, more: Partial<Change> = {}): Change => ({
  ...{ name: 'x', startedAt: '2026-12-24T10:00:00Z', before },
  ...more,
});
const plan = (before: ProjectConfig, target: ProjectConfig) =>
  buildChangePlan(target, change(before), 'en');
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('a further network for VMs, without SDN', () => {
  const before = ceph();
  const added = addGuestVlan(before);
  const { vlan } = guestVlans(added)[0]!;
  const target = changeGuestVlan(added, vlan, { vlan: 230, name: 'Helpdesk', subnet: '192.0.2.0/24' }); // prettier-ignore

  it('takes a VLAN that nothing else has, and never one that is taken', () => {
    expect(vlan).toBeGreaterThanOrEqual(200);
    const two = addGuestVlan(target);
    const [, second] = guestVlans(two);
    expect(changeGuestVlan(two, second!.vlan, { vlan: 230 })).toBe(two);
    const taken = before.network.addressing.vlans.cephPublic.id!;
    expect(changeGuestVlan(target, 230, { vlan: taken })).toBe(target);
  });

  it('is a choice for guests, by the name the servers use', () => {
    const found = guestNetworks(target, planNetwork(target)).find((n) => n.tag === 230);
    expect(found).toMatchObject({ id: guestVlanId(target, 230), label: 'Helpdesk · VLAN 230 · 192.0.2.0/24' }); // prettier-ignore
  });

  it('goes to the switch ports of the guests, and only there', () => {
    const tagged = (c: ProjectConfig) =>
      switchPortPlan(c, planNetwork(c)).switches.flatMap((s) => s.rows.filter((r) => r.tagged.includes(230))); // prettier-ignore
    expect(tagged(before)).toEqual([]);
    expect(tagged(target).length).toBeGreaterThan(0);
    const without = removeGuestVlan(target, 230);
    expect(without.network.guestVlans).toBeUndefined();
    expect(tagged(without)).toEqual([]);
  });

  it('is a small change: the switch ports and the guests, no server and no SDN', () => {
    const p = plan(before, target);
    expect(p.change.map((s) => s.id)).toEqual(['change.vlans.switch-add', 'change.vlans.guest.230']); // prettier-ignore
    expect(p.change[1]!.commands).toContain('tag=230');
    expect(p.change[1]!.detail).toContain('192.0.2.0/24');
    expect(interruptionOf(p)).toBe('none');
    expect(plan(target, before).change.map((s) => s.id)).toContain('change.vlans.guest.230');
  });

  it('keeps the guests in it when its number changes', () => {
    const store = createProjectStore(memory());
    const s = store.getState;
    s().updateNetwork({ stack: 'linux' });
    s().addGuestVlan();
    const { vlan: first } = guestVlans(s().config)[0]!;
    s().saveGuest({ ...newGuest('linux', []), network: guestVlanId(s().config, first) });
    s().changeGuestVlan(first, { vlan: 231 });
    expect(s().guests[0]!.network).toBe(guestVlanId(s().config, 231));
  });

  it('never moves a guest that is on the servers, and never offers a VLAN one is in', () => {
    const store = createProjectStore(memory());
    const s = store.getState;
    s().updateNetwork({ stack: 'linux' });
    const dns = { ...newGuest('container', []), name: 'dns', seen: true };
    s().saveGuest({ ...dns, network: guestVlanId(s().config, 200) });
    s().addGuestVlan();
    const { vlan } = guestVlans(s().config)[0]!;
    expect(vlan).toBe(201);
    s().changeGuestVlan(vlan, { vlan: 230 });
    expect(s().guests[0]!.network).toBe(guestVlanId(s().config, 200));
    // Not even when it is in the network whose number somebody changes.
    s().addGuestVlan();
    const next = guestVlans(s().config)[1]!.vlan;
    s().saveGuest({ ...dns, network: guestVlanId(s().config, next) });
    s().changeGuestVlan(next, { vlan: 240 });
    expect(s().guests.at(-1)!.network).toBe(guestVlanId(s().config, next));
  });
});

describe('a change plan', () => {
  it('has the setup script of the new server, and of no other', () => {
    const before = ceph();
    const target = structuredClone(before);
    target.cluster.nodeCount += 1;
    const step = plan(before, target).change.find((s) => s.id.endsWith('.prepare'))!;
    expect(step.files.map((f) => f.name)[0]).toBe('strataprox-pve4.sh');
    expect(step.files).toHaveLength(2);
    expect(step.files[0]!.code).toContain('pve4');
  });

  it('says what stands still, from the steps that are there', () => {
    const before = ceph();
    const ram = structuredClone(before);
    before.cluster.compute.ramPerNodeGb = 128;
    ram.cluster.compute.ramPerNodeGb = 256;
    expect(interruptionOf(plan(before, ram))).toBe('servers');
    const sdn = structuredClone(before);
    sdn.network.stack = 'sdn';
    const p = plan(before, sdn);
    expect(p.change.some((s) => s.id.startsWith('change.net.'))).toBe(false);
    expect(interruptionOf(p)).toBe('guestNetwork');
  });
});

describe('what is left of a change', () => {
  it('names the facts, and marks the state before as kept', () => {
    const store = createProjectStore(memory());
    const s = store.getState;
    s().updateNetwork({ stack: 'linux' });
    s().startChange('Helpdesk');
    s().addGuestVlan();
    const facts = changePicture(s().change!.before, s().config, [], {}, 'en').facts.map(
      (f) => `${f.label}: ${f.from} → ${f.to}`,
    );
    expect(facts.join()).toMatch(/VLANs: .* → .*200/);
    const before = s().finishChange('old', 0, facts)!;
    expect(before.config.meta.kept).toEqual({ of: s().config.meta.name });
    expect(s().config.meta.kept).toBeUndefined();
    const entry = s().history!.at(-1)!;
    expect(logLines(entry, 'en')).toEqual(facts);
    // An entry from before says at least where it was.
    expect(logLines({ ...entry, facts: undefined }, 'en').join()).toContain('Changed: network');
  });

  it('remembers that the old server of a swap leaves next', () => {
    const c = ceph();
    expect(quickChanges(c)).toContain('swap-server');
    const store = createProjectStore(memory());
    const s = store.getState;
    s().updateCluster({ nodeCount: 3 });
    s().startChange('Replace pve2 while it runs', { then: { remove: 2 } });
    s().updateCluster({ nodeCount: 4 });
    s().finishChange('before');
    expect(s().history!.at(-1)!.then).toEqual({ remove: 2 });
    s().startRemoval('Remove pve2', 2);
    s().finishChange('before 2');
    expect(s().history!.at(-1)!.then).toBeUndefined();
    expect(s().config.cluster.nodeCount).toBe(3);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { notAsPlanned, provenSteps } from '../src/engine/changeChecks.ts';
import { buildChangePlan, interruptionOf } from '../src/engine/changePlan.ts';
import { checkGuest, changeCommands } from '../src/engine/guestCompare.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import { withBridge, guestsOnBridge } from '../src/engine/mainBridge.ts';
import { addBridge, changeBridge, guestsRenamed } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withoutNetwork, withVlan } from '../src/engine/networks.ts';
import { documentProject } from '../src/engine/report/documentProject.ts';
import { portSets } from '../src/engine/serverPorts.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { GuestSchema, type Guest } from '../src/model/guests.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { LiveGuest } from '../src/model/serverFacts.ts';
import { cleanConfig } from './helpers.ts';

/** Round 14 (2026-12-30): what a change says about the VMs it touches. */
const guest = (id: number, network: string, kind = 'cloud', address = ''): Guest =>
  GuestSchema.parse({
    ...{ id, name: `vm${id}`, storage: '', kind, cores: 2, memoryGb: 4, diskGb: 20 },
    ...{ network, address, gateway: '', onboot: true, ha: false, device: 'none' },
    ...{ folders: [], seen: true },
  });
const design = (): ProjectConfig => {
  const c = withStack(cleanConfig({}), 'linux');
  c.backup.features.vlanAwareBridges = true;
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'DMZ' });
  return withBridgeOn(on, portSets(on)[0]!, 'vmbr1', `${c.network.nicGroups.length - 1}.0`);
};
const VMS = [guest(100, 'vmbr0'), guest(101, 'vmbr1'), guest(201, 'vmbr0', 'container', '10.10.100.21/24')]; // prettier-ignore
const plan = (before: ProjectConfig, to: ProjectConfig, now = VMS) =>
  buildChangePlan(to, { name: 'x', startedAt: '2026-12-30T10:00:00.000Z', before, guests: VMS }, 'en', {}, undefined, now); // prettier-ignore
const live = (id: number, bridge: string, tag: number | null, type: 'vm' | 'container' = 'vm') =>
  ({
    ...{ id, type, name: `vm${id}`, node: 'pve1', running: true, cores: 2, memoryGb: 4 },
    ...{ diskGb: 20, tags: [], pool: '' },
    check: { nets: [{ bridge, tag }], onboot: true, ha: false },
  }) as unknown as LiveGuest;

describe('a change of the VLAN of the VMs', () => {
  it('says that they are interrupted, and who', () => {
    const c = design();
    for (const next of [withVlan(c, 'vm', { id: 101 }), withoutNetwork(c, 'vm', 'management')]) {
      const p = plan(c, next);
      expect(interruptionOf(p)).toBe('guestNetwork');
      expect(p.vms.toSorted()).toEqual(['vm100', 'vm201']);
    }
    expect(plan(c, c).vms).toEqual([]);
  });

  it('has commands that can be run as they are, for containers too', () => {
    const c = design();
    const { commands = '' } = plan(c, withVlan(c, 'vm', { id: 101 })).change.find((s) => s.id === 'change.vlans.guests')!; // prettier-ignore
    expect(commands).toMatch(/for id in 100; do[^\n]*qm set \$id/);
    expect(commands).toMatch(/for id in 201; do[^\n]*pct set \$id/);
    expect(commands).toContain('s/$/,tag=101/');
    expect(commands).not.toContain('<VMID>');
    expect(commands).toContain('a fixed address belongs to the old network');
  });

  it('puts them on their VNets by name', () => {
    const c = design();
    const { commands = '' } = plan(c, withStack(c, 'sdn')).change.find((s) => s.id === 'change.vnets')!; // prettier-ignore
    expect(commands).toMatch(/for id in 100; do[^\n]*bridge=vnet\d+/);
    expect(commands).not.toContain('qm set <VMID>');
  });
});

describe('a bridge with another name', () => {
  const c = design();
  const renamed = changeBridge(c, 'vmbr1', { name: 'vmbr9' });
  const main = withBridge(c, 'vmbr9');

  it('takes its VMs along in the step of each server, once the network stays', () => {
    for (const [to, now, from, id] of [
      [renamed, guestsRenamed(VMS, 'vmbr1', 'vmbr9'), 'vmbr1', 101],
      [main, guestsOnBridge(VMS, c, main), 'vmbr0', 100],
    ] as const) {
      const p = plan(c, to, now);
      const steps = p.change.filter((s) => s.id.startsWith('change.net.'));
      expect(steps).toHaveLength(3);
      for (const s of steps) {
        const text = s.commands!;
        const at = text.indexOf(`for id in ${id}; do`);
        expect(at).toBeGreaterThan(text.indexOf('systemctl stop'));
        expect(text.slice(at)).toContain(`s/bridge=${from}(,|$)/bridge=vmbr9\\1/`);
        expect(s.detail).toContain(`vm${id}`);
      }
      expect(p.change.some((s) => s.id === 'change.vlans.switched')).toBe(false);
      expect(p.vms).toContain(`vm${id}`);
    }
  });

  it('is in the documents as it runs, with its VMs, until the change is finished', () => {
    const project = {
      ...{ ...createDefaultProject(), config: renamed },
      guests: guestsRenamed(VMS, 'vmbr1', 'vmbr9'),
      change: { name: 'x', startedAt: '2026-12-30T10:00:00.000Z', before: c, guests: VMS },
    };
    const doc = documentProject(project);
    expect(doc.config.network.bridges!.map((b) => b.name)).toEqual(['vmbr1']);
    expect(doc.guests.map((g) => g.network)).toEqual(['vmbr0', 'vmbr1', 'vmbr0']);
  });
});

describe('a VM on another network than in the design', () => {
  const c = design();
  const networks = guestNetworks(c, planNetwork(c), 'en');

  it('does not match', () => {
    const { id } = c.network.addressing.vlans.vm;
    const check = (vm: Guest, l: LiveGuest) => checkGuest(vm, [l], 'en', networks);
    expect(check(VMS[0]!, live(100, 'vmbr0', id)).differences).toEqual([]);
    expect(check(VMS[1]!, live(101, 'vmbr1', null)).differences).toEqual([]);
    const gone = check(VMS[1]!, live(101, 'vmbr7', null));
    expect(gone.differences).toEqual(['Network: vmbr1 in the project, vmbr7 on the server.']);
    expect(changeCommands(VMS[1]!, gone, 'en', networks).code).toContain('bridge=vmbr1');
    // An older read does not tell.
    const old = live(101, 'vmbr7', null);
    delete old.check!.nets;
    expect(check(VMS[1]!, old).state).toBe('created');
  });
});

it('nothing is said about servers nobody has read', () => {
  const c = design();
  const change = { name: 'x', startedAt: '2026-12-30T10:00:00.000Z', before: c };
  expect(notAsPlanned(change, c, {}, VMS, 'en')).toEqual({ mine: [], earlier: [], unread: true });
  expect(provenSteps(plan(c, c), change, c, {}, () => false, Date.now(), 'en', VMS)).toEqual([]);
});

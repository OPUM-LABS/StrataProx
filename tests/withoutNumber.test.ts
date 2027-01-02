// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { networkOfDevice, planDevices } from '../src/engine/addressPlan.ts';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { installSheet } from '../src/engine/installSheet.ts';
import { addBridge, changeBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { networkCollisions } from '../src/engine/networks.ts';
import { withBridgeNumber, withNumber, withTaggedBy } from '../src/engine/plainVlans.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withSeat } from '../src/engine/serverNets.ts';
import { portSets, withLinks, withPortTo } from '../src/engine/serverPorts.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** Round 14 (2026-12-30): what a network without a number is, and who sets the tag of one. */
const vlanOf = (c: ProjectConfig, role: string) => {
  const a = planNetwork(c).assignments.find((x) => x.role === role)!;
  return a.sharesAddressWith ? `in ${a.sharesAddressWith}` : a.vlan;
};
const linkOf = (c: ProjectConfig, role: string) => planNetwork(c).assignments.find((a) => a.role === role)!.link; // prettier-ignore
const together = (c: ProjectConfig) => evaluate(c).findings.find((f) => f.ruleId === 'network.plain-together'); // prettier-ignore

describe('networks without a number', () => {
  const dmz = () => {
    const c = cleanConfig({});
    c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '2.5G' }];
    const ref = `${c.network.nicGroups.length - 1}.0`;
    const on = changeBridge(addBridge(c), 'vmbr1', { note: 'Internet' });
    return { c: withBridgeOn(on, portSets(on)[0]!, 'vmbr1', ref), ref };
  };

  it('are one on the switch, which is said', () => {
    const { c, ref } = dmz();
    expect(together(c)).toMatchObject({ severity: 'warning', title: expect.stringMatching(/Management.*vmbr1|vmbr1.*Management/) }); // prettier-ignore
    // A cluster that runs is somehow: only its numbers are not written down.
    const runs = structuredClone(c);
    runs.meta.running = true;
    expect(together(runs)?.severity).toBe('info');
    // One number is enough, and a cable past the switches meets nobody.
    expect(together(withNumber(c, 'management', 10))).toBeUndefined();
    expect(together(withBridgeNumber(c, 'vmbr1', 50))).toBeUndefined();
    expect(together(withLinks(c, portSets(c)[0]!, (v) => withPortTo(v, ref, 'router')))).toBeUndefined(); // prettier-ignore
  });

  it('are none in what StrataProx suggests', () => {
    expect(together(cleanConfig({}))).toBeUndefined();
    for (const s of SAMPLES) expect(together(s.build(new Date('2026-12-30')).config), s.id).toBeUndefined(); // prettier-ignore
  });

  it('take the tag off nobody: what was untagged beside them gets one', () => {
    let c = cleanConfig({});
    const home = linkOf(c, 'management');
    c = withSeat(c, 'corosync1', { link: home });
    c = withTaggedBy(withNumber(c, 'management', 10), 'corosync1', 'switch');
    expect([vlanOf(c, 'management'), vlanOf(c, 'corosync1')]).toEqual([10, null]);
    const next = withNumber(c, 'management', null);
    expect([vlanOf(next, 'management'), vlanOf(next, 'corosync1')]).toEqual([
      null,
      c.network.addressing.vlans.corosync1.id,
    ]);
    expect(networkCollisions(next)).toEqual([]);
  });
});

describe('the number the switch sets', () => {
  const row = (c: ProjectConfig) => installSheet(c, planNetwork(c), 1, 'en').find(([k]) => k === 'VLAN')?.[1]; // prettier-ignore

  it('is not to be set in the installer too', () => {
    const c = withNumber(cleanConfig({}), 'management', 10);
    expect(row(c)).toMatch(/^Leave it empty/);
    expect(row(withTaggedBy(c, 'management', 'server'))).toMatch(/set it here/);
    expect(row(cleanConfig({}))).toBeUndefined();
  });

  it('is not that of a device with an address elsewhere', () => {
    const c = withNumber(cleanConfig({}), 'management', 10);
    const plan = planNetwork(c);
    const d = planDevices(c, plan).find((x) => x.network?.role === 'management')!;
    expect(networkOfDevice(plan, { ...d, address: '' })?.role).toBe('management');
    expect(networkOfDevice(plan, { ...d, address: '198.51.100.20' })).toBeNull();
  });
});

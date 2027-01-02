// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { collectorRoots, readCollectorFile } from '../src/engine/collector.ts';
import { answerOf } from '../src/engine/confirm.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { inManagement } from '../src/model/maintenance.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { deviceNames } from '../src/model/naming.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const run = (change: (r: Raw, i: number) => void) => {
  const raw = fakeCluster();
  raw.forEach(change);
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const texts = (state: string) =>
    r.lines.filter((l) => l.state === state).map((l) => l.text).join('\n'); // prettier-ignore
  return { project: r.project, config: r.project.config, texts };
};
const lan = (ip: string, vlan = 'Disabled') =>
  `IP Address              : ${ip}\nSubnet Mask             : 255.255.255.0\n802.1q VLAN ID          : ${vlan}`;
const bmc = (r: Raw, text: string | null, more = {}) =>
  (r.operations = { ...r.operations, bmc: { controller: true, tool: true, lan: text, ...more } });

describe('remote maintenance', () => {
  const addresses = ({ config }: ReturnType<typeof run>) =>
    oobPlan(config)
      .ports.filter((p) => /^bmc-\d/.test(p.id))
      .map((p) => p.address);

  it('with a VLAN runs over the switches of the cluster, at the addresses there are', () => {
    const r = run((s, i) => bmc(s, lan(`192.0.2.${21 + 2 * i}`, '50')));
    expect(r.config.network.oob).toEqual({
      placement: 'shared',
      subnet: '192.0.2.0/24',
      vlan: 50,
      addresses: { '1': '192.0.2.21', '2': '192.0.2.23', '3': '192.0.2.25' },
    });
    expect(addresses(r)).toEqual(['192.0.2.21', '192.0.2.23', '192.0.2.25']);
    expect(r.texts('found')).toContain('VLAN 50: pve1 192.0.2.21');
    expect(r.config.meta.unread).not.toContain('network.oob-none');
    const back = parseProjectFile(serializeProject(r.project));
    expect(back.ok && back.project.config.network.oob).toEqual(r.config.network.oob);
    // Other devices get none of these numbers, and another subnet counts anew.
    const all = oobPlan(r.config).ports.map((p) => p.address);
    expect(new Set(all).size).toBe(all.length);
    r.config.network.oob.subnet = '198.51.100.0/24';
    expect(addresses(r)[0]).toMatch(/^198\.51\.100\./);
  });

  it('in the management network is there too', () => {
    const r = run((s, i) => bmc(s, lan(`192.168.10.${101 + i}`)));
    expect(r.config.network.oob).toMatchObject({ placement: 'shared', uses: 'management' });
    expect(inManagement(r.config)).toBe(true);
    // As they were read, and nothing says that two networks overlap.
    expect(addresses(r)).toEqual(['192.168.10.101', '192.168.10.102', '192.168.10.103']);
    const found = evaluate(r.config).findings.map((f) => f.ruleId);
    expect(found).not.toContain('network.subnets');
    expect(found).toContain('network.oob-vlan');
  });

  it('in a network of its own leaves open how it is connected', () => {
    const r = run((s, i) => bmc(s, lan(`192.0.2.${21 + i}`)));
    expect(r.config.network.oob).toMatchObject({ placement: 'none', subnet: '192.0.2.0/24' });
    expect(r.texts('unclear')).toContain('a network of its own: pve1 192.0.2.21');
    expect(answerOf(r.config, 'oob')).toBe('unknown');
  });

  it('says when the program is missing, or no controller has an address', () => {
    const none = run((s) => bmc(s, null, { tool: false }));
    expect(none.texts('missing')).toContain('pve1, pve2, pve3 have a controller');
    expect(run((s) => bmc(s, lan('0.0.0.0'))).texts('missing')).toContain('Out-of-band');
    expect(run(() => {}).texts('missing')).toContain('Out-of-band');
  });
});

describe('the switches', () => {
  /** What lldpd says: the switch at each port. */
  const lldp = (ports: Record<string, string>, type = 'Bridge') => ({
    lldp: {
      interface: Object.entries(ports).map(([nic, name]) => ({
        [nic]: {
          chassis: {
            [name]: { id: { type: 'mac', value: 'x' }, capability: [{ type, enabled: true }] },
          },
        },
      })),
    },
  });
  const names = ({ config }: ReturnType<typeof run>) =>
    deviceNames(config)
      .filter((d) => d.key.startsWith('switch'))
      .map((d) => `${d.key} ${d.name}`);

  it('get the names they have, at the places where the ports are plugged', () => {
    const r = run((s) => {
      s.network.lldp = lldp({ eno1: 'sw-a', eno2: 'sw-b', ens1f0: 'sw-b', ens1f1: 'sw-a' });
    });
    expect(names(r)).toEqual(['switch-0 sw-b', 'switch-1 sw-a']);
    expect(r.texts('found')).toContain('Switches: sw-b, sw-a');
    expect(r.texts('unclear')).not.toContain('Plugged in another way');
  });

  it('say where the plan shows another plug, and which ones it does not show', () => {
    const r = run((s, i) => {
      s.network.lldp = lldp({
        eno1: 'sw-a',
        eno2: i === 2 ? 'sw-a' : 'sw-b',
        ens1f0: 'sw-b',
        ens1f1: 'sw-a',
        ens9: 'sw-oob',
      });
    });
    expect(r.texts('unclear')).toContain('pve3 eno2 → sw-a');
    expect(r.texts('unclear')).toContain('than the design shows: sw-oob');
  });

  it('are neither phones nor the other servers', () => {
    const phone = run((s) => (s.network.lldp = lldp({ eno1: 'phone' }, 'Tel')));
    expect(phone.texts('missing')).toContain('How many switches');
    const mesh = run((s) => (s.network.lldp = lldp({ eno1: 'pve2.example.net' })));
    expect(mesh.texts('missing')).toContain('How many switches');
    const one = run((s) => (s.network.lldp = lldp({ eno1: 'sw', eno2: 'sw' })));
    expect(one.config.network.switch.redundantSwitches).toBe(false);
    expect(names(one)).toEqual(['switch-0 sw']);
  });
});

describe('the battery of the UPS', () => {
  const ups = (runtime: string | null, load: string | null = null) => ({
    usb: [{ maker: 'APC', product: 'Back-UPS' }],
    nut: { active: 'active', monitors: [{ ups: 'apc@localhost', status: 'OL', runtime, load }] },
    apcupsd: null,
    other: false,
  });
  it('lasts as long as the shortest answer, with a word about the load', () => {
    const r = run(
      (s, i) => (s.operations = { ...s.operations, ups: ups(String(2520 - i * 600), '18') }),
    );
    expect(r.config.power).toMatchObject({ ups: 'one', runtimeMin: 22 });
    expect(r.texts('unclear')).toContain('lasts 22 minutes at 18 % load');
  });
  it('stays open when the UPS does not say', () => {
    for (const none of [null, '0', '']) {
      const r = run((s) => (s.operations = { ...s.operations, ups: ups(none) }));
      expect(r.config.power.runtimeMin).toBe(15);
      expect(r.texts('missing')).toContain('How long the battery');
    }
  });
});

describe('the collector', SCRIPT_TEST, () => {
  it('reads the controller and the battery, and no community string', SCRIPT_TEST, () => {
    const text = runCollectorSandbox();
    expect(text).not.toContain('S3cret');
    const [root] = collectorRoots(text) as Raw[];
    expect(root!.operations.bmc).toEqual({
      controller: true,
      tool: true,
      lan: 'IP Address              : 192.0.2.21\nSubnet Mask             : 255.255.255.0\n802.1q VLAN ID          : 50',
    });
    const [item] = readCollectorFile(text);
    const facts = item!.parse.ok ? item!.parse.value : null;
    expect(facts!.ups!.monitors.at(-1)).toMatchObject({ minutes: 42, load: 18 });
  });
});

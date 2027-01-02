// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEARCH_FIELDS } from '../src/engine/searchFields.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { stepOfField } from '../src/lib/designSteps.ts';
import { intParser } from '../src/lib/parsers.ts';

/** The Networking page in the order somebody stages it (2026-12-29). */

const read = (name: string) => readFileSync(`src/components/wizard/${name}.tsx`, 'utf8');

describe('the Networking page', () => {
  it('has the plan first, then the switches, then the servers', () => {
    const step = read('NetworkStep');
    const at = (text: string) => step.indexOf(text);
    const order = ['b.plan', '<NetworksSection', '<AddressesSection', 'b.switches', '<SwitchPortsSection', 'b.servers', '<PortsSection']; // prettier-ignore
    expect(order.map(at).every((n) => n > 0)).toBe(true);
    expect(order.map(at)).toEqual(order.map(at).sort((a, b) => a - b));
  });

  it('asks for a VLAN and a subnet in one place only', () => {
    // The section about the switches and the one about the VMs have none any more.
    for (const name of ['RemoteMaintenance', 'VmStack', 'SdnZone'])
      expect(read(name), name).not.toMatch(/subnet:|parseVlanId|vlanIdAria/);
  });

  it('has what counts for all switches before the first one', () => {
    const section = read('SwitchPortsSection');
    const at = ['"network.switch.redundantSwitches"', '<RemoteMaintenance', '"network.lldp"', '<Face\n'].map((x) => section.indexOf(x)); // prettier-ignore
    expect(at.every((n) => n > 0)).toBe(true);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
    // One question: which switch, spread, or none.
    expect(read('RemoteMaintenance').match(/<select/g)).toHaveLength(1);
  });

  it('has every bridge in the table of the networks, with its port', () => {
    expect(read('VmStack')).not.toMatch(/setBridge|vlanAware/);
    expect(read('PortsSection')).not.toMatch(/Bridges|BridgeRows/);
    expect(read('NetworkTable')).toContain('<BridgeRows />');
    expect(read('NetworkTable')).toContain('field="network.bridges"');
    for (const field of ['network.bridge', 'backup.features.vlanAwareBridges'])
      expect(read('BridgeRows'), field).toContain(`field="${field}"`);
    // The line is closed: a link opens it, as the settings are there all the time.
    expect(read('BridgeRows')).toMatch(/row="bridge:main"[\s\S]*linked/);
    expect(read('NetworkLine')).toMatch(/id=\{id\}[\s\S]*data-opened-by=\{id\}/);
    // The port can be chosen at both ends, by the same rule.
    expect(read('SitsOn')).toContain('withBridgeOn(');
    expect(read('ServerPorts')).toContain('withBridgeOn(');
    expect(read('ServerPorts')).toContain('<BridgePick');
  });

  it('has one line for each network, and everything about VMs in the table', () => {
    for (const rows of [
      'NetworkTable',
      'VmNetworkRows',
      'BridgeRows',
      'ServerNetRows',
      'OobNetworkRow',
    ]) {
      expect(read(rows), rows).toContain('<NetworkLine');
      // A field stands in the settings of a network, never in its line.
      expect(read(rows), rows).not.toContain('<ValidatedInput');
    }
    expect(read('NetworkTable')).toContain('<VmStack />');
    expect(() => read('VmNetworksSection')).toThrow();
  });

  it('draws the servers like the switches, and says at the port what is on it', () => {
    const ports = read('ServerPorts');
    for (const part of ['<VlanPick', '<BridgePick', '<PortKind', 'createBond', 'splitBond'])
      expect(ports, part).toContain(part);
    // The same dialog at the other end of the cable, and what lights up there.
    expect(read('SwitchPortCard')).toContain('<CableVlans');
    expect(read('SwitchFront')).toContain('lights(');
    // The boxes it took the place of.
    for (const gone of ['PortPicture', 'PortRows', 'OwnPorts'])
      expect(() => read(gone), gone).toThrow();
  });

  it('has no fold in a fold, and one view of the server ports', () => {
    const ports = read('PortsSection');
    const folds = [...ports.matchAll(/<Fold\b|<\/Fold>/g)].map(([x]) => x);
    expect(folds.join(' ')).toBe('<Fold </Fold> <Fold </Fold>');
    expect(read('NicNames')).not.toContain('<details');
    // What was read is on the ports themselves; nothing is behind a second view.
    expect(ports).not.toMatch(/Segmented|data-opened-by/);
    expect(ports).toMatch(/<LooksList[\s\S]*<ReadLine[\s\S]*<ServerPorts/);
    expect(read('ServerPorts')).toContain('<NoLink');
  });

  it('is named as it is wherever a text sends somebody there', () => {
    const texts = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
        f.isDirectory() ? texts(`${dir}/${f.name}`) : [readFileSync(`${dir}/${f.name}`, 'utf8')],
      );
    for (const [locale, page] of [
      ['en', /(?<!→ )Network(?:ing)? → ([^'`]{1,60})/g],
      ['de', /(?<!→ )Netzwerk → ([^'`]{1,60})/g],
    ] as const) {
      // prettier-ignore
      const { guide, nicNames } = MESSAGES[locale].wizard;
      const there = [
        ...Object.values(guide.titles),
        nicNames.title,
        MESSAGES[locale].netStart.have.title,
      ];
      const said = texts(`src/i18n/${locale}`).flatMap((x) => [...x.matchAll(page)].map((m) => m[1]!)); // prettier-ignore
      expect(said.length).toBeGreaterThan(4);
      // “Edit” is a button of Proxmox VE, in the hardware of a VM.
      expect(said.filter((x) => !/^(Edit|Bearbeiten)\b/.test(x) && !there.some((name) => x.startsWith(name)))).toEqual([]); // prettier-ignore
    }
  });

  it('calls a network the same everywhere', () => {
    for (const t of [MESSAGES.en, MESSAGES.de])
      expect(t.wizard.portLayout.lanes).not.toHaveProperty('names');
  });

  it('has the names on the page of the servers, for the search and every link', () => {
    for (const field of [
      'network.naming.pattern',
      'network.naming.devices',
      'network.addressing.domain',
    ]) {
      // prettier-ignore
      expect(SEARCH_FIELDS.find((f) => f.field === field)?.step, field).toBe('servers');
      // What a finding or an import said before leads there as well.
      expect(stepOfField('network', field), field).toBe('servers');
    }
    expect(stepOfField('network', 'network.addressing.firstHostId')).toBe('network');
  });
});

describe('a number in a table', () => {
  it('says what is wrong with it', () => {
    const parse = intParser(1, 4094, 'VLAN tag');
    expect(parse(' 100 ')).toEqual({ ok: true, value: 100 });
    expect(parse('x')).toEqual({ ok: false, error: 'VLAN tag must be a whole number' });
    expect(parse('5000')).toEqual({ ok: false, error: 'VLAN tag must be between 1 and 4094' });
  });
});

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
    const order = ['b.plan', '<NetworksSection', '<AddressesSection', 'b.switches', '<SwitchPortsSection', 'b.servers', '<PortsSection', '<VmNetworksSection']; // prettier-ignore
    expect(order.map(at).every((n) => n > 0)).toBe(true);
    expect(order.map(at)).toEqual(order.map(at).sort((a, b) => a - b));
  });

  it('asks for a VLAN and a subnet in one place only', () => {
    // The section about the switches and the one about the VMs have none any more.
    for (const name of ['RemoteMaintenance', 'VmNetworksSection', 'SdnZone'])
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

  it('has every bridge in one place, at the ports', () => {
    expect(read('VmNetworksSection')).not.toMatch(/setBridge|vlanAware/);
    expect(read('PortsSection')).toContain('<Bridges />');
    for (const field of ['network.bridge', 'network.bridges', 'backup.features.vlanAwareBridges'])
      expect(read('Bridges'), field).toContain(`field="${field}"`);
  });

  it('has one line for each bridge, with a column for each server', () => {
    const bridges = read('Bridges');
    // Nothing but the line itself: no fields with a label of their own below it.
    expect(bridges).not.toContain('<Field');
    expect(bridges).toContain('portOn={(v) => <PortSelect');
    for (const t of [MESSAGES.en, MESSAGES.de])
      expect(t.wizard.bridges).not.toHaveProperty('portOn');
  });

  it('has no fold in a fold, and a link can show the view that is hidden', () => {
    const ports = read('PortsSection');
    const folds = [...ports.matchAll(/<Fold\b|<\/Fold>/g)].map(([x]) => x);
    expect(folds.join(' ')).toBe('<Fold </Fold> <Fold </Fold>');
    expect(read('NicNames')).not.toContain('<details');
    expect(ports).toMatch(/data-opened-by=\{CHANGE\}/);
    expect(ports).toMatch(/id=\{CHANGE\}/);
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
      const { guide, nicNames, portLayout } = MESSAGES[locale].wizard;
      const there = [...Object.values(guide.titles), nicNames.title, portLayout.title];
      const said = texts(`src/i18n/${locale}`).flatMap((x) => [...x.matchAll(page)].map((m) => m[1]!)); // prettier-ignore
      expect(said.length).toBeGreaterThan(4);
      // “Edit” is a button of Proxmox VE, in the hardware of a VM.
      expect(said.filter((x) => !/^Edit\b/.test(x) && !there.some((name) => x.startsWith(name)))).toEqual([]); // prettier-ignore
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

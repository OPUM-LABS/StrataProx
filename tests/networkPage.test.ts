import { readFileSync } from 'node:fs';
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
    const order = ['b.plan', '<NetworksSection', '<AddressesSection', 'b.switches', '<SwitchPortsSection', '<OobSection', 'b.servers', '<PortsSection', '<VmNetworksSection']; // prettier-ignore
    expect(order.map(at).every((n) => n > 0)).toBe(true);
    expect(order.map(at)).toEqual(order.map(at).sort((a, b) => a - b));
  });

  it('asks for a VLAN and a subnet in one place only', () => {
    // The section about the switches and the one about the VMs have none any more.
    for (const name of ['OobSection', 'VmNetworksSection', 'SdnZone'])
      expect(read(name), name).not.toMatch(/subnet:|parseVlanId|vlanIdAria/);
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

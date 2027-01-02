// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/engine/collector.ts';
import {
  addressesFrom,
  firstIn,
  firstProblem,
  otherNetwork,
  reportedFrom,
  withServersIn,
} from '../src/engine/reportedNetwork.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { ProjectConfigSchema } from '../src/model/schema.ts';
import { collected, machine } from './bareMachines.ts';

const from = reportedFrom(factsOf(JSON.parse(collected(machine(1))) as never))!;
const HIGHEST = 190;

describe('the network the servers reported from', () => {
  const c = createDefaultConfig();
  const net = otherNetwork(c, [from, from])!;

  it('is told by a read, with its router and name server', () => {
    expect(from).toEqual({ cidr: '198.51.100.201/24', gateway: '198.51.100.1', dns: '198.51.100.1' }); // prettier-ignore
    expect(net).toEqual({ subnet: '198.51.100.0/24', gateway: '198.51.100.1', dns: '198.51.100.1' }); // prettier-ignore
  });

  it('is the one of most of them, and no question where the design plans it already', () => {
    const other = { cidr: '192.0.2.7/24', gateway: null, dns: null };
    expect(otherNetwork(c, [other, from, from])!.subnet).toBe('198.51.100.0/24');
    expect(otherNetwork(c, [other])).toEqual({ subnet: '192.0.2.0/24', gateway: '192.0.2.1', dns: '192.0.2.1' }); // prettier-ignore
    expect(otherNetwork(c, [])).toBeNull();
    expect(otherNetwork(withServersIn(c, net, '198.51.100.21'), [from])).toBeNull();
  });

  it('becomes the one of the servers, and the other networks stay', () => {
    const next = withServersIn(c, net, '198.51.100.21');
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    const { vlans, ...rest } = next.network.addressing;
    expect(rest).toMatchObject({ gateway: '198.51.100.1', dnsServer: '198.51.100.1', firstHostId: 21 }); // prettier-ignore
    expect(vlans.management.subnet).toBe('198.51.100.0/24');
    expect(vlans.corosync0).toEqual(c.network.addressing.vlans.corosync0);
    expect(addressesFrom(c, net, '198.51.100.21')[0]).toBe('198.51.100.21');
  });

  it('says why the servers cannot count up from an address', () => {
    const says = (first: string) => firstProblem(c, net, first, HIGHEST);
    expect(says(firstIn(c, net))).toBeNull();
    expect(says('198.51.100')).toBe('address');
    expect(says('198.51.100.300')).toBe('address');
    expect(says('192.0.2.11')).toBe('outside');
    expect(says('198.51.100.254')).toBe('outside');
    expect(says('198.51.100.200')).toBe('highest');
    expect(says('198.51.100.1')).toBe('gateway');
    const small = { subnet: '192.0.2.8/29', gateway: '192.0.2.9', dns: '192.0.2.9' };
    expect(firstIn(c, small)).toBe('192.0.2.10');
  });

  it('is none where nothing was told', () => {
    const facts = factsOf(JSON.parse(collected(machine(1))) as never);
    expect(reportedFrom({ ...facts, management: null })).toBeNull();
    expect(reportedFrom({ ...facts, management: { iface: 'x', cidr: 'fd00::1/64', gateway: null } })).toBeNull(); // prettier-ignore
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { containsIp, hostCidr, hostIp, intToIp, ipToInt, networkCidr } from './ipv4.ts';

describe('ipv4', () => {
  it('converts between dotted and integer form', () => {
    expect(ipToInt('10.10.20.11')).toBe(168432651);
    expect(intToIp(168432651)).toBe('10.10.20.11');
    expect(intToIp(ipToInt('255.255.255.255'))).toBe('255.255.255.255');
  });

  it('computes host addresses', () => {
    expect(hostIp('10.10.20.0/24', 11)).toBe('10.10.20.11');
    expect(hostCidr('10.10.20.0/24', 11)).toBe('10.10.20.11/24');
    expect(hostIp('10.0.0.0/22', 300)).toBe('10.0.1.44');
    expect(hostIp('10.10.20.5/24', 11)).toBe('10.10.20.11'); // host bits in input are ignored
  });

  it('rejects hosts outside the subnet or on network/broadcast', () => {
    expect(hostIp('10.0.0.0/29', 7)).toBeNull();
    expect(hostIp('10.0.0.0/24', 0)).toBeNull();
    expect(hostIp('10.0.0.0/24', 255)).toBeNull();
  });

  it('normalises and tests membership', () => {
    expect(networkCidr('10.10.20.77/24')).toBe('10.10.20.0/24');
    expect(containsIp('10.10.10.0/24', '10.10.10.1')).toBe(true);
    expect(containsIp('10.10.10.0/24', '10.10.11.1')).toBe(false);
  });
});

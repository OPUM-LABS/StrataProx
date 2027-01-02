// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { DhcpCard, DhcpSettings } from './serviceTypes.ts';

/** Address ranges of the installer's DHCP server (v2.0 item 6), for the page and the service. */

export const LEASE_MAX = 64;

export const toInt = (ip: string) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
export const toIp = (n: number) =>
  [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
export const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
export const maskOf = (prefix: number) =>
  toIp(prefix === 0 ? 0 : (2 ** 32 - 2 ** (32 - prefix)) >>> 0);

/** Network and broadcast address of an address with its prefix. */
export function subnetOf(address: string, prefix: number) {
  const size = 2 ** (32 - prefix);
  const network = Math.floor(toInt(address) / size) * size;
  return { network, broadcast: network + size - 1, size };
}

/** What makes the range valid on that card, or the reason it is not. */
export function checkSettings(
  cards: DhcpCard[],
  s: DhcpSettings,
): 'card' | 'range' | 'gateway' | 'dns' | null {
  const card = cards.find((c) => c.name === s.card);
  if (!card) return 'card';
  const own = card.addresses[0]!;
  const net = subnetOf(own.address, own.prefix);
  const inNet = (ip: string) => {
    const n = toInt(ip);
    return n > net.network && n < net.broadcast;
  };
  if (!IPV4.test(s.from) || !IPV4.test(s.to) || !inNet(s.from) || !inNet(s.to)) return 'range';
  const from = toInt(s.from);
  const to = toInt(s.to);
  if (from > to || to - from >= LEASE_MAX) return 'range';
  if (card.addresses.some((a) => toInt(a.address) >= from && toInt(a.address) <= to))
    return 'range';
  if (s.gateway && !(IPV4.test(s.gateway) && inNet(s.gateway))) return 'gateway';
  if (s.dns && !IPV4.test(s.dns)) return 'dns';
  return null;
}

/** A range to start with: the 30 addresses below .225 of a /24, or the upper half of a small one. */
export function suggestedRange(address: string, prefix: number): { from: string; to: string } {
  const { network, broadcast, size } = subnetOf(address, prefix);
  const [from, to] =
    size >= 64 ? [broadcast - 55, broadcast - 26] : [network + Math.ceil(size / 2), broadcast - 1];
  // Not the card's own address.
  const own = toInt(address);
  return own >= from && own <= to
    ? { from: toIp(own + 1), to: toIp(Math.min(to + 1, broadcast - 1)) }
    : { from: toIp(from), to: toIp(to) };
}

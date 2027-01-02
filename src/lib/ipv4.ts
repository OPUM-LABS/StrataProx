// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Minimal IPv4/CIDR helpers for address planning (inputs are pre-validated by Zod). */

export function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, o) => acc * 256 + Number(o), 0);
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
}

export function parseCidr(cidr: string): { network: number; prefix: number; size: number } {
  const [ip = '0.0.0.0', p = '32'] = cidr.split('/');
  const prefix = Number(p);
  const size = 2 ** (32 - prefix);
  const network = Math.floor(ipToInt(ip) / size) * size;
  return { network, prefix, size };
}

/** Host `hostId` inside `cidr`, e.g. ('10.10.20.0/24', 11) → '10.10.20.11'. Null if it does not fit. */
export function hostIp(cidr: string, hostId: number): string | null {
  const { network, size } = parseCidr(cidr);
  if (hostId < 1 || hostId >= size - 1) return null;
  return intToIp(network + hostId);
}

/** Same as hostIp but with the prefix length, for `address` lines. */
export function hostCidr(cidr: string, hostId: number): string | null {
  const ip = hostIp(cidr, hostId);
  return ip && `${ip}/${parseCidr(cidr).prefix}`;
}

export function networkCidr(cidr: string): string {
  const { network, prefix } = parseCidr(cidr);
  return `${intToIp(network)}/${prefix}`;
}

export function containsIp(cidr: string, ip: string): boolean {
  const { network, size } = parseCidr(cidr);
  const n = ipToInt(ip);
  return n >= network && n < network + size;
}

export function overlaps(a: string, b: string): boolean {
  const x = parseCidr(a);
  const y = parseCidr(b);
  return x.network < y.network + y.size && y.network < x.network + x.size;
}

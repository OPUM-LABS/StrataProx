// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cardsOf,
  discoverPacket,
  InstallDhcp,
  mayServeDhcp,
  offerIn,
  PROBE_MS,
} from '../service/dhcp.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { checkSettings, suggestedRange } from '../src/lib/dhcpRange.ts';
import type { DhcpCard } from '../src/lib/serviceTypes.ts';

// Like the test system: one card in the LAN with the default route, one in the install network.
const CARDS: DhcpCard[] = [
  { name: 'eth0', addresses: [{ address: '192.0.2.20', prefix: 24 }], defaultRoute: true },
  { name: 'eth1', addresses: [{ address: '198.51.100.5', prefix: 24 }], defaultRoute: false },
];
const SETTINGS = {
  card: 'eth1',
  from: '198.51.100.200',
  to: '198.51.100.229',
  gateway: '',
  dns: '',
};

describe('the cards and ranges of the installer’s DHCP', () => {
  it('lists the cards with IPv4 and marks the one with the default route', () => {
    const found = {
      lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true, cidr: '127.0.0.1/8' }],
      eth1: [
        { address: '198.51.100.5', family: 'IPv4', internal: false, cidr: '198.51.100.5/24' },
        { address: 'fe80::1', family: 'IPv6', internal: false, cidr: 'fe80::1/64' },
      ],
      eth0: [{ address: '192.0.2.20', family: 'IPv4', internal: false, cidr: '192.0.2.20/24' }],
    } as unknown as Parameters<typeof cardsOf>[0];
    const routes = [
      'Iface\tDestination\tGateway \tFlags',
      'eth0\t00000000\t010200C0\t0003',
      'eth0\t000200C0\t00000000\t0001',
      'eth1\t006433C6\t00000000\t0001',
    ].join('\n');
    expect(cardsOf(found, routes)).toEqual(CARDS);
  });

  it('leaves out the networks Docker makes for itself, which the host’s network shows too', () => {
    const at = (address: string) => [
      { address, family: 'IPv4', internal: false, cidr: `${address}/24` },
    ];
    const found = {
      docker0: at('203.0.113.1'),
      'br-0123456789ab': at('203.0.113.2'),
      'br-staging': at('198.51.100.5'),
      eth0: at('192.0.2.10'),
    } as unknown as Parameters<typeof cardsOf>[0];
    expect(cardsOf(found, '').map((c) => c.name)).toEqual(['br-staging', 'eth0']);
  });

  it('needs three rights, all of them', () => {
    const status = (caps: string) => `Name:\tnode\nCapInh:\t0\nCapEff:\t${caps}\n`;
    expect(mayServeDhcp(status('0000000000003400'))).toBe(true);
    expect(mayServeDhcp(status('000001ffffffffff'))).toBe(true);
    expect(mayServeDhcp(status('0000000000002400'))).toBe(false);
    expect(mayServeDhcp(status('0000000000000000'))).toBe(false);
    expect(mayServeDhcp('')).toBe(false);
  });

  it('waits long enough for dnsmasq, which pings an address for 3 seconds first', () => {
    expect(PROBE_MS).toBeGreaterThanOrEqual(6000);
    for (const l of ['en', 'de'] as const)
      expect(MESSAGES[l].service.deploy.auto.dhcp.check).toContain(` ${PROBE_MS / 1000} `);
  });

  it('takes a range only inside the card’s network, small, without the card itself', () => {
    expect(checkSettings(CARDS, SETTINGS)).toBeNull();
    expect(checkSettings(CARDS, { ...SETTINGS, card: 'eth9' })).toBe('card');
    expect(checkSettings(CARDS, { ...SETTINGS, from: '192.0.2.200' })).toBe('range');
    expect(checkSettings(CARDS, { ...SETTINGS, from: '198.51.100.230' })).toBe('range');
    expect(checkSettings(CARDS, { ...SETTINGS, from: '198.51.100.1' })).toBe('range');
    expect(checkSettings(CARDS, { ...SETTINGS, from: '198.51.100.2', to: '198.51.100.9' })).toBe(
      'range',
    );
    expect(checkSettings(CARDS, { ...SETTINGS, to: '198.51.100.255' })).toBe('range');
    expect(checkSettings(CARDS, { ...SETTINGS, gateway: '192.0.2.1' })).toBe('gateway');
    expect(checkSettings(CARDS, { ...SETTINGS, gateway: '198.51.100.1' })).toBeNull();
    expect(checkSettings(CARDS, { ...SETTINGS, dns: 'dns.example' })).toBe('dns');
    expect(suggestedRange('198.51.100.5', 24)).toEqual({
      from: '198.51.100.200',
      to: '198.51.100.229',
    });
    expect(suggestedRange('198.51.100.210', 24)).toEqual({
      from: '198.51.100.211',
      to: '198.51.100.230',
    });
    expect(suggestedRange('198.51.100.5', 28)).toEqual({
      from: '198.51.100.8',
      to: '198.51.100.14',
    });
  });

  it('asks for an address and reads the answer to its own question only', () => {
    const xid = Buffer.from([1, 2, 3, 4]);
    const ask = discoverPacket(xid, Buffer.from([2, 0, 0, 0, 0, 1]));
    expect([ask[0], ask.readUInt16BE(10), ask.readUInt32BE(236), ask[240], ask[242]]).toEqual([
      1, 0x8000, 0x63825363, 53, 1,
    ]);
    const offer = Buffer.concat([
      ask.subarray(0, 240),
      Buffer.from([53, 1, 2, 54, 4, 198, 51, 100, 1, 255]),
    ]);
    offer[0] = 2;
    offer.writeUInt32BE(0xc6336496, 16); // 198.51.100.150
    expect(offerIn(offer, xid)).toEqual({ offered: '198.51.100.150', server: '198.51.100.1' });
    expect(offerIn(offer, Buffer.from([9, 9, 9, 9]))).toBeNull();
    expect(offerIn(ask, xid)).toBeNull();
  });
});

describe('the installer’s DHCP server', { timeout: 20_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'spx-dhcp-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // Stands in for dnsmasq: notes its arguments, gives one lease, waits.
  const fake = join(dir, 'dnsmasq.sh');
  const args = join(dir, 'args');
  writeFileSync(
    fake,
    `#!/bin/sh
[ "$1" = --version ] && exit 0
printf '%s\\n' "$@" > '${args}'
[ -n "$FAIL_DHCP" ] && { echo "dnsmasq: failed to bind DHCP server socket: Permission denied" >&2; exit 2; }
for a in "$@"; do case "$a" in --dhcp-leasefile=*) f=\${a#*=} ;; esac; done
echo "1798000000 bc:24:11:00:00:01 198.51.100.200 * 01:bc:24:11:00:00:01" > "$f"
exec sleep 30
`,
  );
  chmodSync(fake, 0o755);
  let answers: string | null = null;
  const make = (binary = fake) =>
    new InstallDhcp(join(dir, 'data'), () => {}, {
      binary,
      cards: () => CARDS,
      probe: async (address, prefix) => {
        expect([address, prefix]).toEqual(['198.51.100.5', 24]);
        if (answers === 'denied') throw new Error('EACCES');
        return answers;
      },
    });
  const until = async (test: () => boolean) => {
    for (let i = 0; i < 100 && !test(); i++) await new Promise((r) => setTimeout(r, 20));
  };

  it('is off until started, and serves the chosen card only', async () => {
    const dhcp = make();
    expect(dhcp.state('a')).toMatchObject({ available: true, running: null, leases: [] });
    await expect(dhcp.start('a', { ...SETTINGS, from: '192.0.2.200' })).rejects.toThrow('input');
    await dhcp.start('a', { ...SETTINGS, gateway: '198.51.100.1' });
    await until(() => dhcp.state('a').leases.length > 0);
    expect(readFileSync(args, 'utf8').split('\n')).toEqual([
      '--keep-in-foreground',
      '--conf-file=/dev/null',
      '--pid-file',
      '--log-facility=-',
      '--port=0',
      '--interface=eth1',
      '--bind-interfaces',
      '--dhcp-range=198.51.100.200,198.51.100.229,255.255.255.0,1h',
      '--dhcp-lease-max=64',
      `--dhcp-leasefile=${join(dir, 'data', 'dhcp.leases')}`,
      '--dhcp-option=option:router,198.51.100.1',
      '--dhcp-option=option:dns-server',
      '--log-dhcp',
      '',
    ]);
    expect(dhcp.state('a')).toMatchObject({
      running: { card: 'eth1', from: '198.51.100.200', mine: true },
      leases: [
        {
          mac: 'bc:24:11:00:00:01',
          ip: '198.51.100.200',
          hostname: null,
          expires: new Date(1798000000 * 1000).toISOString(),
        },
      ],
    });
    // Another deployment sees that it runs, not its leases, and cannot start a second one.
    expect(dhcp.state('b')).toMatchObject({ running: { mine: false }, leases: [] });
    await expect(dhcp.start('b', SETTINGS)).rejects.toThrow('busy');
    dhcp.stop('b');
    expect(dhcp.state('a').running).not.toBeNull();
    dhcp.stop('a');
    expect(dhcp.state('a')).toMatchObject({ running: null, error: null });
  });

  it('does not start where another DHCP server answers, or without the rights to ask', async () => {
    const dhcp = make();
    answers = '198.51.100.1';
    await expect(dhcp.start('a', SETTINGS)).rejects.toThrow('dhcpTaken');
    answers = 'denied';
    await expect(dhcp.start('a', SETTINGS)).rejects.toThrow('dhcpRights');
    answers = null;
    expect(dhcp.state('a').running).toBeNull();
  });

  it('is not offered in a container that Docker keeps out of the network', async () => {
    const dhcp = new InstallDhcp(join(dir, 'closed'), () => {}, {
      ...{ binary: fake, cards: () => CARDS, closedIn: () => true, port: 9443 },
    });
    expect(dhcp.state('a')).toMatchObject({ available: false, closedIn: true, port: 9443 });
    await expect(dhcp.start('a', SETTINGS)).rejects.toThrow('dhcpRights');
  });

  it('says why dnsmasq stopped, and when it is missing', async () => {
    const dhcp = make();
    process.env.FAIL_DHCP = '1';
    try {
      await dhcp.start('a', SETTINGS);
      await until(() => dhcp.state('a').running === null);
      expect(dhcp.state('a').error).toBe('failed to bind DHCP server socket: Permission denied');
    } finally {
      delete process.env.FAIL_DHCP;
    }
    const none = make(join(dir, 'none'));
    expect(none.state('a').available).toBe(false);
    await expect(none.start('a', SETTINGS)).rejects.toThrow('noDhcp');
  });
});

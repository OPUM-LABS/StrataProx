// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import type { DhcpCard, DhcpSettings, DhcpState } from '../src/lib/serviceTypes.ts';
import { checkSettings, LEASE_MAX, maskOf, subnetOf, toIp } from '../src/lib/dhcpRange.ts';
import { ServiceError } from './servers.ts';
import { dockerGateway } from './settings.ts';

/**
 * An optional DHCP server for the installer (PLAN.md v2.0 item 6), off until a deployment starts
 * it: dnsmasq, started by the service, answers on one network card only (`--interface` with
 * `--bind-interfaces`), so a container with a card in the LAN and one in the install network
 * never answers in the LAN. Before it starts, a DHCP request on that card's network checks that
 * no other DHCP server answers there. It stops when its deployment ends or the service stops.
 */

const BINARY = 'dnsmasq';
/**
 * How long another DHCP server has to answer. dnsmasq (OpenWrt, Pi-hole, libvirt …) pings an
 * address for 3 seconds before it offers it, longer when several ask at once.
 */
export const PROBE_MS = 8000;
/** Then it asks once more, in case the first request was lost. */
const PROBE_AGAIN_MS = 3500;

/** Whether a process may be a DHCP server, by its `/proc/self/status`: ports, broadcasts, ARP. */
export function mayServeDhcp(status: string): boolean {
  const has = BigInt(`0x${/^CapEff:\s*([0-9a-f]+)/m.exec(status)?.[1] ?? '0'}`);
  // CAP_NET_BIND_SERVICE, CAP_NET_ADMIN, CAP_NET_RAW
  return [10n, 12n, 13n].every((bit) => (has >> bit) & 1n);
}

/** In a container without the network and the rights for it (compose.host.yaml, compose.macvlan.yaml). */
function closedIn(): boolean {
  if (dockerGateway() === null) return false;
  try {
    return !mayServeDhcp(readFileSync('/proc/self/status', 'utf8'));
  } catch {
    return false;
  }
}

/** Docker's own networks, which a container on the network of the host sees too. */
const DOCKERS = /^(docker\d+|docker_gwbridge|br-[0-9a-f]{12}|veth.*)$/;

/** The cards with an IPv4 address, and which one carries the default route. */
export function cardsOf(found: ReturnType<typeof networkInterfaces>, routes: string): DhcpCard[] {
  // /proc/net/route: Iface Destination Gateway …; the default route has destination 00000000.
  const withDefault = new Set(
    routes
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((f) => f[1] === '00000000')
      .map((f) => f[0]),
  );
  return Object.entries(found)
    .map(([name, addrs]) => ({
      name,
      addresses: (addrs ?? [])
        .filter((a) => a.family === 'IPv4' && !a.internal)
        .map((a) => ({ address: a.address, prefix: Number(a.cidr?.split('/')[1] ?? 24) })),
      defaultRoute: withDefault.has(name),
    }))
    .filter((c) => c.addresses.length > 0 && !DOCKERS.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

/** A DHCPDISCOVER from a made-up client, asking for an answer as broadcast. */
export function discoverPacket(xid: Buffer, mac: Buffer): Buffer {
  const p = Buffer.alloc(244);
  p[0] = 1; // BOOTREQUEST
  p[1] = 1; // Ethernet
  p[2] = 6;
  xid.copy(p, 4);
  p.writeUInt16BE(0x8000, 10); // broadcast
  mac.copy(p, 28);
  p.writeUInt32BE(0x63825363, 236); // magic cookie
  Buffer.from([53, 1, 1, 255]).copy(p, 240);
  return p;
}

/** The address offered and the server that offered it, from a DHCPOFFER to `xid`. */
export function offerIn(msg: Buffer, xid: Buffer): { offered: string; server: string } | null {
  if (msg.length < 240 || msg[0] !== 2 || !msg.subarray(4, 8).equals(xid)) return null;
  let server = '';
  for (let i = 240; i < msg.length && msg[i] !== 255;) {
    if (msg[i] === 0) {
      i++;
      continue;
    }
    const len = msg[i + 1] ?? 0;
    if (msg[i] === 54 && len === 4) server = toIp(msg.readUInt32BE(i + 2));
    i += 2 + len;
  }
  return { offered: toIp(msg.readUInt32BE(16)), server };
}

/**
 * Asks on the network of `address`/`prefix` whether a DHCP server answers: the request goes to
 * the network's broadcast address, so it leaves by that card and not by the default route.
 */
export function probeDhcp(address: string, prefix: number): Promise<string | null> {
  const { broadcast } = subnetOf(address, prefix);
  const xid = randomBytes(4);
  // A locally administered address, so no real machine is meant.
  const mac = Buffer.concat([Buffer.from([0x02]), randomBytes(5)]);
  return new Promise((resolve, reject) => {
    const socket = createSocket({ type: 'udp4', reuseAddr: true });
    const done = (result: string | null, error?: Error) => {
      clearTimeout(timer);
      clearTimeout(again);
      socket.close();
      if (error) reject(error);
      else resolve(result);
    };
    const ask = () => socket.send(discoverPacket(xid, mac), 67, toIp(broadcast));
    const timer = setTimeout(() => done(null), PROBE_MS);
    const again = setTimeout(ask, PROBE_AGAIN_MS);
    socket.on('error', (e) => done(null, e));
    socket.on('message', (msg, from) => {
      const offer = offerIn(msg, xid);
      if (offer) done(offer.server || from.address);
    });
    socket.bind(68, () => {
      socket.setBroadcast(true);
      ask();
    });
  });
}

export interface DhcpOptions {
  binary?: string;
  /** Where StrataProx answers, for the installer. */
  port?: number;
  /** Whether Docker keeps it from the install network. */
  closedIn?: () => boolean;
  cards?: () => DhcpCard[];
  probe?: (address: string, prefix: number) => Promise<string | null>;
}

export class InstallDhcp {
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly binary: string;
  private readonly port: number;
  private readonly closedIn: () => boolean;
  private readonly cards: () => DhcpCard[];
  private readonly probe: (address: string, prefix: number) => Promise<string | null>;
  private child: ChildProcess | null = null;
  private running: (DhcpSettings & { owner: string; at: string }) | null = null;
  private error: string | null = null;
  private starting = false;

  constructor(dir: string, log: (line: string) => void, options: DhcpOptions = {}) {
    this.dir = dir;
    this.log = log;
    this.binary = options.binary ?? BINARY;
    this.port = options.port ?? 8443;
    this.closedIn = options.closedIn ?? closedIn;
    this.cards =
      options.cards ??
      (() => {
        let routes = '';
        try {
          routes = readFileSync('/proc/net/route', 'utf8');
        } catch {
          // Not Linux: no default route to tell.
        }
        return cardsOf(networkInterfaces(), routes);
      });
    this.probe = options.probe ?? probeDhcp;
  }

  private leaseFile() {
    return join(this.dir, 'dhcp.leases');
  }

  private available(): boolean {
    return (
      !this.closedIn() &&
      spawnSync(this.binary, ['--version'], { stdio: 'ignore', timeout: 10_000 }).error ===
        undefined
    );
  }

  /** As the deployment `owner` sees it: its own server with the leases, or that the card is used. */
  state(owner: string): DhcpState {
    const mine = this.running?.owner === owner;
    let leases: DhcpState['leases'] = [];
    if (mine) {
      try {
        // dnsmasq: expiry, MAC, address, host name, client id.
        leases = readFileSync(this.leaseFile(), 'utf8')
          .split('\n')
          .map((l) => l.split(' '))
          .filter((f) => f.length >= 4)
          .map(([expires, mac, ip, host]) => ({
            mac: mac!,
            ip: ip!,
            hostname: host === '*' ? null : host!,
            expires: new Date(Number(expires) * 1000).toISOString(),
          }));
      } catch {
        // None yet.
      }
    }
    return {
      available: this.available(),
      closedIn: this.closedIn(),
      port: this.port,
      cards: this.cards(),
      running: this.running && {
        card: this.running.card,
        from: this.running.from,
        to: this.running.to,
        gateway: this.running.gateway,
        dns: this.running.dns,
        at: this.running.at,
        mine,
      },
      leases,
      error: mine || !this.running ? this.error : null,
    };
  }

  async start(owner: string, s: DhcpSettings): Promise<void> {
    if (this.running || this.starting) throw new ServiceError('busy');
    if (this.closedIn()) throw new ServiceError('dhcpRights');
    if (!this.available()) throw new ServiceError('noDhcp');
    const cards = this.cards();
    if (checkSettings(cards, s)) throw new ServiceError('input');
    const own = cards.find((c) => c.name === s.card)!.addresses[0]!;
    this.starting = true;
    try {
      let other: string | null;
      try {
        other = await this.probe(own.address, own.prefix);
      } catch (e) {
        this.log(`DHCP check failed: ${(e as Error).message}`);
        throw new ServiceError('dhcpRights');
      }
      if (other) {
        this.log(`DHCP not started: ${other} answers on ${s.card} already`);
        throw new ServiceError('dhcpTaken');
      }
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      rmSync(this.leaseFile(), { force: true });
      const args = [
        '--keep-in-foreground',
        '--conf-file=/dev/null',
        '--pid-file',
        '--log-facility=-',
        // No DNS: only DHCP.
        '--port=0',
        `--interface=${s.card}`,
        '--bind-interfaces',
        `--dhcp-range=${s.from},${s.to},${maskOf(own.prefix)},1h`,
        `--dhcp-lease-max=${LEASE_MAX}`,
        `--dhcp-leasefile=${this.leaseFile()}`,
        s.gateway ? `--dhcp-option=option:router,${s.gateway}` : '--dhcp-option=option:router',
        s.dns ? `--dhcp-option=option:dns-server,${s.dns}` : '--dhcp-option=option:dns-server',
        '--log-dhcp',
      ];
      this.error = null;
      const child = spawn(this.binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let said = '';
      child.stderr!.on('data', (c: Buffer) => {
        said = `${said}${c.toString()}`.slice(-2000);
        for (const line of c.toString().split('\n'))
          if (/DHCPACK|failed|cannot|error/i.test(line)) this.log(`DHCP: ${line.trim()}`);
      });
      const ended = (why: string) => {
        if (this.child !== child) return;
        this.child = null;
        this.running = null;
        this.error = why;
        this.log(`DHCP stopped: ${why}`);
      };
      child.on('error', (e) => ended(e.message));
      child.on('exit', (code, signal) => {
        if (signal !== 'SIGTERM') ended(lastLine(said) || `exit ${code ?? signal}`);
      });
      this.child = child;
      this.running = { ...s, owner, at: new Date().toISOString() };
      this.log(`DHCP started on ${s.card}: ${s.from} to ${s.to}`);
    } finally {
      this.starting = false;
    }
  }

  /** Since when it runs for `owner`, and on which card; asked often, so nothing else is looked up. */
  since(owner: string): { card: string; at: string } | null {
    const r = this.running;
    return r?.owner === owner ? { card: r.card, at: r.at } : null;
  }

  /** Stops the server of `owner`; nothing when another deployment runs it. */
  stop(owner: string) {
    if (this.running?.owner !== owner) return;
    const child = this.child;
    this.child = null;
    this.running = null;
    this.error = null;
    child?.kill('SIGTERM');
    rmSync(this.leaseFile(), { force: true });
    this.log('DHCP stopped');
  }

  close() {
    if (this.running) this.stop(this.running.owner);
  }
}

const lastLine = (text: string) =>
  text
    .trim()
    .split('\n')
    .filter((l) => !/^dnsmasq(-dhcp)?\[?\d*\]?: (started|compile|DHCP, IP range)/.test(l))
    .pop()
    ?.replace(/^dnsmasq(-dhcp)?(\[\d+\])?: /, '')
    .slice(0, 300) ?? '';

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectData } from '../model/schema.ts';
import { currentReads, type Inside } from '../model/serverFacts.ts';

/**
 * What runs in the guests, and which of them use which, from what the collector found in them
 * (insideScript.ts). It is a look at one moment: what talks only at night can be missing. Pure.
 */

/** What a program is there for. All but the first two are used by many others. */
export const TRADES = ['part', 'app', 'logins', 'names', 'files', 'mail'] as const;
export type Trade = (typeof TRADES)[number];

/** By the name of its process, or of its service in Windows. The names are those of the makers. */
const PROGRAMS: [RegExp, string, Trade][] = [
  [/^NTDS$/, 'Active Directory', 'logins'],
  [/^slapd$/, 'OpenLDAP', 'logins'],
  [/^(MSSQLSERVER|MSSQL .*)$/, 'SQL Server', 'part'],
  [/^OracleService/, 'Oracle Database', 'part'],
  [/^postgres/, 'PostgreSQL', 'part'],
  [/^mariadbd$|^MariaDB$/, 'MariaDB', 'part'],
  [/^mysqld$|^MySQL\d*$/, 'MySQL', 'part'],
  [/^mongod$|^MongoDB$/, 'MongoDB', 'part'],
  [/^redis-server$/, 'Redis', 'part'],
  [/^valkey-server$/, 'Valkey', 'part'],
  [/^memcached$/, 'Memcached', 'part'],
  [/^influxd$/, 'InfluxDB', 'part'],
  [/^MSExchange/, 'Exchange', 'mail'],
  [/^dovecot$/, 'Dovecot', 'mail'],
  [/^exim4$/, 'Exim', 'mail'],
  [/^rspamd$/, 'Rspamd', 'mail'],
  [/^smbd$/, 'Samba', 'files'],
  [/^DNS$/, 'DNS Server', 'names'],
  [/^named$/, 'BIND', 'names'],
  [/^unbound$/, 'Unbound', 'names'],
  [/^dnsmasq$/, 'dnsmasq', 'names'],
  [/^pihole-FTL$/, 'Pi-hole', 'names'],
  [/^AdGuardHome$/, 'AdGuard Home', 'names'],
  [/^(DHCPServer|dhcpd|kea-dhcp4)$/, 'DHCP', 'app'],
  [/^W3SVC$/, 'IIS', 'app'],
  [/^nginx$/, 'nginx', 'app'],
  [/^(apache2|httpd|Apache2.4)$/, 'Apache', 'app'],
  [/^caddy$/, 'Caddy', 'app'],
  [/^traefik$/, 'Traefik', 'app'],
  [/^haproxy$/, 'HAProxy', 'app'],
  [/^php-fpm/, 'PHP', 'app'],
  [/^Tomcat/, 'Tomcat', 'app'],
  [/^mosquitto$/, 'Mosquitto', 'app'],
  [/^grafana/, 'Grafana', 'app'],
  [/^prometheus$/, 'Prometheus', 'app'],
  [/^zabbix_server$/, 'Zabbix', 'app'],
  [/^asterisk$/, 'Asterisk', 'app'],
  [/^jellyfin$/, 'Jellyfin', 'app'],
  [/^Plex Media/, 'Plex', 'app'],
  [/^minio$/, 'MinIO', 'app'],
  [/^vaultwarden$/, 'Vaultwarden', 'app'],
  [/^cupsd$/, 'CUPS', 'app'],
  [/^openvpn$/, 'OpenVPN', 'app'],
  [/^gitea$/, 'Gitea', 'app'],
  [/^forgejo$/, 'Forgejo', 'app'],
  [/^CertSvc$/, 'AD Certificate Services', 'app'],
  [/^(Tssdis|TermServLicensing)$/, 'Remote Desktop Services', 'app'],
  [/^VeeamBackupSvc$/, 'Veeam', 'app'],
  [/^WsusService$/, 'WSUS', 'app'],
  [/^IAS$/, 'NPS', 'app'],
  [/^ADSync$/, 'Entra Connect', 'app'],
];

/** What usually waits at a port. */
const PORTS: Record<number, [string, Trade]> = {
  ...{ 1433: ['SQL Server', 'part'], 1521: ['Oracle Database', 'part'], 3050: ['Firebird', 'part'] },
  ...{ 3306: ['MySQL / MariaDB', 'part'], 5432: ['PostgreSQL', 'part'], 5672: ['RabbitMQ', 'part'] },
  ...{ 6379: ['Redis', 'part'], 9092: ['Kafka', 'part'], 9200: ['Elasticsearch', 'part'] },
  ...{ 11211: ['Memcached', 'part'], 27017: ['MongoDB', 'part'] },
  ...{ 88: ['Kerberos', 'logins'], 389: ['LDAP', 'logins'], 636: ['LDAP', 'logins'], 3268: ['LDAP', 'logins'] },
  ...{ 53: ['DNS', 'names'], 445: ['SMB', 'files'], 2049: ['NFS', 'files'] },
  ...{ 25: ['SMTP', 'mail'], 465: ['SMTP', 'mail'], 587: ['SMTP', 'mail'], 143: ['IMAP', 'mail'], 993: ['IMAP', 'mail'] },
  ...{ 80: ['HTTP', 'app'], 443: ['HTTPS', 'app'] },
}; // prettier-ignore

/** Signing in to a domain uses these, and high ones that change. */
const LOGIN_PORTS = new Set([88, 389, 445, 464, 636, 3268, 3269]);

/** Looking after machines, backups and monitoring: that somebody does it makes no service. */
const CARE = new Set([22, 111, 123, 135, 139, 161, 162, 514, 902, 1514, 1515, 3389, 5044, 5666, 5985, 5986, 6556, 8006, 8007, 8530, 8531, 9090, 9100, 9104, 9182, 9187, 10050, 10051]); // prettier-ignore

/** The newest look into each guest. */
export function insidesOf(servers: ProjectData['servers']): Map<number, Inside> {
  const out = new Map<number, Inside>();
  for (const f of Object.values(currentReads(servers)).sort(
    (a, b) => (Date.parse(a.collectedAt) || 0) - (Date.parse(b.collectedAt) || 0),
  ))
    for (const i of f.insides ?? []) out.set(i.id, i);
  return out;
}

export interface Program {
  name: string;
  trade: Trade;
}

/** What runs in it. By its ports only where no process is known: a VM with Linux tells none. */
export function programsIn(inside: Inside): Program[] {
  const out = new Map<string, Program>();
  for (const p of inside.programs) {
    const known = PROGRAMS.find(([r]) => r.test(p));
    if (known) out.set(known[1], { name: known[1], trade: known[2] });
  }
  if (inside.programs.length === 0)
    for (const port of inside.ports) {
      // Every Windows has shared folders.
      const known = PORTS[port];
      if (known && port !== 445) out.set(known[0], { name: known[0], trade: known[1] });
    }
  return [...out.values()].sort((a, b) => TRADES.indexOf(a.trade) - TRADES.indexOf(b.trade));
}

/** One guest uses another. */
export interface Link {
  from: number;
  to: number;
  /** What it uses there, such as PostgreSQL; '' = not known, only the port. */
  what: string;
  port: number;
  trade: Trade;
}

type Known = Pick<ProjectData, 'servers' | 'guests'>;

/** Whose address it is; one that two guests have, as inside of Docker, tells nothing. */
function addresses(insides: Map<number, Inside>, guests: ProjectData['guests']) {
  const of = new Map<string, number | null>();
  const add = (ip: string | undefined, id: number) => {
    if (ip) of.set(ip, of.has(ip) && of.get(ip) !== id ? null : id);
  };
  for (const i of insides.values()) i.own.forEach((ip) => add(ip, i.id));
  for (const g of guests)
    // What a guest says itself counts more than what was planned for it.
    if (!insides.get(g.id)?.own.length)
      [g.address, ...g.nets.map((n) => n.address)].forEach((a) => {
        const ip = a.split('/')[0];
        if (ip && !of.has(ip)) add(ip, g.id);
      });
  return of;
}

/** Which guests use which, each pair and purpose once. */
export function guestLinks({ servers, guests }: Known): Link[] {
  const insides = insidesOf(servers);
  const of = addresses(insides, guests);
  const out = new Map<string, Link>();
  const add = (from: number | null | undefined, to: number | null | undefined, port: number) => {
    if (!from || !to || from === to || CARE.has(port)) return;
    const there = insides.get(to);
    const runs = there ? programsIn(there) : [];
    const logins = runs.find((p) => p.trade === 'logins');
    // Signing in uses many ports of a domain controller.
    const usual: readonly [string, Trade] | undefined =
      logins && (LOGIN_PORTS.has(port) || port > 32767)
        ? [logins.name, 'logins' as const]
        : PORTS[port];
    const database = runs.find((p) => p.trade === 'part');
    const [what, trade] = usual
      ? // A process says more than a port: MariaDB, not “MySQL / MariaDB”.
        [runs.find((p) => p.trade === usual[1])?.name ?? usual[0]!, usual[1] as Trade]
      : database && port > 32767
        ? [database.name, 'part' as const]
        : port < 32768
          ? ['', 'app' as const]
          : ['', null];
    if (!trade) return;
    const key = `${from} ${to} ${trade}`;
    if (!out.has(key)) out.set(key, { from, to, what, port, trade });
  };
  const split = (peer: string) => {
    const at = peer.lastIndexOf(':');
    return [of.get(peer.slice(0, at)), Number(peer.slice(at + 1))] as const;
  };
  for (const i of insides.values()) {
    for (const [to, port] of i.to.map(split)) add(i.id, to, port);
    for (const [from, port] of i.from.map(split)) add(from, i.id, port);
  }
  return [...out.values()].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Used by so many that it is a service of its own, or it looks after many itself. */
const MANY = 3;

/** The links that bind guests into one service, and the guests that serve several. */
export function ties(links: readonly Link[], stemOf: (id: number) => string) {
  const count = (list: readonly Link[], key: 'from' | 'to') => {
    const m = new Map<number, Set<number>>();
    for (const l of list) {
      const other = l[key === 'to' ? 'from' : 'to'];
      m.set(l[key], (m.get(l[key]) ?? new Set()).add(other));
    }
    return m;
  };
  const close = links.filter((l) => l.trade === 'part' || l.trade === 'app');
  // Such as monitoring, or a proxy before all websites.
  const hubs = new Set(
    [...count(close.filter((l) => l.trade === 'app'), 'from')].flatMap(([id, to]) => to.size > MANY ? [id] : []), // prettier-ignore
  );
  const inner = close.filter((l) => l.trade === 'part' || !hubs.has(l.from));
  const shared = new Set<number>();
  for (const [id, users] of count(inner, 'to')) {
    const names = new Set([...users].map(stemOf).filter(Boolean));
    if (users.size > MANY || names.size > 1) shared.add(id);
  }
  return { shared, bound: inner.filter((l) => !shared.has(l.to)) };
}

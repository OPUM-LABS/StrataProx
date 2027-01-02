// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { upsForServers } from '../model/ups.ts';
import { MESSAGES, type Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { hearsUps } from './serverHealth.ts';
import { SHUTDOWN_MIN } from './power.ts';

/**
 * Sets up a UPS on servers that already run (PLAN.md v1.47), by USB or over the network, and
 * repairs what goes wrong. The commands are only shown. Each block runs in a shell of its own,
 * so it can stop without closing the user's; it does nothing on the wrong server, and passwords
 * are made on the server. No `!` before a letter: an interactive bash would replace it.
 */

/** `device`: plugged into a NAS or another computer that runs a NUT server (v1.48). */
export type UpsConnection = 'usb' | 'network' | 'device';
/** `station`: a power station such as the EcoFlow River 3 Plus. */
export type UpsKind = 'ups' | 'station';

/** Name of the UPS and login that a NAS gives NUT clients; `other` has none of its own. */
export const UPS_DEVICES = {
  synology: { name: 'ups', user: 'monuser', password: 'secret' },
  qnap: { name: 'qnapups', user: 'admin', password: '123456' },
  other: null,
} as const;
export type UpsDevice = keyof typeof UPS_DEVICES;

export interface UpsServer {
  host: string;
  ip: string;
  /** Hears from a UPS that answers; null = not read. */
  works: boolean | null;
  /** UPSs plugged in by USB. */
  usb: string[];
  /** apcupsd runs, which keeps NUT from the same UPS. */
  apcupsd: boolean;
}

export interface UpsChoice {
  connection: UpsConnection;
  kind: UpsKind;
  /** Name in NUT. */
  name: string;
  /** The server with the USB cable. */
  at: string;
  /** Servers that get their power from the UPS. */
  on: string[];
  /** Address of the UPS's network card or of the device; '' = not given. */
  address: string;
  device: UpsDevice;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,30}$/;
export const validUpsName = (name: string) => NAME.test(name);
const STATION = /ecoflow/i;
/** Battery level in percent at which the servers shut down. */
const LOW = { ups: 20, station: 40 } as const;

/** The servers as read, or as planned. */
export function upsServers(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Readonly<Record<string, ServerFacts>>,
): UpsServer[] {
  return allNodes(config).map((n) => {
    const read = servers[String(n.index)];
    const ups = read?.ups;
    // A name from a file ends up in commands.
    const short = read?.host.split('.')[0] ?? '';
    return {
      host: /^[A-Za-z0-9-]+$/.test(short) ? short : n.hostname,
      ip: roleIp(plan, 'management', n) ?? '',
      works: ups ? hearsUps(ups) : null,
      usb: ups?.usb ?? [],
      apcupsd: ups?.monitors.some((m) => m.name === 'apcupsd') ?? false,
    };
  });
}

/** What the read servers suggest; the user can change all of it. */
export function suggestedChoice(
  config: ProjectConfig,
  servers: readonly UpsServer[],
  facts: readonly ServerFacts[],
): UpsChoice {
  const at =
    servers.find((s) => s.usb.length > 0 && s.works) ??
    servers.find((s) => s.usb.length > 0) ??
    servers[0]!;
  const known = facts
    .find((f) => f.host.split('.')[0] === at.host)
    ?.ups?.monitors.map((m) => /^(.+)@(localhost|127\.0\.0\.1)(:\d+)?$/.exec(m.name)?.[1] ?? '')
    .find(validUpsName);
  const station = at.usb.some((u) => STATION.test(u));
  return {
    connection:
      at.usb.length > 0 ? 'usb' : config.power.ups === 'none' ? 'usb' : config.power.connection,
    kind: station ? 'station' : 'ups',
    name: known ?? (station ? 'ecoflow' : 'ups1'),
    at: at.host,
    on: servers.map((s) => s.host),
    address: upsForServers(config)[0]?.units[0]?.address ?? '',
    device: 'synology',
  };
}

type Texts = Messages['ups']['shell'];

/** Runs `lines` only on one of these servers. */
const only = (hosts: string[], t: Texts, lines: string[]): string =>
  [
    '(',
    `case "$(hostname -s)" in ${hosts.join('|')}) ;; *) echo "${t.wrongServer(hosts.join(', '))}"; exit 1 ;; esac`,
    ...lines,
    ')',
  ].join('\n');

const BACKUP = '[ -d /etc/nut ] && cp -a /etc/nut "/root/nut-$(date +%F-%H%M%S)"';
const RIGHTS = [
  'chown root:nut /etc/nut/*.conf /etc/nut/upsd.users',
  'chmod 640 /etc/nut/*.conf /etc/nut/upsd.users',
];
const STOP_APCUPSD = 'systemctl disable --now apcupsd';
const file = (path: string, lines: string[], end = 'END') => [
  `cat > ${path} <<${end}`,
  ...lines,
  end,
];
const upsmon = (monitor: string) => [
  monitor,
  'MINSUPPLIES 1',
  'SHUTDOWNCMD "/sbin/shutdown -h now"',
];

export interface UpsBlock {
  id: 'setup' | 'others' | 'network' | 'device';
  /** Where to run it. */
  on: string[];
  code: string;
  /** This works already on the servers as read. */
  done: boolean;
}

/** The blocks that set the UPS up, in this order. */
export function upsBlocks(
  choice: UpsChoice,
  servers: readonly UpsServer[],
  locale: Locale,
): UpsBlock[] {
  const t = MESSAGES[locale].ups.shell;
  const { name, kind } = choice;
  const low = [
    '  ignorelb',
    `  override.battery.charge.low = ${LOW[kind]}`,
    // The runtime a power station tells is not reliable.
    `  override.battery.runtime.low = ${kind === 'station' ? -1 : SHUTDOWN_MIN * 60}`,
  ];
  const fresh = [`grep -qs '^\\[' /etc/nut/ups.conf && { echo "${t.exists}"; exit 1; }`, BACKUP];
  const on = servers.filter((s) => choice.on.includes(s.host));

  if (choice.connection === 'device') {
    const all = on.length > 0 ? on : [...servers];
    const hosts = all.map((s) => s.host);
    const known = UPS_DEVICES[choice.device];
    const ask = (question: string, name: string, value = '', hide = '') => [
      `read -r${hide}p "${question}${value && ` [${value}]`}: " ${name} </dev/tty${hide && '; echo'}`,
      ...(value ? [`${name}=\${${name}:-${value}}`] : []),
    ];
    return [
      {
        id: 'device',
        on: hosts,
        done: all.every((s) => s.works === true && !s.apcupsd),
        code: only(hosts, t, [
          `grep -qs '^\\[' /etc/nut/ups.conf && { echo "${t.exists}"; exit 1; }`,
          ...ask(t.user, 'U', known?.user),
          ...ask(t.password, 'P', known?.password, 's'),
          `[ -n "$U" ] && [ -n "$P" ] || { echo "${t.noLogin}"; exit 1; }`,
          BACKUP,
          ...(all.some((s) => s.apcupsd)
            ? [`systemctl is-active --quiet apcupsd && ${STOP_APCUPSD}`]
            : []),
          'apt-get install -y nut-client </dev/null || exit 1',
          "echo 'MODE=netclient' > /etc/nut/nut.conf",
          ...file(
            '/etc/nut/upsmon.conf',
            upsmon(`MONITOR ${name}@${choice.address || '<DEVICE-IP>'} 1 $U "$P" secondary`),
          ),
          'chown root:nut /etc/nut/upsmon.conf',
          'chmod 640 /etc/nut/upsmon.conf',
          'systemctl enable nut-monitor',
          'systemctl restart nut-monitor',
          'sleep 20',
          `upsc ${name}@${choice.address || '<DEVICE-IP>'} ups.status`,
          "journalctl -u nut-monitor --since '30 seconds ago' --no-pager -o cat | grep -E 'ERR|failed'",
        ]),
      },
    ];
  }

  if (choice.connection === 'network') {
    const all = on.length > 0 ? on : [...servers];
    const hosts = all.map((s) => s.host);
    const apc = all.filter((s) => s.apcupsd).map((s) => s.host);
    return [
      {
        id: 'network',
        on: hosts,
        done: false,
        code: only(hosts, t, [
          ...fresh,
          `read -rp "${t.community} " C </dev/tty; C=\${C:-public}`,
          ...(apc.length > 0 ? [`systemctl is-active --quiet apcupsd && ${STOP_APCUPSD}`] : []),
          'apt-get install -y nut nut-snmp </dev/null || exit 1',
          'P=$(openssl rand -hex 16)',
          "echo 'MODE=standalone' > /etc/nut/nut.conf",
          ...file('/etc/nut/ups.conf', [
            `[${name}]`,
            '  driver = snmp-ups',
            `  port = ${choice.address || '<UPS-IP>'}`,
            '  community = "$C"',
            ...low,
          ]),
          "echo 'LISTEN 127.0.0.1 3493' > /etc/nut/upsd.conf",
          ...file('/etc/nut/upsd.users', ['[upsadmin]', '  password = $P', '  upsmon primary']),
          ...file(
            '/etc/nut/upsmon.conf',
            upsmon(`MONITOR ${name}@localhost 1 upsadmin $P primary`),
          ),
          ...RIGHTS,
          'systemctl enable nut-server nut-monitor',
          'systemctl restart nut-driver-enumerator nut-server nut-monitor',
          'sleep 20',
          `upsc ${name}@localhost ups.status`,
        ]),
      },
    ];
  }

  const at = servers.find((s) => s.host === choice.at) ?? servers[0]!;
  const others = on.filter((s) => s.host !== at.host);
  const ip = at.ip || '<SERVER-IP>';
  const setup: UpsBlock = {
    id: 'setup',
    on: [at.host],
    done: at.works === true && !at.apcupsd,
    code: only([at.host], t, [
      ...fresh,
      ...(at.apcupsd ? [STOP_APCUPSD] : []),
      'apt-get install -y nut </dev/null || exit 1',
      ...(kind === 'station'
        ? [
            `echo 'SUBSYSTEM=="usb", ATTR{idVendor}=="3746", ATTR{idProduct}=="ffff", MODE="0664", GROUP="nut"' > /etc/udev/rules.d/99-ecoflow-ups.rules`,
            'udevadm control --reload',
            'udevadm trigger --subsystem-match=usb --attr-match=idVendor=3746',
          ]
        : []),
      'P=$(openssl rand -hex 16)',
      `echo 'MODE=netserver' > /etc/nut/nut.conf`,
      ...file('/etc/nut/ups.conf', [
        `[${name}]`,
        '  driver = usbhid-ups',
        '  port = auto',
        ...(kind === 'station'
          ? ['  vendorid = 3746', '  productid = ffff', '  subdriver = "CyberPower.*"']
          : []),
        ...low,
      ]),
      "echo 'LISTEN 127.0.0.1 3493' > /etc/nut/upsd.conf",
      ...file('/etc/nut/upsd.users', ['[upsadmin]', '  password = $P', '  upsmon primary']),
      ...file('/etc/nut/upsmon.conf', upsmon(`MONITOR ${name}@localhost 1 upsadmin $P primary`)),
      ...RIGHTS,
      'systemctl enable nut-server nut-monitor',
      'systemctl restart nut-driver-enumerator nut-server nut-monitor',
      'sleep 20',
      `upsc ${name}@localhost ups.status`,
    ]),
  };
  if (others.length === 0) return [setup];

  // One login for all of them. A second run takes the password that is there.
  const remote = (s: UpsServer) => [
    `ssh root@${s.ip || `<IP-${s.host}>`} bash -s <<REMOTE`,
    `[ "\\$(hostname -s)" = ${s.host} ] || { echo "${t.wrongServer(s.host)}"; exit 1; }`,
    BACKUP.replaceAll('$', '\\$'),
    ...(s.apcupsd ? [STOP_APCUPSD] : []),
    'apt-get install -y nut-client </dev/null || exit 1',
    "echo 'MODE=netclient' > /etc/nut/nut.conf",
    ...file('/etc/nut/upsmon.conf', upsmon(`MONITOR ${name}@${ip} 1 upsclient $P secondary`)),
    'chown root:nut /etc/nut/upsmon.conf',
    'chmod 640 /etc/nut/upsmon.conf',
    'systemctl enable nut-monitor',
    'systemctl restart nut-monitor',
    'REMOTE',
  ];
  return [
    setup,
    {
      id: 'others',
      on: [at.host],
      done: others.every((s) => s.works === true && !s.apcupsd),
      code: only([at.host], t, [
        `grep -qs '^\\[${name}\\]' /etc/nut/ups.conf || { echo "${t.missing(name)}"; exit 1; }`,
        BACKUP,
        // Cut off at the end, the servers that are still shutting down would lose power.
        "sed -i 's/^[[:space:]]*POWERDOWNFLAG/# &/' /etc/nut/upsmon.conf",
        "sed -i 's/^MODE=standalone/MODE=netserver/' /etc/nut/nut.conf",
        "grep -qsE '^[[:space:]]*LISTEN[[:space:]]+(0\\.0\\.0\\.0|\\*|127\\.0\\.0\\.1)' /etc/nut/upsd.conf || echo 'LISTEN 127.0.0.1 3493' >> /etc/nut/upsd.conf",
        `grep -qsE '^[[:space:]]*LISTEN[[:space:]]+(0\\.0\\.0\\.0|\\*|${ip.replaceAll('.', '\\.')})' /etc/nut/upsd.conf || echo 'LISTEN ${ip} 3493' >> /etc/nut/upsd.conf`,
        `P=$(awk '/^\\[/ {on = ($1 == "[upsclient]")} on && $1 == "password" {print $3}' /etc/nut/upsd.users)`,
        'if [ -z "$P" ]; then',
        '  P=$(openssl rand -hex 16)',
        `  printf '\\n[upsclient]\\n  password = %s\\n  upsmon secondary\\n' "$P" >> /etc/nut/upsd.users`,
        'fi',
        'systemctl restart nut-server nut-monitor',
        ...others.flatMap(remote),
        'sleep 20',
        `upsc -c ${name}@localhost 2>/dev/null`,
      ]),
    },
  ];
}

export const UPS_TROUBLES = [
  'twice',
  'denied',
  'rights',
  'empty',
  'silent',
  'refused',
  'apcupsd',
  'old',
] as const;
export type UpsTrouble = (typeof UPS_TROUBLES)[number];

/** What can go wrong with each kind of connection. */
export const TROUBLES_OF: Record<UpsConnection, readonly UpsTrouble[]> = {
  usb: ['twice', 'denied', 'rights', 'empty', 'apcupsd', 'old'],
  network: ['twice', 'denied', 'empty', 'apcupsd'],
  device: ['silent', 'refused', 'apcupsd'],
};

/** Where the UPS is asked. */
const askedAt = (c: UpsChoice) =>
  `${c.name}@${c.connection === 'device' ? c.address || '<DEVICE-IP>' : 'localhost'}`;

/** Shows how NUT is set up, without its passwords. */
export function checkCommands(choice: UpsChoice): string {
  const { name } = choice;
  if (choice.connection === 'device')
    return [
      'systemctl is-active nut-monitor',
      `upsc ${askedAt(choice)} ups.status`,
      `awk '$1 == "MONITOR" {print $1, $2, $3, $4, "***", $NF}' /etc/nut/upsmon.conf`,
      'journalctl -u nut-monitor -n 20 --no-pager -o cat',
    ].join('\n');
  return [
    `systemctl is-active nut-server nut-monitor nut-driver@${name}`,
    `upsc ${name}@localhost 2>/dev/null | grep -E '^(ups.status|battery.charge|battery.charge.low|battery.runtime):'`,
    `upsc -c ${name}@localhost 2>/dev/null`,
    // A password in quotes can hold spaces.
    `awk '$1 == "MONITOR" {print $1, $2, $3, $4, "***", $NF}' /etc/nut/upsmon.conf`,
    "grep -E '^[[:space:]]*(LISTEN|MODE)' /etc/nut/upsd.conf /etc/nut/nut.conf",
    "systemctl list-units --all --plain --no-legend 'nut-driver@*'",
    `journalctl -u nut-monitor -u nut-server -u 'nut-driver@*' -n 30 --no-pager -o cat`,
  ].join('\n');
}

/** The repair of each problem; '' = it is not repaired with a command. */
export function repairCommands(
  choice: UpsChoice,
  servers: readonly UpsServer[],
  locale: Locale,
): Record<UpsTrouble, string> {
  const t = MESSAGES[locale].ups.shell;
  const { name } = choice;
  const here =
    choice.connection === 'usb'
      ? [choice.at]
      : choice.on.length > 0
        ? choice.on
        : servers.map((s) => s.host);
  const driver = `nut-driver@${name}`;
  return {
    twice: only(here, t, [
      // NUT names the second one by the checksum of the name.
      `D=nut-driver@MD5_$(echo ${name} | md5sum | cut -d' ' -f1)`,
      `systemctl unmask ${driver}`,
      'systemctl disable --now "$D"',
      'systemctl reset-failed "$D"',
      `systemctl enable ${driver}`,
      `systemctl restart ${driver}`,
      'sleep 20',
      `upsc ${name}@localhost ups.status`,
    ]),
    denied: only(here, t, [
      `U=$(awk '$1 == "MONITOR" && $2 ~ /^${name}@(localhost|127\\.0\\.0\\.1)/ {print $4; exit}' /etc/nut/upsmon.conf)`,
      `grep -qsF "[$U]" /etc/nut/upsd.users || { echo "${t.noUser}"; exit 1; }`,
      BACKUP,
      'P=$(openssl rand -hex 16)',
      'T=$(mktemp)',
      // The new password goes below the name; the old one is dropped.
      `awk -v u="[$U]" -v p="$P" '/^[[:space:]]*\\[/ {on = ($1 == u); print; if (on) print "  password = " p; next} on && $1 ~ /^password/ {next} {print}' /etc/nut/upsd.users > "$T" && cat "$T" > /etc/nut/upsd.users`,
      `awk -v p="$P" '$1 == "MONITOR" && $2 ~ /^${name}@(localhost|127\\.0\\.0\\.1)/ {print $1, $2, $3, $4, p, $NF; next} {print}' /etc/nut/upsmon.conf > "$T" && cat "$T" > /etc/nut/upsmon.conf`,
      'rm -f "$T"',
      'systemctl restart nut-server nut-monitor',
      'sleep 20',
      `upsc -c ${name}@localhost 2>/dev/null`,
    ]),
    rights: only(here, t, [
      'udevadm control --reload',
      'udevadm trigger --subsystem-match=usb',
      'sleep 2',
      `systemctl reset-failed ${driver}`,
      `systemctl restart ${driver}`,
      'sleep 20',
      `upsc ${name}@localhost ups.status`,
    ]),
    empty: only(here, t, [
      'systemctl enable nut-server nut-monitor',
      'systemctl restart nut-server nut-monitor',
      'sleep 20',
      `upsc -c ${name}@localhost 2>/dev/null`,
      'ss -tnl | grep 3493',
    ]),
    silent: `timeout 3 bash -c '</dev/tcp/${choice.address || '<DEVICE-IP>'}/3493' && echo "${t.open}" || echo "${t.closed}"`,
    refused: '',
    apcupsd: STOP_APCUPSD,
    old: 'nut-scanner -U',
  };
}

/** Prints the state every 5 seconds until Ctrl+C. */
export const watchCommand = (choice: UpsChoice) =>
  `while sleep 5; do date +%T; upsc ${askedAt(choice)} 2>/dev/null | grep -E '^(ups.status|battery.charge|battery.charge.low|battery.runtime):'; done`;

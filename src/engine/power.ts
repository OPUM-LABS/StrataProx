import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isTwoSites, serversAt, siteName } from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, type NodeInfo } from './networkRenderer.ts';

/**
 * The UPS plan: how many, how big, and how the servers shut down before the battery is empty,
 * with Network UPS Tools (NUT). Pure.
 */

/** Minutes the servers need to stop the guests and shut down; they start with this much left. */
export const SHUTDOWN_MIN = 10;
/** Load a UPS is planned for, and the watts a VA is worth. */
const UPS_FILL = 0.8;
const POWER_FACTOR = 0.9;

export const POWERDOWN_SCRIPT = '/usr/local/sbin/strataprox-powerdown';
const VMS_FILE = '/root/strataprox-vms';
const CTS_FILE = '/root/strataprox-cts';

export interface PowerRoom {
  /** '' with a single room. */
  name: string;
  hosts: NodeInfo[];
  /** Names of its UPSs in NUT. */
  ups: string[];
  /** Watts of everything in the room; null when the servers' are not given. */
  watts: number | null;
  /** Size of each UPS; with two, each can carry the whole room. */
  va: number | null;
}

export interface PowerPlan {
  rooms: PowerRoom[];
  count: number;
}

/** Null when no UPS is planned. */
export function powerPlan(config: ProjectConfig): PowerPlan | null {
  const { ups, serverWatts, otherWatts } = config.power;
  if (ups === 'none') return null;
  const perRoom = ups === 'two' ? 2 : 1;
  const nodes = allNodes(config);
  const sites = isTwoSites(config) ? ([0, 1] as const) : ([null] as const);
  const rooms = sites.map((site): PowerRoom => {
    const here = site === null ? null : new Set(serversAt(config, site));
    const hosts = nodes.filter((n) => here === null || here.has(n.index));
    const watts = serverWatts > 0 ? hosts.length * serverWatts + otherWatts : null;
    const prefix = site === null ? 'ups' : site === 0 ? 'ups-a' : 'ups-b';
    return {
      name: site === null ? '' : siteName(config, site),
      hosts,
      ups: Array.from({ length: perRoom }, (_, i) => `${prefix}${i + 1}`),
      watts,
      va: watts === null ? null : Math.ceil(watts / UPS_FILL / POWER_FACTOR / 100) * 100,
    };
  });
  return { rooms, count: rooms.length * perRoom };
}

/** HA moves guests and Ceph needs its servers: both must be told before all of them go. */
export const needsPlanScript = (config: ProjectConfig): boolean =>
  config.cluster.deployment === 'cluster' && (config.cluster.haRequired || hasCeph(config));

export interface PowerFile {
  name: string;
  code: string;
  download: string;
}

/** The NUT files, one set per room and, with USB, one for the server the UPS is plugged into. */
export function powerFiles(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): PowerFile[] {
  const t = MESSAGES[locale].engine.checklist['power.ups'];
  const power = powerPlan(config);
  if (!power) return [];
  const usb = config.power.connection === 'usb';
  const { rooms } = power;
  const out: PowerFile[] = [];
  const ip = (n: NodeInfo) => roleIp(plan, 'management', n) ?? '<SERVER-IP>';
  const add = (path: string, lines: string[], who = '', tag = '') =>
    out.push({
      name: who ? `${path} (${who})` : path,
      code: lines.join('\n') + '\n',
      download: `${path.split('/').at(-1)!}${tag ? `.${tag}` : ''}`,
    });
  const driver = (name: string, ups: number) => [
    `[${name}]`,
    ...(usb
      ? [
          '  driver = usbhid-ups',
          '  port = auto',
          ...(config.power.ups === 'two' ? [`  serial = <SERIAL-UPS${ups}>`] : []),
        ]
      : ['  driver = snmp-ups', `  port = <IP-${name}>`, '  community = <SNMP-COMMUNITY>']),
    `  # ${t.lowComment(SHUTDOWN_MIN)}`,
    '  ignorelb',
    '  override.battery.charge.low = 20',
    `  override.battery.runtime.low = ${SHUTDOWN_MIN * 60}`,
  ];
  // With HA across two rooms, a server also asks whether the other room still has power.
  const asksOther = rooms.length > 1 && config.cluster.haRequired;

  rooms.forEach((room, r) => {
    const other = rooms[1 - r];
    const tag = room.name && `room-${r === 0 ? 'a' : 'b'}`;
    const where = room.name && t.room(room.name);
    const primary = room.hosts[0]!;
    const others = room.hosts.slice(1);
    const command = needsPlanScript(config) ? POWERDOWN_SCRIPT : '/sbin/shutdown -h now';
    const monitor = (at: string, role: 'primary' | 'secondary') => [
      ...room.ups.map((u) => `MONITOR ${u}@${at} 1 upsmon-${role} <NUT-PASSWORD> ${role}`),
      'MINSUPPLIES 1',
      `SHUTDOWNCMD "${command}"`,
    ];
    const user = (role: 'primary' | 'secondary') => [
      `[upsmon-${role}]`,
      '  password = <NUT-PASSWORD>',
      `  upsmon ${role}`,
    ];
    const on = usb ? primary.hostname : where;
    const suffix = usb ? primary.hostname : tag;
    add('/etc/nut/nut.conf', [`MODE=${usb ? 'netserver' : 'standalone'}`], on, suffix);
    add(
      '/etc/nut/ups.conf',
      [...room.ups, ...(!usb && asksOther && other ? other.ups : [])].flatMap((u, i) =>
        driver(u, (i % 2) + 1),
      ),
      on,
      suffix,
    );
    if (usb)
      add(
        '/etc/nut/upsd.conf',
        ['LISTEN 127.0.0.1 3493', `LISTEN ${ip(primary)} 3493`],
        on,
        suffix,
      );
    add('/etc/nut/upsd.users', [...user('primary'), ...(usb ? user('secondary') : [])], on, suffix);
    add('/etc/nut/upsmon.conf', monitor('localhost', 'primary'), on, suffix);
    if (usb && others.length) {
      const names = others.map((n) => n.hostname).join(', ');
      add('/etc/nut/nut.conf', ['MODE=netclient'], names, `${tag || 'other'}-clients`);
      add(
        '/etc/nut/upsmon.conf',
        monitor(ip(primary), 'secondary'),
        names,
        `${tag || 'other'}-clients`,
      );
    }
    if (needsPlanScript(config) && (asksOther || r === 0))
      add(
        POWERDOWN_SCRIPT,
        script(
          config,
          asksOther && other
            ? other.ups.map((u) => `${u}@${usb ? ip(other.hosts[0]!) : 'localhost'}`)
            : [],
          t,
        ),
        asksOther ? where : '',
        asksOther ? tag : '',
      );
  });
  return out;
}

function script(
  config: ProjectConfig,
  otherRoom: string[],
  t: (typeof MESSAGES)['en']['engine']['checklist']['power.ups'],
): string[] {
  const ha = config.cluster.haRequired;
  const ceph = hasCeph(config);
  return [
    '#!/bin/sh',
    `# ${t.script.head}`,
    'export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    ...(otherRoom.length
      ? [
          '',
          `# ${t.script.otherRoom}`,
          `for ups in ${otherRoom.join(' ')}; do`,
          '  case " $(upsc "$ups" ups.status 2>/dev/null) " in',
          '    *" OL "*) exec /sbin/shutdown -h now ;;',
          '  esac',
          'done',
        ]
      : []),
    ...(ha
      ? [
          '',
          `# ${t.script.freeze}`,
          'timeout 20 pvesh set /cluster/options --ha shutdown_policy=freeze',
        ]
      : []),
    ...(ceph
      ? [
          '',
          `# ${t.script.remember}`,
          `qm list | awk '$3 == "running" {print $1}' > ${VMS_FILE}`,
          `pct list | awk '$2 == "running" {print $1}' > ${CTS_FILE}`,
          '',
          `# ${t.script.stop}`,
          // Named, or it leaves out the guests under HA.
          `IDS=$(cat ${VMS_FILE} ${CTS_FILE} | paste -sd, -)`,
          '[ -z "$IDS" ] || timeout 240 pvesh create "/nodes/$(hostname)/stopall" --timeout 180 --vms "$IDS"',
          'i=0',
          'while [ "$i" -lt 18 ] && timeout 10 pvesh get /cluster/resources --type vm --output-format json | grep -q \'"status":"running"\'; do',
          '  sleep 10',
          '  i=$((i + 1))',
          'done',
          'timeout 20 ceph osd set noout',
        ]
      : []),
    '',
    '/sbin/shutdown -h now',
  ];
}

/** What to do once the power is back and every server is up. */
export function powerReturnCommands(
  config: ProjectConfig,
  t: (typeof MESSAGES)['en']['engine']['checklist']['validate.power'],
): string[] {
  if (!needsPlanScript(config)) return [];
  const ceph = hasCeph(config);
  return [
    ...(ceph ? [`ceph -s   ${t.cephComment}`, 'ceph osd unset noout'] : []),
    ...(config.cluster.haRequired
      ? [`pvesh set /cluster/options --ha shutdown_policy=migrate   ${t.policyComment}`]
      : []),
    ...(ceph
      ? [
          `xargs -r -n1 qm start < ${VMS_FILE}   ${t.startComment}`,
          `xargs -r -n1 pct start < ${CTS_FILE}`,
        ]
      : []),
  ];
}

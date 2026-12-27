import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { roomName } from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, ServerRoom } from '../model/schema.ts';
import { serversIn, upsForServers, upsRooms } from '../model/ups.ts';
import { designDevices } from './rackPlan.ts';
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
  room: ServerRoom;
  /** '' with a single room. */
  name: string;
  hosts: NodeInfo[];
  /** Names of its UPSs in NUT. */
  ups: string[];
  /** Watts of everything in the room; null when those of a server are not given. */
  watts: number | null;
  /** Size of each UPS, as entered or as needed; with two, each can carry the whole room. */
  va: number | null;
  /** The size was entered: it is what is there, not what is needed. */
  own: boolean;
  runtimeMin: number;
  addresses: string[];
}

export interface PowerPlan {
  rooms: PowerRoom[];
  count: number;
}

/** What a UPS of this size carries in watts. */
export const wattsOfVa = (va: number): number => va * POWER_FACTOR;
/** Its size for this load, with room to spare. */
export const vaFor = (watts: number): number =>
  Math.ceil(watts / UPS_FILL / POWER_FACTOR / 100) * 100;
/** The watts it is planned for: more leaves nothing to spare. */
export const wellFilled = (va: number): number => wattsOfVa(va) * UPS_FILL;

/**
 * What a room draws: the devices with a number of their own, the servers without one by the
 * number for all, and the rest of the room as one. Null when a server's is not given, or nothing.
 */
export function roomWatts(config: ProjectConfig, room: ServerRoom): number | null {
  const { serverWatts, otherWatts, watts = {} } = config.power;
  let sum = otherWatts;
  for (const node of serversIn(config, room)) {
    const w = watts[`server-${node}`] ?? serverWatts;
    if (w === 0) return null;
    sum += w;
  }
  if (Object.keys(watts).length > 0)
    for (const d of designDevices(config))
      if (d.room === room && d.kind !== 'server') sum += watts[d.key] ?? 0;
  for (const o of config.racks?.own ?? []) if (o.room === room) sum += watts[o.id] ?? 0;
  return sum || null;
}

/** Null when no UPS is planned. */
export function powerPlan(config: ProjectConfig): PowerPlan | null {
  const rooms = upsRooms(config);
  if (rooms.length === 0) return null;
  const nodes = allNodes(config);
  // With one UPS place for all servers, nobody has to be told which room is meant.
  const named = rooms.some((r) => r.names[0]!.startsWith('ups-'));
  return {
    rooms: rooms.map((r): PowerRoom => {
      const watts = roomWatts(config, r.room);
      return {
        room: r.room,
        name: named ? roomName(config, r.room) : '',
        hosts: nodes.filter((n) => r.servers.includes(n.index)),
        ups: r.names,
        watts,
        va: r.va ?? (watts === null ? null : vaFor(watts)),
        own: r.va !== null,
        runtimeMin: r.runtimeMin,
        addresses: r.addresses,
      };
    }),
    count: rooms.reduce((n, r) => n + r.names.length, 0),
  };
}

/** The same with those only whose servers hear from it: the rest carries other devices. */
export function serverPower(config: ProjectConfig): PowerPlan | null {
  if (upsForServers(config).length === 0) return null;
  const rooms = powerPlan(config)!.rooms.filter((r) => r.hosts.length > 0);
  return { rooms, count: rooms.reduce((n, r) => n + r.ups.length, 0) };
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
  const power = serverPower(config);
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
  const driver = ({ ups: names, addresses }: PowerRoom, k: number) => {
    const name = names[k]!;
    return [
      `[${name}]`,
      ...(usb
        ? [
            '  driver = usbhid-ups',
            '  port = auto',
            ...(names.length > 1 ? [`  serial = <SERIAL-UPS${k + 1}>`] : []),
          ]
        : [
            '  driver = snmp-ups',
            `  port = ${addresses[k] || `<IP-${name}>`}`,
            '  community = <SNMP-COMMUNITY>',
          ]),
      `  # ${t.lowComment(SHUTDOWN_MIN)}`,
      '  ignorelb',
      '  override.battery.charge.low = 20',
      `  override.battery.runtime.low = ${SHUTDOWN_MIN * 60}`,
    ];
  };
  // With HA across two rooms, a server also asks whether the other room still has power.
  const asksOther = rooms.length > 1 && config.cluster.haRequired;

  rooms.forEach((room, r) => {
    const other = rooms[1 - r];
    const tag = room.name && `room-${room.room}`;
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
      [room, ...(!usb && asksOther && other ? [other] : [])].flatMap((x) =>
        x.ups.flatMap((_, k) => driver(x, k)),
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

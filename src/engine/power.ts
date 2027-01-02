// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { roomName } from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, ServerRoom } from '../model/schema.ts';
import { serversIn, upsForServers, upsRooms, type Ups } from '../model/ups.ts';
import { designDevices, powerStrips, rackDevices, type Rack, type RackPlan } from './rackPlan.ts';
import { simulateFailure } from './failures.ts';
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
  /** The size this load needs, for each of them: with two, one alone carries the whole room. */
  need: number | null;
  units: Ups[];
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

/**
 * The plugs that go into one UPS of a room: with one, a plug of every device; with two, those with
 * two power supplies have one in each, and the others are shared out.
 */
export function plugsOn(config: ProjectConfig, room: ServerRoom, at: number): number {
  const devices = rackDevices(config).filter((d) => d.room === room);
  const both = devices.filter((d) => d.feeds > 1).length;
  const single = devices.filter((d) => d.feeds === 1).length;
  const count = upsRooms(config).find((r) => r.room === room)?.units.length ?? 0;
  if (count < 2) return both + single;
  return both + (at === 0 ? Math.ceil(single / 2) : Math.floor(single / 2));
}

/** Whether a UPS has an outlet for each of them; null = nobody said how many it has. */
export const outletsDo = (ups: Ups, plugs: number): boolean | null =>
  ups.outlets === null ? null : ups.outlets >= plugs;

/**
 * The power strips of a rack. Where a UPS has outlets enough for the whole room, its side needs
 * none; with several racks in the room, the cables do not reach and each rack keeps its own.
 */
export function stripsOf(
  config: ProjectConfig,
  plan: RackPlan,
  rack: Rack,
): { count: number; outlets: number } {
  const strips = powerStrips(rack);
  const alone = plan.racks.filter((r) => r.room === rack.room && r.devices.length > 0).length === 1;
  const units = upsRooms(config).find((r) => r.room === rack.room)?.units ?? [];
  if (!alone || strips.count === 0) return strips;
  // Side by side with the UPSs; one behind which there is none hangs on the mains.
  const left = Array.from({ length: strips.count }, (_, i) => {
    const plugs = units[i] ? plugsOn(config, rack.room, i) : strips.outlets;
    return units[i] && outletsDo(units[i], plugs) ? 0 : plugs;
  }).filter((n) => n > 0);
  // Behind one UPS hang also those with a single plug: that side needs more.
  return { count: left.length, outlets: Math.max(0, ...left) };
}

/** Plugs of the UPSs that have too few outlets: each of these needs a power strip, also without a rack. */
export const stripsForUps = (config: ProjectConfig): number[] =>
  upsRooms(config).flatMap((r) =>
    r.units.flatMap((u, i) => {
      const plugs = plugsOn(config, r.room, i);
      return outletsDo(u, plugs) === false ? [plugs] : [];
    }),
  );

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
        need: watts === null ? null : vaFor(watts),
        units: r.units,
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

/** The rooms with a UPS that can be shut down alone: HA starts their guests in the other one. */
export function roomsThatMayFail(config: ProjectConfig, plan: NetworkPlan): PowerRoom[] {
  const rooms = serverPower(config)?.rooms ?? [];
  if (rooms.length < 2 || !config.cluster.haRequired) return [];
  return rooms.filter(
    (r) =>
      simulateFailure(config, plan, { kind: 'site', site: r.room === 'b' ? 1 : 0 }).verdict !== 'outage', // prettier-ignore
  );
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
  const driver = ({ units }: PowerRoom, k: number) => {
    const { name, address } = units[k]!;
    return [
      `[${name}]`,
      ...(usb
        ? [
            '  driver = usbhid-ups',
            '  port = auto',
            ...(units.length > 1 ? [`  serial = <SERIAL-UPS${k + 1}>`] : []),
          ]
        : [
            '  driver = snmp-ups',
            `  port = ${address || `<IP-${name}>`}`,
            '  community = <SNMP-COMMUNITY>',
          ]),
      `  # ${t.lowComment(SHUTDOWN_MIN)}`,
      '  ignorelb',
      '  override.battery.charge.low = 20',
      `  override.battery.runtime.low = ${SHUTDOWN_MIN * 60}`,
    ];
  };
  // With HA across two rooms, a server also asks whether the other room still has power.
  // Only where that one goes on alone: else nothing would start there, and all of them stop in order.
  const survives = roomsThatMayFail(config, plan);
  const asks = (room: PowerRoom) => survives.some((r) => r.room === room.room);
  const asksOther = rooms.some(asks);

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
      [room, ...(!usb && asks(room) && other ? [other] : [])].flatMap((x) =>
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
          asks(room) && other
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

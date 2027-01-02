// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { plugName } from './plugs.ts';
import { guestVlans } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { MESSAGES, type Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL, roomName } from '../model/derive.ts';
import { nameableDevices } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { allSwitches, canLacp, canVlan, switchId, switchIndex, switchKey } from '../model/switches.ts'; // prettier-ignore
import { upsRooms } from '../model/ups.ts';
import { deviceLabel } from './deviceList.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { networkRows } from './networks.ts';
import { mostlyBy } from './perServer.ts';
import { routerLinks } from './switchFailure.ts';
import { linkVlans } from './switchPortPlan.ts';
import { designDevices, rackDevices, rackPlan } from './rackPlan.ts';
import {
  portKinds,
  cableName,
  portList,
  speedsOf,
  switchFaces,
  type SwitchFace,
} from './switchFaces.ts';

/**
 * What changed about switches, racks, UPSs, rooms and names, device by device: the design keeps
 * them in lists and maps, of which the name of the setting alone says nothing. Pure.
 */

/** One thing that can be said about a device. */
interface Fact {
  label: string;
  text: string;
  /** What is compared, where the text can differ without a change, or the other way round. */
  raw?: string;
}
type Facts = Map<string, Fact>;
export interface DeviceChange {
  label: string;
  field?: string;
  from: string;
  to: string;
}
interface Seen {
  config: ProjectConfig;
  locale: Locale;
  t: Messages;
}
type Words = Messages['projects']['whatChanged']['devices'];

/** More cables or devices than this that move at once are one line. */
const MOST = 8;

/** What differs between two lists of facts. `both`: only of what was there before and still is. */
function differing(a: Facts, b: Facts, both = false): DeviceChange[] {
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
    const [from, to] = [a.get(key), b.get(key)];
    if (both && !(from && to)) return [];
    if ((from?.raw ?? from?.text) === (to?.raw ?? to?.text)) return [];
    return [{ label: (to ?? from)!.label, from: from?.text ?? '', to: to?.text ?? '' }];
  });
}
const inShort = (rows: DeviceChange[], label: string, count: (n: number) => string) =>
  rows.length > MOST ? [{ label, from: '', to: count(rows.length) }] : rows;

const titleOf = ({ config, locale }: Seen, key: string): string => {
  const name = nameOf(config, key);
  return name || deviceLabel(config, key, locale);
};
/** A name somebody gave it; the pattern's changes with the pattern. */
const nameOf = (config: ProjectConfig, key: string): string =>
  config.network.naming.devices?.[key] ?? '';

// ----------------------------------------------------------------------- switches

/** As drawn, also where nobody has entered the ports: else one cable that moves reads like a new switch. */
const facesOf = ({ config, locale }: Seen): SwitchFace[] =>
  switchFaces(config, planNetwork(config), {}, locale, true);

/** `48 × 1 GbE, 4 × 10 GbE`; `which`: the ports themselves, where the numbers are the same. */
const portsText = (t: Messages, face: SwitchFace, which: boolean): string =>
  !which
    ? portKinds(face)
        .map(
          (k) =>
            `${k.count} × ${t.common.num(NIC_SPEED_LABEL[k.speed])} ${plugName(k.plug, k.speed)}`,
        ) // prettier-ignore
        .join(', ')
    : speedsOf(face)
        .map(({ speed }) => {
          const name = t.common.num(NIC_SPEED_LABEL[speed]);
          return `${name}: ${portList(face.ports.filter((p) => p.speed === speed))}`;
        })
        .join('; ');

function portChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const [before, after] = [facesOf(a), facesOf(b)];
  const facts = (s: Seen, faces: SwitchFace[], which: boolean): Facts =>
    new Map(
      faces
        .filter((f) => f.ports.length > 0)
        .map((f) => [
          f.id,
          {
            label: w.ports(titleOf(s, switchKey(switchIndex(f.id)))),
            text: portsText(s.t, f, which),
          },
        ]),
    );
  const counts = differing(facts(a, before, false), facts(b, after, false));
  const told = new Set(counts.map((c) => c.label));
  const ports = differing(facts(a, before, true), facts(b, after, true)).filter((c) => !told.has(c.label)); // prettier-ignore
  const rows = (s: Seen, faces: SwitchFace[]): Facts =>
    new Map(
      faces
        .filter((f) => f.ports.length > 0)
        .map((f) => [
          f.id,
          {
            label: w.rows(titleOf(s, switchKey(switchIndex(f.id)))),
            text: f.oneRow ? w.oneRow : f.fromBelow ? w.fromBelow : w.fromTop,
          },
        ]),
    );
  return [...counts, ...ports, ...differing(rows(a, before), rows(b, after), true)];
}

function cableChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const cables = (s: Seen, own: boolean): Facts =>
    new Map(
      facesOf(s).flatMap((f) => {
        const where = titleOf(s, switchKey(switchIndex(f.id)));
        const placed = f.ports.flatMap((p) => (p.cable ? [{ c: p.cable, port: p.label }] : []));
        const rest = f.homeless.map((c) => ({ c, port: '' }));
        return (
          [...placed, ...rest]
            .filter(({ c }) => c.key.startsWith('port.') === own)
            // A cable between two switches is told at one of its ends.
            .filter(({ c }) => !(own && c.far) || c.key < c.far!.key)
            .map(({ c, port }): [string, Fact] => {
              const at = port ? w.port(where, port) : where;
              // The other end is part of the name of a cable between switches: it moves with it.
              const label = c.of === 'peer' ? `${where} – ${c.device}` : own ? c.device : cableName(c); // prettier-ignore
              const text = c.note ? `${at} (${c.note})` : at;
              return [`${c.of === 'peer' ? f.id : ''}${c.key}`, { label, text, raw: `${f.id} ${port} ${c.note} ${own ? c.device : ''}` }]; // prettier-ignore
            })
        );
      }),
    );
  const names = (s: Seen): Facts =>
    new Map((s.config.switchFaces?.own ?? []).map((o) => [o.id, { label: w.otherDevice, text: o.name }])); // prettier-ignore
  return [
    ...inShort(differing(names(a), names(b), true), w.otherDevices, w.many),
    ...inShort(differing(cables(a, true), cables(b, true)), w.otherDevices, w.many),
    ...inShort(differing(cables(a, false), cables(b, false), true), w.cables, w.moved),
  ];
}

/** How many switches there are, and what each of them can do. */
function switchChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const facts = (s: Seen): Facts => {
    const there = allSwitches(s.config);
    const title = (i: number) => titleOf(s, switchKey(i));
    return new Map<string, Fact>([
      [
        '',
        {
          label: s.t.projects.whatChanged.areas['network.switch'],
          text: there.map(title).join(', '),
          raw: there.join(),
        },
      ],
      ...there.flatMap((i): [string, Fact][] => {
        const yes = (v: boolean) => (v ? s.t.engine.report.yes : s.t.engine.report.no);
        const mate = s.config.network.switch.own?.[switchId(i)]?.with;
        return [
          [`${i} vlan`, { label: `${title(i)}: VLAN`, text: yes(canVlan(s.config, i)) }],
          [`${i} lacp`, { label: `${title(i)}: LACP`, text: yes(canLacp(s.config, i)) }],
          [`${i} with`, { label: w.actsWith(title(i)), text: mate ? title(switchIndex(mate)) : '', raw: mate ?? '' }], // prettier-ignore
        ];
      }),
    ]);
  };
  const [x, y] = [facts(a), facts(b)];
  // What a new switch can do belongs to it.
  return differing(x, y, true);
}

// ------------------------------------------------------------------ racks and power

function rackChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const racks = (s: Seen): Facts => {
    const list = rackPlan(s.config, s.locale)?.racks ?? [];
    return new Map([
      ['', { label: s.t.projects.whatChanged.areas.racks, text: list.map((r) => `${r.name} (${w.units(r.units)})`).join(', ') }], // prettier-ignore
    ]);
  };
  const places = (s: Seen): Facts => {
    const plan = rackPlan(s.config, s.locale);
    const placed = (plan?.racks ?? []).flatMap((r) =>
      r.devices.map((d) => ({ d, where: w.inRack(r.name, d.at, d.at + d.units - 1), id: r.id })),
    );
    return new Map([
      ...placed.map(({ d, where, id }): [string, Fact] => [
        d.key,
        { label: d.name, text: where, raw: `${id} ${d.at} ${d.units}` },
      ]),
      ...(plan?.homeless ?? []).map((d): [string, Fact] => [
        d.key,
        { label: d.name, text: w.noRoom },
      ]),
    ]);
  };
  // Only where somebody said it: at home, everything has one power supply by itself.
  const fed = new Set([a, b].flatMap((s) => Object.keys(s.config.racks?.feeds ?? {})));
  const feeds = (s: Seen): Facts =>
    new Map(
      rackDevices(s.config, s.locale)
        .filter((d) => fed.has(d.key))
        .map((d) => [d.key, { label: w.feeds(d.name), text: String(d.feeds) }]),
    );
  const names = (s: Seen): Facts =>
    new Map((s.config.racks?.own ?? []).map((o) => [o.id, { label: w.otherDevice, text: o.name }]));
  // Racks that are new, or gone, say nothing about where each device was.
  const both = rackPlan(a.config) !== null && rackPlan(b.config) !== null;
  const mine = (key: string) => key.startsWith('rack.');
  const [p, q] = [places(a), places(b)];
  for (const m of [p, q])
    for (const key of m.keys())
      // A device of the design that is new or gone is told where it was added.
      if (!both || (!mine(key) && !(p.has(key) && q.has(key)))) m.delete(key);
  return [
    ...differing(racks(a), racks(b)),
    ...differing(names(a), names(b), true),
    ...inShort(differing(p, q), w.places, w.moved),
    ...differing(feeds(a), feeds(b), true),
  ];
}

function powerChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const count = ({ config }: Seen) => upsRooms(config).reduce((n, r) => n + r.units.length, 0);
  const units = (s: Seen): Facts =>
    new Map(
      upsRooms(s.config).flatMap((r) =>
        r.units.map((u): [string, Fact] => [
          u.name,
          {
            label: deviceLabel(s.config, u.name, s.locale),
            text: [
              u.va === null ? '' : `${s.t.common.num(String(u.va))} VA`,
              `${u.runtimeMin} min`,
              u.address,
              u.outlets === null ? '' : w.outlets(u.outlets),
            ]
              .filter(Boolean)
              .join(', '),
          },
        ]),
      ),
    );
  const watts = (s: Seen): Facts => {
    const all = new Map(rackDevices(s.config, s.locale).map((d) => [d.key, d.name]));
    return new Map(
      Object.entries(s.config.power.watts ?? {}).map(([key, n]) => [
        key,
        { label: w.watts(all.get(key) ?? key), text: `${n} W` },
      ]),
    );
  };
  const [was, is] = [count(a), count(b)];
  const label = b.t.projects.whatChanged.devices.ups;
  return [
    ...(was === is ? [] : [{ label, field: 'power.ups', from: String(was), to: String(is) }]),
    ...differing(units(a), units(b), was !== is),
    ...differing(watts(a), watts(b)),
  ];
}

// ------------------------------------------------------------------------ networks

/** What each network is on the servers, the ports of the bridges, and the bonds. */
function networkChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const bridges = (s: Seen) => [mainBridge(s.config), ...(s.config.network.bridges ?? []).map((x) => x.name)]; // prettier-ignore
  const [was, is] = [bridges(a), bridges(b)];
  // The same bridge under another name, not one that went and one that came.
  const renamed = new Map(
    was.length === is.length ? was.flatMap((n, i) => (n !== is[i] && !was.includes(is[i]!) ? [[is[i]!, n] as const] : [])) : [], // prettier-ignore
  );
  const facts = (s: Seen, only: 'names' | 'vlans'): Facts => {
    const { config, t } = s;
    const base = planNetwork(config);
    const plans = new Map(
      allNodes(config).map((n) => [n.index, planForNode(config, n.index, base)]),
    );
    const by = (text: (p: NetworkPlan) => string | undefined) =>
      mostlyBy(config, (node) => text(plans.get(node)!) ?? '–');
    const old = (name: string) => renamed.get(name) ?? name;
    if (only === 'vlans')
      return new Map(
        base.links.map((l) => [
          l.name,
          {
            label: w.vlansOf(l.name),
            text: by((p) => {
              const link = p.links.find((x) => x.name === l.name);
              const v = link && linkVlans(config, p, link);
              const names = v && [...(v.untagged === null ? [] : [v.untagged === 'native' ? w.plain : `${v.untagged} ${w.plain}`]), ...v.tagged]; // prettier-ignore
              return names?.join(', ');
            }),
          },
        ]),
      );
    return new Map<string, Fact>([
      ...networkRows(config, base).flatMap((r): [string, Fact][] =>
        r.kind === 'own' && r.role !== 'vm'
          ? [[r.role, { label: t.common.labels.trafficRole[r.role], text: by((p) => p.assignments.find((x) => x.role === r.role)?.iface) }]] // prettier-ignore
          : [],
      ),
      ...base.nets.map((n): [string, Fact] => [
        n.id,
        { label: n.name || `VLAN ${n.vlan}`, text: by((p) => p.nets.find((x) => x.id === n.id)?.iface) }, // prettier-ignore
      ]),
      ...base.bridges.map((x): [string, Fact] => [
        `bridge ${s === b ? old(x.name) : x.name}`,
        {
          label: w.bridge(x.name),
          text: by((p) => p.bridges.find((y) => y.name === x.name)?.port || t.wizard.bridges.noPort), // prettier-ignore
        },
      ]),
      ...base.bridges.map((x): [string, Fact] => [
        `aware ${s === b ? old(x.name) : x.name}`,
        {
          label: `${x.name}: ${t.wizard.bridges.aware}`,
          text: x.vlanAware ? t.engine.report.yes : t.engine.report.no,
        },
      ]),
      ...[...new Set([...plans.values()].flatMap((p) => routerLinks(p).map((l) => l.name)))].map(
        (name): [string, Fact] => [
          // prettier-ignore
          `to ${name}`,
          { label: w.cableOf(name), text: t.engine.router.box.router },
        ],
      ),
      [
        'bonds',
        {
          label: w.bonds,
          text: by((p) => p.links.filter((l) => l.kind === 'bond').map((l) => `${l.name} (${l.members.map((m) => m.name).join(' + ')})`).join(', ')), // prettier-ignore
        },
      ],
    ]);
  };
  const names = [...renamed].map(([to, from]) => ({ label: w.bridgeName, from, to }));
  const moved = differing(facts(a, 'names'), facts(b, 'names'));
  const rows = [...names, ...moved];
  // Only the VLANs of the ports are others: then those are told.
  return rows.length > 0 ? rows : differing(facts(a, 'vlans'), facts(b, 'vlans'), true);
}

/** Where networks and bridges are now that were somewhere else, for the name of a change. */
export const networkMoves = (
  before: ProjectConfig,
  after: ProjectConfig,
  t: Messages,
): DeviceChange[] => {
  const locale: Locale = t === MESSAGES.de ? 'de' : 'en';
  const seen = (config: ProjectConfig): Seen => ({ config, locale, t });
  return networkChanges(seen(before), seen(after), t.projects.whatChanged.devices);
};

// ------------------------------------------------------------------ names and rooms

function nameChanges(a: Seen, b: Seen): DeviceChange[] {
  const names = (s: Seen): Facts =>
    new Map(
      [
        ...new Set([
          ...Object.keys(a.config.network.naming.devices ?? {}),
          ...Object.keys(b.config.network.naming.devices ?? {}),
        ]),
      ].map((key) => [
        key,
        // With the name it has without one of its own: “– → praxis1” says nothing of which server it is.
        { label: deviceLabel(a.config, key, a.locale), text: titleOf(s, key), raw: nameOf(s.config, key) }, // prettier-ignore
      ]),
    );
  return differing(names(a), names(b));
}

function roomChanges(a: Seen, b: Seen, w: Words): DeviceChange[] {
  const rooms = (s: Seen): Facts => {
    const say = (room: Parameters<typeof roomName>[1]) =>
      s.t.wizard.cluster.sites.roomOption(roomName(s.config, room));
    return new Map([
      ...designDevices(s.config, s.locale)
        .filter((d) => d.kind === 'server')
        .map((d): [string, Fact] => [d.key, { label: w.room(d.name), text: say(d.room), raw: d.room }]), // prettier-ignore
      ...nameableDevices(s.config).map(({ key, room }): [string, Fact] => [
        key,
        { label: w.room(titleOf(s, key)), text: say(room), raw: room },
      ]),
    ]);
  };
  return differing(rooms(a), rooms(b), true);
}

// ------------------------------------------------------------------------------

const AREAS: {
  /** Paths in the design it looks after. */
  paths: readonly string[];
  field?: string;
  changes: (a: Seen, b: Seen, w: Words) => DeviceChange[];
}[] = [
  {
    paths: ['switchFaces'],
    field: 'network.switch.redundantSwitches',
    changes: (a, b, w) => [...portChanges(a, b, w), ...cableChanges(a, b, w)],
  },
  {
    paths: ['network.switch.own', 'network.switch.more', 'network.switch.third'],
    field: 'network.switch.redundantSwitches',
    changes: switchChanges,
  },
  {
    paths: ['network.portLayout', 'network.nodePorts', 'network.serverNets', 'network.bridges'],
    field: 'network.addressing.networks',
    changes: networkChanges,
  },
  {
    paths: ['network.guestVlans'],
    field: 'network.guestVlans',
    changes: (a, b) => {
      const nets = (s: Seen): Facts =>
        new Map(
          guestVlans(s.config).map((v) => [
            String(v.vlan),
            { label: v.name || `VLAN ${v.vlan}`, text: [`VLAN ${v.vlan}`, v.subnet].filter(Boolean).join(', ') }, // prettier-ignore
          ]),
        );
      return differing(nets(a), nets(b));
    },
  },
  { paths: ['racks'], field: 'racks.use', changes: rackChanges },
  { paths: ['power.ups', 'power.rooms', 'power.watts'], field: 'power.ups', changes: powerChanges },
  { paths: ['network.naming.devices'], field: 'network.naming.devices', changes: nameChanges },
  {
    paths: ['rooms.servers', 'rooms.switches', 'rooms.moreSwitches', 'rooms.storage', 'rooms.backup', 'rooms.qdevice', 'rooms.oob', 'rooms.router'], // prettier-ignore
    field: 'rooms.servers',
    changes: roomChanges,
  },
];

/** The area that looks after a path in the design; -1 = none. */
export const deviceAreaOf = (path: readonly (string | number)[]): number => {
  const text = path.join('.');
  return AREAS.findIndex((x) => x.paths.some((p) => text === p || text.startsWith(`${p}.`)));
};

/** What changed there, device by device. Empty = it cannot be said: the caller names the setting. */
export function deviceChanges(
  area: number,
  before: ProjectConfig,
  after: ProjectConfig,
  t: Messages,
): DeviceChange[] {
  const locale: Locale = t === MESSAGES.de ? 'de' : 'en';
  const { field, changes } = AREAS[area]!;
  const seen = (config: ProjectConfig): Seen => ({ config, locale, t });
  return changes(seen(before), seen(after), t.projects.whatChanged.devices).map((c) => ({
    ...(field && { field }),
    ...c,
  }));
}

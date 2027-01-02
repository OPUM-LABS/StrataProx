// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, isMetro } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import { deviceName } from '../model/naming.ts';
import {
  MAX_ITEM_NAME,
  NIC_SPEEDS,
  type CableKind,
  type NicSpeed,
  type ProjectConfig,
  type SwitchFacesConfig,
  type SwitchId,
  type SwitchItem,
  type SwitchPlug,
  MAX_SWITCH_GROUPS,
  type SwitchPortGroup,
} from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import {
  cableRuns,
  deviceCables,
  linkCables,
  type CableRun,
  peerCable,
  peerLinks,
  cableToSwitch,
} from './cables.ts';
import { plannedSwitchJack, switchJack } from '../model/jacks.ts';
import { namedNics } from '../model/nicNames.ts';
import { readPlugs } from './cabling.ts';
import { deviceLabel } from './deviceList.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { switchesInOrder } from './rackPlan.ts';
import { networkOfDevice, planDevices } from './addressPlan.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';
import { controllerAt, deviceLink } from './devicePorts.ts';
import { routerCables, deviceSwitches } from './switchFailure.ts';
import {
  goesInto,
  misfitOf,
  onlySlots,
  plugName,
  plugOf,
  usualPlug,
  type Misfit,
} from './plugs.ts';
import { deviceOfItem } from './switchItems.ts';
import { actsAsOneWith, allSwitches, indexOfKey, letterOf, networkSwitches, onlyForMaintenance, switchId, switchIndex, switchKey } from '../model/switches.ts'; // prettier-ignore
import { allRows, deviceVlan, switchPortPlan, type SwitchPortRow } from './switchPortPlan.ts';
import { SPEED_COLOR } from './speedColors.ts';
import { fit } from '../lib/fitText.ts';
import { omit } from '../lib/omit.ts';

/**
 * The switches as seen from the front: which cable of the plan goes into which port, beside what
 * the user adds of their own. The number of ports is entered; StrataProx arranges the cables until
 * the user moves one. Where the servers were read and the switches say who they are (LLDP), the
 * port they tell counts. Pure.
 */

export type CableOf = 'server' | 'device' | 'mgmt' | 'peer' | 'own';

export interface Plugged {
  /** `server-1/0.1`, `router`, `pbs/1`, `oob/bmc-1`, `peer/1`, or the ID of an own device. */
  key: string;
  of: CableOf;
  /** What is at the other end, and which port there; '' = not told. */
  device: string;
  port: string;
  /** null = of an own device, which goes anywhere. */
  speed: NicSpeed | null;
  /** What it ends in; missing = nobody knows, as of an own device. */
  plug?: SwitchPlug;
  kind?: CableKind;
  /** Of a device beside the servers, or between two switches: chosen on the card of its port. */
  order?: { key: string; kind: CableKind; chosen: boolean; module?: true };
  /** VLANs and LACP, for what the plan sets up on the port. */
  row?: SwitchPortRow;
  note: string;
  /** Between two switches: the same cable at the other one. */
  far?: { on: SwitchId; key: string };
  /** The port the switch itself says it is, as last read; '' = not told. */
  read: string;
}

export interface FacePort {
  /** From 1, over all groups. */
  number: number;
  /** As on the switch: `7`, `sfp-sfpplus7`. */
  label: string;
  /** Without the name of its group, which stands above it: `7`. */
  short: string;
  speed: NicSpeed;
  group: number;
  cable: Plugged | null;
  /** The port is slower than what is plugged in. */
  slow: boolean;
  plug: SwitchPlug;
  /** The cable has another plug. */
  misfit: Misfit | null;
}

export interface SwitchFace {
  id: SwitchId;
  /** `Switch A · core-1`. */
  title: string;
  /** Everything that goes to this switch. */
  cables: Plugged[];
  /** Empty while nobody has said how many ports it has. */
  groups: SwitchPortGroup[];
  ports: FacePort[];
  /** What found no port. */
  homeless: Plugged[];
  /** Those of them for which there is a free port that is fast enough, with the other socket. */
  unfit: Plugged[];
  /** Ports of servers that would go to it and have no cable, on purpose. */
  noCable: Plugged[];
  /** All ports beside each other, not in pairs one above the other. */
  oneRow: boolean;
  /** Of two rows, the first port is in the lower one. */
  fromBelow: boolean;
  /** The user has moved something. */
  byUser: boolean;
  /** Nobody has said which ports it has: these are suggested. */
  guessed: boolean;
  /** What its ports with 10 GbE have, unless something else is said of one of them. */
  ten: SwitchPlug;
  /** Cables the switch says are in another port. */
  differs: { cable: Plugged; here: string; there: string }[];
}

const last = (s: string) => s.split('/').at(-1)!;

/** The number in what a switch calls its port: `Gi1/0/24` → 24, `sfp-sfpplus7` → 7. */
function portNumber(read: string): { name: string; number: number } | null {
  const m = /^(.*?)(\d+)$/.exec(last(read).trim());
  if (!m) return null;
  // Other words, such as `Port 24`, are not on the switch.
  const name = /^(?:ether|combo|q?sfp|swp)/i.test(m[1]!) ? m[1]! : '';
  return { name, number: Number(m[2]) };
}

function portsOf(
  groups: readonly SwitchPortGroup[],
  speeds: Record<string, NicSpeed> = {},
  plugs: Record<string, SwitchPlug> = {},
  ten: SwitchPlug = 'sfp',
): FacePort[] {
  const out: FacePort[] = [];
  let plain = 0;
  groups.forEach((g, group) => {
    for (let i = 1; i <= g.count; i++) {
      const label = g.name ? `${g.name}${i}` : String(++plain);
      const short = g.name ? String(i) : label;
      const number = out.length + 1;
      const speed = speeds[number] ?? g.speed;
      const plug = onlySlots(speed) ? 'sfp' : (plugs[number] ?? usualPlug(speed, g.name, ten));
      out.push({ number, label, short, speed, plug, group, cable: null, slow: false, misfit: null }); // prettier-ignore
    }
  });
  return out;
}

/** The port a switch means; null when the picture has none like it. */
export function portCalled(ports: readonly FacePort[], read: string): FacePort | null {
  const named = ports.find((p) => p.label.toLowerCase() === last(read).trim().toLowerCase());
  const told = portNumber(read);
  if (named) return named;
  return (told && !told.name && ports.find((p) => p.label === String(told.number))) || null;
}

/** As in `SwitchPortGroupSchema`. */
const MAX_BLOCK = 128;
const SIZES = [8, 16, 24, 48];
/** As switches come, with a little room for what else there is. */
const upTo = (n: number) =>
  SIZES.find((s) => s >= n + 2) ?? Math.min(128, Math.ceil((n + 2) / 8) * 8);

/** A switch that has room for these cables, with the names of the ports where they are known. */
export function suggestedGroups(cables: readonly Plugged[]): SwitchPortGroup[] {
  const need = new Map<string, { name: string; speed: NicSpeed; count: number }>();
  for (const c of cables) {
    const speed = c.speed ?? '1G';
    const told = portNumber(c.read);
    const name = told?.name ?? '';
    const id = `${name} ${speed}`;
    const g = need.get(id) ?? { name, speed, count: 0 };
    g.count = Math.max(g.count + 1, told?.number ?? 0);
    need.set(id, g);
  }
  // Ports with one name are one kind, though a slower cable can be in one of them.
  const kinds = new Map<string, { name: string; speed: NicSpeed; count: number }>();
  for (const g of need.values()) {
    const id = g.name || g.speed;
    const k = kinds.get(id);
    if (!k) kinds.set(id, { ...g });
    else {
      k.count = Math.max(k.count, g.count);
      if (NIC_SPEED_GBPS[g.speed] > NIC_SPEED_GBPS[k.speed]) k.speed = g.speed;
    }
  }
  const list = [...kinds.values()]
    .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed])
    .slice(0, 8)
    .map((g) => ({ count: upTo(g.count), speed: g.speed, name: g.name }));
  return list.length > 0 ? list : [{ count: 8, speed: '1G', name: '' }];
}

/** What stands in a port besides the design: its name, or that it is another device. */
export const switchItemName = (o: SwitchItem, locale: Locale): string =>
  o.name || MESSAGES[locale].engine.switchFaces.other;

/** What the cable of a server's port ends in. */
const plugOfRow = (config: ProjectConfig, row: SwitchPortRow): Pick<Plugged, 'plug' | 'kind'> => {
  const nic = namedNics(config, row.node).find((x) => x.name === row.port);
  const ref = nic ? `${nic.group}.${nic.position}` : '';
  const { kind } = cableToSwitch(config, ref, row.speed, row.node, row.switch);
  return { plug: plugOf(kind), kind };
};

/** Every cable by the switch it goes to. */
function cablesOf(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): Map<SwitchId, Plugged[]> {
  const t = MESSAGES[locale].engine.switchFaces;
  const names = MESSAGES[locale].engine.network.oob;
  const out = new Map<SwitchId, Plugged[]>();
  const add = (id: SwitchId, c: Omit<Plugged, 'note' | 'read'> & Partial<Plugged>) =>
    out.set(id, [...(out.get(id) ?? []), { note: '', read: '', ...c }]);
  const there = networkSwitches(config);
  const at = (index: number) => switchId(there.includes(index) ? index : 0);
  const nameOf = (key: string) => deviceName(config, key) ?? deviceLabel(config, key, locale);

  const router = deviceCables(config, plan).find((r) => r.device === 'router');
  const routers = routerCables(config).map((c) => c.key as string);
  /** One cable of a device: the switches can have other sockets. */
  const one = (run: CableRun, k: number): CableRun => ({ ...run, cable: run.each?.[k]?.cable ?? run.cable }); // prettier-ignore
  const ofRun = ({
    key,
    cable: { kind, module },
  }: Pick<CableRun, 'key' | 'cable'>): Pick<Plugged, 'plug' | 'kind' | 'order'> => ({
    plug: plugOf(kind),
    kind,
    order: { key: key!, kind, chosen: config.order?.cables?.[key!]?.kind !== undefined, ...(module && { module }) },
  }); // prettier-ignore
  const { plugs, order } = readPlugs(config, plan, servers);
  const portPlan = switchPortPlan(config, plan, locale, true);
  for (const row of portPlan.management)
    add('oob', {
      ...{ key: row.key, of: 'server', device: row.host },
      ...{ port: row.port, speed: row.speed, row, ...plugOfRow(config, row) },
    });
  for (const sw of portPlan.switches)
    for (const row of allRows(sw)) {
      const told = plugs.find(
        (p) => p.node === row.node && p.nic === row.port && p.name === order[sw.index],
      );
      add(at(sw.index), {
        ...{ key: row.key, of: row.node === 0 ? 'device' : 'server', device: row.host },
        ...{ port: row.port, speed: row.speed, row, read: told?.port ?? '' },
        ...(row.node > 0 ? plugOfRow(config, row) : router && ofRun(one(router, Math.max(0, routers.indexOf(row.key))))), // prettier-ignore
      });
    }

  const main = planStorages(config).find((p) => p.main)?.id;
  // What the port of a device needs, as the one of a server: which network it is in.
  const devices = planDevices(config, plan, locale);
  const networkOf = (run: { key?: string; storage?: string }, cable: number) => {
    const at = planStorages(config).find((p) => p.id === run.storage);
    const key = at ? (at.main ? 'main' : `extra-${at.index}`) : run.key;
    // The paths of a SAN can be in two networks, by turns.
    const mine = devices.filter((d) => d.key === key || d.key.startsWith(`${key}-`));
    const d = mine[cable % Math.max(1, mine.length)];
    return d ? networkOfDevice(plan, d, config) : null;
  };
  for (const run of deviceCables(config, plan)) {
    if (run.device === 'router') continue;
    // A mirrored SAN has one array in each room, both of the main storage.
    const pair = isMetro(config.storage) && run.storage === main;
    // Two cables or more reach two switches.
    const homes = deviceSwitches(config, run.device!, run.count, run.storage, run.key);
    for (let i = 0; i < run.count; i++) {
      const array = pair ? (i < run.count / 2 ? 'A' : 'B') : '';
      const n = pair ? i % (run.count / 2) : i;
      const index = homes[n % homes.length]!;
      const device = nameOf(`${run.key}${array}`);
      const at2 = controllerAt(config, run.key!, run.count, n + 1);
      const port = at2 ? t.portAt(at2, n + 1) : run.count > 1 ? t.port(n + 1) : '';
      const { first, lag } = deviceLink(config, run.key!, run.count, n + 1);
      // What it is reached at is on its first port, and on those that work with it.
      const network = first ? networkOf(run, n) : null;
      add(at(index), {
        ...{ key: `${run.key}/${i + 1}`, of: 'device', device, port, speed: run.speed },
        ...ofRun(one(run, i)),
        ...(network && {
          row: {
            ...{
              key: `${run.key}/${i + 1}`,
              switch: index,
              node: 0,
              host: device,
              port,
              link: port,
            },
            ...{
              lag: lag && `${device}-${lag}`,
              speed: run.speed,
              untagged: deviceVlan(config, network),
              tagged: [],
            },
            ...{ mtu: network.mtu, description: [device, port].filter(Boolean).join(' ') },
          },
        }),
      });
    }
  }

  const oob = oobPlan(config, locale);
  const mgmt = (id: SwitchId, p: (typeof oob.ports)[number]) =>
    add(id, {
      key: `oob/${p.id}`,
      of: 'mgmt',
      device: p.device,
      port: p.port,
      speed: '1G',
      plug: 'rj45',
    });
  for (const i of there) oobOnSwitch(oob, i).forEach((p) => mgmt(at(i), p));
  if (onlyForMaintenance(config))
    oob.ports.filter((p) => p.cabled && p.switch === null).forEach((p) => mgmt('oob', p));

  if (cableRuns(config, plan).some((r) => r.use === 'peer'))
    for (const link of peerLinks(config)) {
      const { speed, cable } = peerCable(config, plan, link);
      for (const [side, i] of link.pair.entries()) {
        const other = link.pair[1 - side]!;
        for (const [k, key] of link.keys[side]!.entries())
          add(at(i), {
            ...{ key, of: 'peer', speed },
            ...ofRun({ key: 'peer', cable }),
            port: t.cable(k + 1),
            far: { on: at(other), key: link.keys[1 - side]![k]! },
            device: deviceName(config, switchKey(other)) ?? names.switchName(letterOf(config, other), false), // prettier-ignore
          });
      }
    }

  const links = linkCables(config, plan);
  for (const o of config.switchFaces?.own ?? []) {
    if (!allSwitches(config).includes(switchIndex(o.on))) continue;
    const known = deviceOfItem(config, o, locale);
    const other = known && indexOfKey(known.key);
    const link = links.find((l) => l.ends.includes(o.id));
    add(o.on, {
      ...{ key: o.id, of: other === null ? 'own' : 'peer', port: '' },
      ...{ device: known?.name ?? switchItemName(o, locale), speed: null, note: o.note },
      ...(link && { ...ofRun({ key: 'link', cable: link.cable }), speed: link.speed }),
      ...(other !== null && o.far && { far: { on: switchId(other), key: o.far } }),
    });
  }
  return out;
}

/** Somebody has put a cable somewhere; that the others kept their ports by it is not their doing. */
const isByUser = (face: Face | undefined): boolean =>
  face?.place !== undefined && (face.moved === undefined || face.moved.length > 0);

/** Servers and storages come with slots; a small computer or a UPS has a jack only. */
const hasSlot = (c: Plugged): boolean => /^(?:pbs|veeam|nas-|san-|router)/.test(c.key);

/** A free port for the cable: as fast as it, else the next faster one; the links between switches last. */
function freePort(ports: readonly FacePort[], c: Plugged): FacePort | undefined {
  const free = ports.filter((p) => !p.cable);
  const want = c.speed === null ? 0 : NIC_SPEED_GBPS[c.speed];
  const fast = free.filter((p) => NIC_SPEED_GBPS[p.speed] >= want);
  // Where its plug goes in, else where a module helps.
  const by = [null, 'module'].map((m) => fast.filter((p) => goesInto(c, p) === m));
  // Rather in none than in one it does not go into: it is said that there is none for it.
  const fits = by.find((list) => list.length > 0) ?? [];
  if (fits.length === 0) return undefined;
  const least = Math.min(...fits.map((p) => NIC_SPEED_GBPS[p.speed]));
  const same = fits.filter((p) => NIC_SPEED_GBPS[p.speed] === least);
  return c.of === 'peer' ? same.at(-1) : same[0];
}

/** The kind of slot before, which has the same form. */
const SMALLER: Partial<Record<NicSpeed, NicSpeed>> = { '25G': '10G', '100G': '40G' };

/** The cards that found no port are faster than its RJ45 ports, and would go into slots of that speed. */
export const slowSlots = (f: SwitchFace): boolean =>
  f.homeless.length > 0 &&
  f.homeless.every((c) => c.of === 'server' && c.plug === 'sfp' && c.speed !== null && f.ports.some((p) => !p.cable && p.plug === 'rj45' && p.speed === SMALLER[c.speed!])); // prettier-ignore

/** Two that act as one are bought as a pair: with room for the fuller one of them in both. */
function suggestedFor(lists: readonly (readonly Plugged[])[]): SwitchPortGroup[] {
  const most = new Map<string, SwitchPortGroup>();
  for (const g of lists.flatMap((l) => (l.length > 0 ? suggestedGroups(l) : []))) {
    const id = `${g.name} ${g.speed}`;
    if (g.count > (most.get(id)?.count ?? 0)) most.set(id, g);
  }
  const out = [...most.values()].sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed]);
  return out.length > 0 ? out.slice(0, MAX_SWITCH_GROUPS) : suggestedGroups([]);
}

/** The ports a switch was drawn with; more of them only for cables that find none. */
function withRoomFor(
  drawn: { groups: SwitchPortGroup[]; place: Record<string, number> },
  cables: readonly Plugged[],
): Face {
  const { groups } = drawn;
  const ports = portsOf(groups);
  // The port was assumed for the cable that was there: one that is faster now needs another.
  const slow = cables.filter((c) => {
    const at = ports[(drawn.place[c.key] ?? 0) - 1];
    return at && c.speed && NIC_SPEED_GBPS[at.speed] < NIC_SPEED_GBPS[c.speed];
  });
  const place = { ...drawn.place };
  for (const c of slow) delete place[c.key];
  const more = cables.filter((c) => {
    const at = ports[(place[c.key] ?? 0) - 1];
    if (at && !at.cable) at.cable = c;
    return at?.cable !== c;
  });
  // The plug does not matter: a suggested port is as its cable needs it.
  const without = more.filter((c) => {
    const at = freePort(ports, { ...c, plug: undefined } as Plugged);
    if (at) at.cable = c;
    return !at;
  });
  if (without.length === 0) return { groups, place };
  return { groups: [...groups, ...suggestedGroups(without)].slice(0, MAX_SWITCH_GROUPS), place };
}

/**
 * Ports the cables need that the switches of a running cluster had no use for until now: nobody
 * has said yet whether they have them. With their real ports entered: what finds none there.
 */
export function portsBeyond(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): {
  id: SwitchId;
  title: string;
  ports: { speed: NicSpeed; plug: SwitchPlug; count: number }[];
}[] {
  const { drawn } = config.network.switch;
  return switchFaces(config, plan, {}, locale, true).flatMap((f) => {
    const had = drawn?.[f.id]?.groups.length;
    if (f.guessed && had === undefined) return [];
    // Those of the groups that were added for them.
    const cables = f.guessed
      ? f.ports.flatMap((p) => (p.cable && p.group >= had! ? [p.cable] : []))
      : f.homeless;
    const ports = new Map<string, { speed: NicSpeed; plug: SwitchPlug; count: number }>();
    for (const c of cables) {
      const speed = c.speed ?? '1G';
      const plug = c.plug ?? usualPlug(speed);
      const at = ports.get(`${speed} ${plug}`) ?? { speed, plug, count: 0 };
      ports.set(`${speed} ${plug}`, { ...at, count: at.count + 1 });
    }
    return ports.size > 0 ? [{ id: f.id, title: f.title, ports: [...ports.values()] }] : [];
  });
}

/**
 * Every switch of the design as they stand in the rack, with its cables and, once somebody said
 * which it has, its ports. `suggest`: with ports that would do, until then.
 */
export function switchFaces(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
  suggest = false,
): SwitchFace[] {
  const all = cablesOf(config, plan, servers, locale);
  const missing = new Set(
    Object.entries(config.network.noCable ?? {}).flatMap(([node, refs]) =>
      refs.map((ref) => `server-${node}/${ref}`),
    ),
  );
  const isMissing = (c: Plugged) => missing.has(c.key);
  /** What is on it, and what the plan has on those it acts as one with, whoever entered theirs. */
  const together = (index: number): Plugged[][] =>
    actsAsOneWith(config, index).map((i) =>
      (all.get(switchId(i)) ?? []).filter((c) => i === index || c.of !== 'own'),
    );
  const faces = switchesInOrder(config, locale).map(({ index }): SwitchFace => {
    const id = switchId(index);
    const cables = all.get(id) ?? [];
    const told = config.switchFaces?.faces[id];
    const drawn = suggest && !told ? config.network.switch.drawn?.[id] : undefined;
    const set: Face | undefined =
      told ??
      (drawn && withRoomFor(drawn, cables)) ??
      (suggest ? { groups: suggestedFor(together(index)) } : undefined);
    const key = switchKey(index);
    const label = deviceLabel(config, key, locale);
    const name = deviceName(config, key);
    const guessed = suggest && !told;
    const ten = plannedSwitchJack(config, id);
    let ports = portsOf(set?.groups ?? [], set?.speeds, set?.plugs, ten);
    let homeless: Plugged[] = [];
    const differs: SwitchFace['differs'] = [];
    const put = (p: FacePort | undefined | null, c: Plugged): boolean => {
      if (!p || p.cable) return false;
      p.cable = c;
      // Nobody said which cable the device has: it is one that goes into the port.
      if (c.of === 'device' && c.order && !c.order.chosen && c.plug === 'sfp' && p.plug === 'rj45')
        p.cable = c = { ...c, plug: 'rj45', order: { ...c.order, kind: 'copper' } };
      // The other way round too: in a slot a NAS or a backup server gets the cable for a slot.
      if (
        c.of === 'device' &&
        c.order &&
        !c.order.chosen &&
        c.plug === 'rj45' &&
        p.plug === 'sfp' &&
        hasSlot(c)
      )
        // prettier-ignore
        p.cable = c = {
          ...{ ...c, plug: 'sfp', kind: 'dac', speed: p.speed },
          ...{ order: { ...c.order, kind: 'dac' }, ...(c.row && { row: { ...c.row, speed: p.speed } }) }, // prettier-ignore
        };
      // Suggested ports are as their cables need them.
      const said = p.speed === '10G' && switchJack(config, id) !== null;
      if (guessed && c.plug && !onlySlots(p.speed) && !said) p.plug = c.plug;
      p.misfit = misfitOf(c, p);
      // The switch itself says that this cable is in it: so the port is as fast as that.
      if (guessed && c.read && c.speed && NIC_SPEED_GBPS[p.speed] < NIC_SPEED_GBPS[c.speed]) {
        p.speed = c.speed;
        p.plug = c.plug ?? usualPlug(c.speed);
        p.misfit = misfitOf(c, p);
      }
      p.slow = c.speed !== null && NIC_SPEED_GBPS[p.speed] < NIC_SPEED_GBPS[c.speed];
      return true;
    };
    if (set) {
      const place = set.place ?? {};
      const mine = cables.filter((c) => !put(ports[(place[c.key] ?? 0) - 1], c));
      const left = mine.filter((c) => !put(c.read ? portCalled(ports, c.read) : null, c));
      // What needs a fast port comes first, so that a slow cable does not take it.
      const rank = (c: Plugged) => (c.speed === null ? 0 : NIC_SPEED_GBPS[c.speed]);
      /** Its how many-th cable of this speed that is, of one server. */
      const turn = (c: Plugged, i: number) =>
        c.of !== 'server' ? 99 : left.slice(0, i).filter((x) => x.of === 'server' && x.row?.node === c.row?.node && x.speed === c.speed).length; // prettier-ignore
      const seat = (fair: boolean) => {
        const byNeed = left
          .map((c, i) => ({ c, i, turn: fair ? turn(c, i) : 0 }))
          .sort((a, b) => Number(a.c.of === 'own') - Number(b.c.of === 'own') || rank(b.c) - rank(a.c) || a.turn - b.turn || a.i - b.i); // prettier-ignore
        for (const { c } of byNeed) if (!put(freePort(ports, c), c)) homeless.push(c);
      };
      const before = ports.map((p) => ({ ...p }));
      seat(false);
      // Not enough for all: then each server gets one before any gets its second.
      if (homeless.some((c) => c.of === 'server')) {
        [ports, homeless] = [before, []];
        seat(true);
      }
      // Its port gets free only now, so that every other cable stays where it is.
      for (const p of ports)
        if (p.cable && isMissing(p.cable)) Object.assign(p, { cable: null, slow: false, misfit: null }); // prettier-ignore
      const waiting = homeless.splice(0).filter((c) => !isMissing(c));
      homeless.push(
        ...waiting
          .filter((c) => !put(freePort(ports, c), c))
          // A slot of the next smaller kind takes it as well, only slower: SFP28 in SFP+.
          .filter((c) => {
            const less = c.of === 'server' && c.speed ? SMALLER[c.speed] : undefined;
            return !less || !put(ports.find((p) => !p.cable && p.speed === less && p.plug === 'sfp'), c); // prettier-ignore
          }),
      );
      for (const p of ports) {
        const there = p.cable?.read && portCalled(ports, p.cable.read);
        if (there && there !== p)
          differs.push({ cable: p.cable!, here: p.label, there: there.label });
      }
    }
    const unfit = homeless.filter((c) => {
      const enough = ports.filter((p) => !p.cable && c.speed && NIC_SPEED_GBPS[p.speed] >= NIC_SPEED_GBPS[c.speed]); // prettier-ignore
      return enough.length > 0;
    });
    return {
      unfit,
      ...{ id, title: name ? `${label} · ${name}` : label },
      cables: cables.filter((c) => !isMissing(c)),
      noCable: cables.filter(isMissing),
      ...{ groups: set?.groups ?? [], ports, homeless, byUser: isByUser(set), differs },
      ...{ guessed, ten },
      oneRow: set?.oneRow === true,
      fromBelow: set?.fromBelow === true && !set.oneRow,
    };
  });
  // Whoever plugs the cable in needs the port at the other end, not the number of the cable.
  const t = MESSAGES[locale].engine.switchFaces;
  const portAt = (far: NonNullable<Plugged['far']>) =>
    faces.find((f) => f.id === far.on)?.ports.find((p) => p.cable?.key === far.key);
  const named = new Map<Plugged, string>();
  for (const { cables } of faces)
    for (const c of cables) {
      const there = c.far && portAt(c.far);
      if (there) named.set(c, t.port(there.label));
    }
  for (const [c, port] of named) c.port = port;
  return faces;
}

/** `pve1 eno1`: a cable in one word, for lists and screen readers. */
export const cableName = (c: Plugged): string => [c.device, c.port].filter(Boolean).join(' ');

/** Ports that are slower than what is plugged into them. */
export const slowPorts = (faces: readonly SwitchFace[]) =>
  faces.flatMap((face) => face.ports.filter((p) => p.slow).map((port) => ({ face, port })));

/** A cable between two switches is one, though both of its ends are drawn. */
export const cableOnce = (face: SwitchFace, c: Plugged): string => {
  const here = `${face.id}/${c.key}`;
  return c.far ? [here, `${c.far.on}/${c.far.key}`].sort()[0]! : here;
};

/**
 * Cables between two switches in slow ports, while both switches have faster ones free for them
 * that the servers could use. One end alone gains nothing.
 */
export const slowLinks = (faces: readonly SwitchFace[]) => {
  const gbps = (p: FacePort) => NIC_SPEED_GBPS[p.speed];
  const most = Math.max(0, ...faces.flatMap((f) => f.cables).filter((c) => c.of === 'server' && c.speed).map((c) => NIC_SPEED_GBPS[c.speed!])); // prettier-ignore
  const isLink = (c: Plugged | null): c is Plugged => c?.of === 'peer' && c.far !== undefined;
  return faces.flatMap((face) =>
    face.ports.flatMap((port) => {
      const c = port.cable;
      if (!isLink(c)) return [];
      const there = faces.find((f) => f.id === c.far!.on);
      const end = there?.ports.find((p) => p.cable?.key === c.far!.key);
      if (!there || !end) return [];
      const now = Math.min(gbps(port), gbps(end));
      /** Its cables to the same switch are as fast as the slowest: all of them need a port. */
      const together = face.ports.filter((p) => isLink(p.cable) && p.cable.far!.on === there.id).length; // prettier-ignore
      const better = (f: SwitchFace, at: FacePort) =>
        gbps(at) > now ||
        f.ports.filter((p) => !p.cable && gbps(p) > now && gbps(p) <= most).length >= together;
      return now < most && better(face, port) && better(there, end) && gbps(port) === now
        ? [{ face, port }]
        : [];
    }),
  );
};

export const portsInUse = (f: SwitchFace): number => f.ports.filter((p) => p.cable).length;

/** Where everything is now: written down once the user moves something, so that nothing else goes. */
const placesOf = (face: SwitchFace): Record<string, number> =>
  Object.fromEntries(face.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : [])));

type Face = NonNullable<SwitchFacesConfig['faces'][SwitchId]>;
const withFace = (
  all: SwitchFacesConfig | undefined,
  id: SwitchId,
  patch: { [K in keyof Face]?: Face[K] | undefined },
): SwitchFacesConfig => {
  const next = { groups: [], ...all?.faces[id], ...patch };
  const face = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as Face;
  return { ...all, faces: { ...all?.faces, [id]: face } };
};

/** The connectors that are not the usual ones. */
function plugsOf(
  ports: readonly Pick<FacePort, 'number' | 'speed' | 'plug' | 'group'>[],
  groups: readonly SwitchPortGroup[],
  ten: SwitchPlug,
): Record<string, SwitchPlug> | undefined {
  const other = ports.filter((p) => p.plug !== usualPlug(p.speed, groups[p.group]?.name, ten));
  return other.length > 0 ? Object.fromEntries(other.map((p) => [p.number, p.plug])) : undefined;
}

/** The ports with another speed than their group. */
const speedsApart = (face: SwitchFace): Record<string, NicSpeed> | undefined => {
  const other = face.ports.filter((p) => p.speed !== face.groups[p.group]!.speed);
  return other.length > 0 ? Object.fromEntries(other.map((p) => [p.number, p.speed])) : undefined;
};

/** What is said about the switches, with the ports of this one as they are drawn. */
export const withDrawn = (
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
): SwitchFacesConfig =>
  all?.faces[face.id]
    ? all
    : withFace(all, face.id, {
        ...{ groups: face.groups, plugs: plugsOf(face.ports, face.groups, face.ten) },
        speeds: speedsApart(face),
      });

/** These were put there by somebody; null = the user says that all of them are plugged in so. */
const movedWith = (
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  keys: readonly string[],
): { moved: string[] | undefined } => {
  const before = all?.faces[face.id];
  if (before?.place && !before.moved) return { moved: undefined };
  return { moved: [...new Set([...(before?.moved ?? []), ...keys])] };
};

/** What StrataProx placed looks for a port again; what somebody put somewhere stays. */
export function loosened(c: ProjectConfig): ProjectConfig {
  const all = c.switchFaces;
  if (!all || c.meta.running === true) return c;
  const planned = new Set((all.own ?? []).flatMap((o) => (o.planned ? [o.id] : [])));
  const faces = Object.fromEntries(
    Object.entries(all.faces).map(([id, f]) => {
      if (!f?.place || !f.moved) return [id, f];
      const mine = Object.entries(f.place).filter(([k]) => f.moved!.includes(k) || (/^port\.\d/.test(k) && !planned.has(k))); // prettier-ignore
      const rest = omit(f, 'place', 'moved');
      return [
        id,
        mine.length > 0 ? { ...rest, place: Object.fromEntries(mine), moved: f.moved } : rest,
      ];
    }),
  );
  return { ...c, switchFaces: { ...all, faces } };
}

/** The cables are plugged in as they are drawn: the proposal stays as it is. */
export const asDrawn = (all: SwitchFacesConfig, face: SwitchFace): SwitchFacesConfig =>
  withFace(all, face.id, { place: placesOf(face), moved: undefined });

/** The cable goes into port `to`; what was there takes its old place. */
export function withCableAt(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  key: string,
  to: number,
): SwitchFacesConfig {
  const place = placesOf(face);
  const other = face.ports[to - 1]?.cable;
  const from = place[key];
  if (other && other.key !== key) {
    if (from === undefined) delete place[other.key];
    else place[other.key] = from;
  }
  place[key] = to;
  return withFace(all, face.id, { place, ...movedWith(all, face, [key]) });
}

/**
 * The cables in these ports go `by` ports further together; what was in their way takes the ports
 * they leave. Null when one of them would be beyond the switch.
 */
export function withCablesMoved(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  ports: readonly number[],
  by: number,
): SwitchFacesConfig | null {
  const moving = face.ports.filter((p) => p.cable && ports.includes(p.number));
  const to = new Set(moving.map((p) => p.number + by));
  if (moving.length === 0 || [...to].some((n) => !face.ports[n - 1])) return null;
  const place = placesOf(face);
  const left = moving.filter((p) => !to.has(p.number)).map((p) => p.number);
  for (const p of face.ports)
    if (p.cable && to.has(p.number) && !moving.includes(p)) place[p.cable.key] = left.shift()!;
  for (const p of moving) place[p.cable!.key] = p.number + by;
  const keys = moving.map((p) => p.cable!.key);
  return withFace(all, face.id, { place, ...movedWith(all, face, keys) });
}

/** The places as the switches tell them, for what is said to be elsewhere. */
export function withReadPlaces(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
): SwitchFacesConfig {
  const place = placesOf(face);
  const right = new Map(
    face.differs.map((d) => [d.cable.key, face.ports.find((p) => p.label === d.there)!.number]),
  );
  const taken = new Set(right.values());
  // Whatever only stood there looks for another port.
  for (const [key, port] of Object.entries(place)) if (taken.has(port)) delete place[key];
  for (const [key, port] of right) place[key] = port;
  return withFace(all, face.id, { place, moved: undefined });
}

/**
 * Other ports: each cable stays where it is in its group. `from` = which group each one was
 * before, null for a new one; what was in a group that is gone looks for another port.
 */
export function withGroups(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  groups: SwitchPortGroup[],
  from: readonly (number | null)[] = groups.map((_, i) => i),
): SwitchFacesConfig {
  const next = portsOf(groups);
  /** The number a port has then. */
  const now = (p: FacePort): number | undefined => {
    const group = from.indexOf(p.group);
    const at = face.ports.filter((x) => x.group === p.group).indexOf(p);
    return group < 0 ? undefined : next.filter((x) => x.group === group)[at]?.number;
  };
  const speeds: Record<string, NicSpeed> = {};
  const plugs: Record<string, SwitchPlug> = {};
  const place: Record<string, number> = {};
  for (const p of face.ports) {
    const to = now(p);
    if (!to) continue;
    // One that had the speed of its group takes the new one.
    if (p.speed !== face.groups[p.group]!.speed && p.speed !== next[to - 1]!.speed)
      speeds[to] = p.speed;
    const before = usualPlug(p.speed, face.groups[p.group]!.name, face.ten);
    // A group with another name says itself what it has.
    const then = next[to - 1]!;
    if (p.plug !== before && usualPlug(then.speed, groups[then.group]!.name, face.ten) === before)
      plugs[to] = p.plug;
    if (p.cable) place[p.cable.key] = to;
  }
  return withFace(all, face.id, {
    groups,
    speeds: Object.keys(speeds).length > 0 ? speeds : undefined,
    plugs: Object.keys(plugs).length > 0 ? plugs : undefined,
    ...(face.byUser ? { place } : {}),
  });
}

/** A port more or less at the end; `most` in one block. */
export function withPortCount(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  count: number,
): SwitchFacesConfig {
  const groups = face.groups.map((g) => ({ ...g }));
  let over = face.ports.length - Math.max(1, count);
  while (over > 0) {
    const end = groups.at(-1)!;
    const gone = Math.min(over, end.count);
    end.count -= gone;
    over -= gone;
    if (end.count === 0) groups.pop();
  }
  const end = groups.at(-1)!;
  end.count = Math.min(MAX_BLOCK, end.count - over);
  const next = withGroups(all, face, groups);
  const last = face.ports.at(-1);
  if (!last || over >= 0 || last.speed === end.speed) return next;
  // Ports added at the end are like the one before them.
  const total = groups.reduce((n, g) => n + g.count, 0);
  const more = Object.fromEntries(Array.from({ length: total - face.ports.length }, (_, i) => [String(face.ports.length + i + 1), last.speed])); // prettier-ignore
  return withFace(next, face.id, { speeds: { ...next.faces[face.id]?.speeds, ...more } });
}
/** The ports a switch can have when only its last block grows. */
export const mostPorts = (face: SwitchFace): number =>
  face.ports.length - (face.groups.at(-1)?.count ?? 0) + MAX_BLOCK;

/** The ports another switch has, each with its speed: two of one model are entered once. */
export function withPortsLike(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  other: SwitchFace,
): SwitchFacesConfig {
  const from = other.groups.map((_, k) => (k < face.groups.length ? k : null));
  const next = withGroups(all, face, other.groups.map((g) => ({ ...g })), from); // prettier-ignore
  const speeds = Object.fromEntries(
    other.ports
      .filter((p) => p.speed !== other.groups[p.group]!.speed)
      .map((p) => [String(p.number), p.speed]),
  );
  const own = Object.keys(speeds).length > 0 ? speeds : undefined;
  return withRows(
    withFace(next, face.id, { speeds: own, plugs: plugsOf(other.ports, other.groups, face.ten) }),
    face.id,
    rowsOf(other),
  );
}
/**
 * What somebody plugged in stays there, whatever the port can do then. A proposal is arranged anew:
 * else it would be their mistake that a cable StrataProx put there does not fit any more.
 */
const stays = (face: SwitchFace) => (face.byUser ? { place: placesOf(face) } : {});

/** So many ports of each speed, the slowest first; each cable somebody plugged in keeps its port. */
export function withPortKinds(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  kinds: readonly { speed: NicSpeed; count: number }[],
): SwitchFacesConfig {
  const groups = kinds
    .filter((k) => k.count > 0)
    .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed])
    .map((k) => ({
      count: Math.min(MAX_BLOCK, k.count),
      speed: k.speed,
      name: face.groups.find((g) => g.speed === k.speed)?.name ?? '',
    }));
  const next = portsOf(groups, {}, {}, face.ten);
  const place: Record<string, number> = {};
  for (const p of next) {
    const was = face.ports.filter((x) => x.speed === p.speed);
    const before = was[next.filter((x) => x.speed === p.speed).indexOf(p)];
    if (!onlySlots(p.speed)) p.plug = (before ?? was.at(-1) ?? p).plug;
    if (before?.cable) place[before.cable.key] = p.number;
  }
  return withFace(all, face.id, {
    ...{ groups, speeds: undefined, plugs: plugsOf(next, groups, face.ten) },
    ...(face.byUser && { place }),
  });
}

/** Another speed for these ports. */
export function withPortSpeed(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  ports: readonly FacePort[],
  speed: NicSpeed,
): SwitchFacesConfig {
  const speeds = { ...all?.faces[face.id]?.speeds };
  for (const port of ports) {
    delete speeds[port.number];
    if (speed !== face.groups[port.group]!.speed) speeds[port.number] = speed;
  }
  return withFace(all, face.id, {
    speeds: Object.keys(speeds).length > 0 ? speeds : undefined,
    ...stays(face),
  });
}

/** Another connector for these ports: a jack, or a slot. */
export function withPortPlug(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  ports: readonly FacePort[],
  plug: SwitchPlug,
): SwitchFacesConfig {
  const chosen = new Set(ports.map((p) => p.number));
  const next = face.ports.map((p) => (chosen.has(p.number) ? { ...p, plug } : p));
  return withFace(all, face.id, { plugs: plugsOf(next, face.groups, face.ten), ...stays(face) });
}

/** Of the ports with 10 GbE, this many have a slot (the last ones, as on most switches), the others a jack. */
export function withSlots(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  slots: number,
): SwitchFacesConfig {
  const ten = face.ports.filter((p) => p.speed === '10G');
  const last = new Set(ten.slice(Math.max(0, ten.length - slots)).map((p) => p.number));
  const next = face.ports.map((p) =>
    p.speed === '10G'
      ? { ...p, plug: last.has(p.number) ? ('sfp' as const) : ('rj45' as const) }
      : p,
  );
  return withFace(all, face.id, { plugs: plugsOf(next, face.groups, face.ten), ...stays(face) });
}

/** How the ports stand: in pairs with the first one above or below, or all beside each other. */
export type PortRows = 'fromTop' | 'fromBelow' | 'one';
export const rowsOf = (face: SwitchFace): PortRows =>
  face.oneRow ? 'one' : face.fromBelow ? 'fromBelow' : 'fromTop';
export const withRows = (
  all: SwitchFacesConfig | undefined,
  id: SwitchId,
  rows: PortRows,
): SwitchFacesConfig =>
  withFace(all, id, {
    oneRow: rows === 'one' || undefined,
    fromBelow: rows === 'fromBelow' || undefined,
  });

/** StrataProx arranges this switch again. */
export function arranged(all: SwitchFacesConfig, id: SwitchId): SwitchFacesConfig {
  return withFace(all, id, { place: undefined, moved: undefined });
}

/** As when it was drawn first: suggested ports, arranged by StrataProx. The own devices stay. */
export const startedOver = (
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
): SwitchFacesConfig =>
  withFace(all, face.id, {
    ...{ groups: suggestedGroups(face.cables), speeds: undefined, plugs: undefined, place: undefined, moved: undefined }, // prettier-ignore
    ...{ oneRow: undefined, fromBelow: undefined },
  });

/** Without its picture; the own devices on it go with it. Undefined = nothing is left. */
export function withoutFace(all: SwitchFacesConfig, id: SwitchId): SwitchFacesConfig | undefined {
  const faces = { ...all.faces };
  delete faces[id];
  // The other end of a cable to another switch goes with it.
  const gone = new Set((all.own ?? []).flatMap((o) => (o.on === id && o.far ? [o.far] : [])));
  const own = (all.own ?? []).filter((o) => o.on !== id && !gone.has(o.id));
  if (Object.keys(faces).length === 0) return undefined;
  return { faces, ...(own.length > 0 ? { own } : {}) };
}

/** Another own device on the switch, in port `port` when that is free; with its ID. */
export function withItem(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  port?: number,
): { next: SwitchFacesConfig; id: string } {
  const own = all?.own ?? [];
  const id = `port.${Math.max(0, ...own.map((o) => Number(o.id.slice(5)))) + 1}`;
  const base = { faces: {}, ...all, own: [...own, { id, on: face.id, name: '', note: '' }] };
  return { next: port ? withCableAt(base, face, id, port) : base, id };
}

/** An own device in each of these ports that is free. */
export function withItems(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  ports: readonly FacePort[],
): SwitchFacesConfig {
  const place = placesOf(face);
  let next: SwitchFacesConfig = { faces: {}, ...all };
  for (const p of ports) {
    if (p.cable) continue;
    const added = withItem(next, face);
    next = added.next;
    place[added.id] = p.number;
  }
  return withFace(next, face.id, { place, ...movedWith(all, face, []) });
}

export function withoutItems(all: SwitchFacesConfig, chosen: readonly string[]): SwitchFacesConfig {
  // A cable between two switches is one: both of its ends go.
  const ends = (all.own ?? []).flatMap((o) => (chosen.includes(o.id) && o.far ? [o.far] : []));
  const ids = [...chosen, ...ends];
  const own = (all.own ?? []).filter((o) => !ids.includes(o.id));
  const faces = structuredClone(all.faces);
  for (const f of Object.values(faces)) for (const id of ids) if (f?.place) delete f.place[id];
  return { faces, ...(own.length > 0 ? { own } : {}) };
}

const numbered = /^(.*\S) (\d+)$/;

/**
 * One name for several own devices, in this order: `AP` makes them `AP 1`, `AP 2` … and goes on
 * after those that are called so already. A single one gets no number.
 */
export function withItemNames(
  all: SwitchFacesConfig,
  ids: readonly string[],
  name: string,
): SwitchFacesConfig {
  const own = all.own ?? [];
  const taken = own.flatMap((o) => {
    const m = ids.includes(o.id) ? null : numbered.exec(o.name);
    return m?.[1] === name ? [Number(m[2])] : [];
  });
  const first = Math.max(0, ...taken) + 1;
  const nameOf = (i: number) => {
    if (!name || ids.length === 1) return name;
    const number = ` ${first + i}`;
    return name.slice(0, MAX_ITEM_NAME - number.length).trimEnd() + number;
  };
  return {
    ...all,
    own: own.map((o) => {
      const i = ids.indexOf(o.id);
      return i < 0 ? o : { ...o, name: nameOf(i) };
    }),
  };
}

/**
 * The name of a device over the two lines of a port, about `max` letters each: `Access` and
 * `point 12`. The number stands by itself, so that it stays when the rest is cut off.
 */
export function inTwoLines(
  name: string,
  max: number,
): { first: string; rest: string; number: string } {
  const m = numbered.exec(name);
  const [head = '', ...words] = (m?.[1] ?? name).split(/\s+/);
  const number = m?.[2] ?? '';
  let first = head;
  while (words.length > 0 && `${first} ${words[0]}`.length <= max) first += ` ${words.shift()}`;
  return { first, rest: words.join(' '), number };
}

/** The name these devices share, without their numbers; null = they are called differently. */
export function sharedItemName(names: readonly string[]): string | null {
  if (names.every((n) => n === names[0])) return names[0] ?? null;
  const parts = names.map((n) => numbered.exec(n));
  const [first] = parts;
  return first &&
    parts.every((p, i) => p?.[1] === first[1] && Number(p?.[2]) === Number(first[2]) + i)
    ? first[1]!
    : null;
}

/** Ports under one name beside each other, as columns from the left: one port, or a pair. */
export interface FrontBlock {
  group: number;
  /** Stands above them: `sfp-sfpplus`; '' = only numbers. */
  name: string;
  columns: FacePort[][];
}

/**
 * The front from left to right, as on the switch, each column from top to bottom: the odd ports
 * above and the even ones below, or the other way round.
 */
export const frontOf = (face: SwitchFace): FrontBlock[] =>
  face.groups.map(({ name }, group) => {
    const ports = face.ports.filter((p) => p.group === group);
    const high = face.oneRow ? 1 : 2;
    return {
      ...{ group, name },
      columns: Array.from({ length: Math.ceil(ports.length / high) }, (_, i) =>
        face.fromBelow
          ? ports.slice(i * high, (i + 1) * high).reverse()
          : ports.slice(i * high, (i + 1) * high),
      ),
    };
  });

/** `1–4, 7, sfp1–3`: these ports in short, those beside each other as one. */
export function portList(ports: readonly FacePort[]): string {
  const runs: FacePort[][] = [];
  for (const p of [...ports].sort((a, b) => a.number - b.number)) {
    const before = runs.at(-1)?.at(-1);
    // Ports without a name are counted on into the next kind.
    const goesOn =
      before && (before.group === p.group || Number(p.label) === Number(before.label) + 1);
    if (goesOn && before.number === p.number - 1) runs.at(-1)!.push(p);
    else runs.push([p]);
  }
  return runs
    .map((r) => (r.length > 1 ? `${r[0]!.label}–${r.at(-1)!.short}` : r[0]!.label))
    .join(', ');
}

/** The speeds of its ports, slowest first, with how many there are. */
export const speedsOf = (face: SwitchFace): { speed: NicSpeed; count: number }[] =>
  NIC_SPEEDS.map((speed) => ({
    speed,
    count: face.ports.filter((p) => p.speed === speed).length,
  })).filter((x) => x.count > 0);

/** The same with their connectors: `8 × 1 GbE RJ45`, `4 × 10 GbE SFP+`. */
export const portKinds = (
  face: SwitchFace,
): { speed: NicSpeed; plug: SwitchPlug; count: number }[] =>
  NIC_SPEEDS.flatMap((speed) =>
    (['rj45', 'sfp'] as const).map((plug) => ({
      ...{ speed, plug },
      count: face.ports.filter((p) => p.speed === speed && p.plug === plug).length,
    })),
  ).filter((x) => x.count > 0);

/** For a table: every port with something in it, and the free ones between them as one row. */
export function portRows(face: SwitchFace): { from: FacePort; to: FacePort }[] {
  const out: { from: FacePort; to: FacePort }[] = [];
  for (const p of face.ports) {
    const row = out.at(-1);
    const same = row && !row.to.cable && row.to.group === p.group && row.to.speed === p.speed && row.to.plug === p.plug; // prettier-ignore
    if (!p.cable && same) row.to = p;
    else out.push({ from: p, to: p });
  }
  return out;
}

// ------------------------------------------------------------------- picture

const WIDTH = 760;
const PAD = 12;
const GAP = 4;
/** Between two groups of ports. */
const GROUP_GAP = 12;
const CELL_H = 52;
/** More columns than this get too narrow for a page: then the front goes on below. */
const COLUMNS = 14;
const SANS = "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"; // prettier-ignore

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The blocks in lines that fit on a page. */
function linesOf(blocks: readonly FrontBlock[]): FrontBlock[][] {
  const lines: FrontBlock[][] = [[]];
  let left = COLUMNS;
  for (const b of blocks)
    for (let i = 0; i < b.columns.length;) {
      if (left === 0) {
        lines.push([]);
        left = COLUMNS;
      }
      const columns = b.columns.slice(i, i + left);
      lines.at(-1)!.push({ ...b, columns });
      i += columns.length;
      left -= columns.length;
    }
  return lines;
}

/** The VLANs of a picture (portVlans.ts): what is drawn on a port, and the list below. */
export interface VlanPicture {
  marks: (cable: string) => { line: string | null; squares: string[]; more: boolean };
  list: { text: string; color: string }[];
  words: { line: string; square: string };
}

/** The front of a switch as a picture for the documents, in light colours. */
export function switchSvg(face: SwitchFace, locale: Locale = 'en', vlans?: VlanPicture): string {
  const M = MESSAGES[locale];
  const t = M.engine.switchFaces;
  const out: string[] = [];
  const text = (x: number, y: number, size: number, s: string, more = '') =>
    out.push(`<text x="${x.toFixed(1)}" y="${y}" font-size="${size}"${more}>${esc(s)}</text>`);
  const lines = linesOf(frontOf(face));
  // The same width in every line, as on the switch.
  const most = Math.max(...lines.map((l) => l.reduce((n, b) => n + b.columns.length, 0)));
  const gaps = Math.max(...lines.map((l) => l.length - 1));
  const w = Math.min(96, (WIDTH - 2 * PAD - (most - 1) * GAP - gaps * (GROUP_GAP - GAP)) / most);
  let y = PAD;
  for (const line of lines) {
    const named = line.some((b) => b.name);
    let x = PAD;
    for (const { name, columns } of line) {
      const wide = columns.length * (w + GAP) - GAP;
      if (name) text(x, y + 10, 10, fit(name, wide, 5.4), ' fill="#52525b"');
      columns.forEach((column, i) =>
        column.forEach((p, k) => {
          const c = p.cable;
          const left = x + i * (w + GAP);
          // One port alone stands where the counting starts.
          const row = face.fromBelow && column.length === 1 ? 1 : k;
          const top = y + (named ? 16 : 0) + row * (CELL_H + GAP);
          const look = !c
            ? 'fill="#fafafa" stroke="#d4d4d8"'
            : c.of === 'own'
              ? 'fill="#ffffff" stroke="#71717a" stroke-dasharray="3 2"'
              : 'fill="#e4e4e7" stroke="#71717a"';
          out.push(
            `<rect x="${left.toFixed(1)}" y="${top}" width="${w.toFixed(1)}" height="${CELL_H}" rx="2" ${look}/>`,
            `<rect x="${left.toFixed(1)}" y="${top}" width="${w.toFixed(1)}" height="4" rx="1" fill="${SPEED_COLOR[p.speed].light}"/>`,
          );
          text(left + 3, top + 13, 8, p.short, ' fill="#71717a"');
          text(left + w - 3, top + 13, 7.5, p.speed, ` text-anchor="end" fill="${p.slow ? '#b45309' : '#71717a'}"`); // prettier-ignore
          if (!c) return;
          const marks = vlans?.marks(c.key);
          const mark = (mx: number, my: number, mw: number, mh: number, color: string) =>
            out.push(`<rect x="${mx.toFixed(1)}" y="${my}" width="${mw.toFixed(1)}" height="${mh}" fill="${color}"/>`); // prettier-ignore
          if (marks?.line) mark(left + 0.5, top + CELL_H - 4, w - 1, 3.5, marks.line);
          marks?.squares.forEach((color, q) =>
            mark(left + 3 + q * 6, top + CELL_H - 10, 5, 5, color),
          );
          if (marks?.more) text(left + 3 + marks.squares.length * 6, top + CELL_H - 5, 8, '…');
          const bold = ' font-weight="600"';
          if (c.port) {
            text(left + 3, top + 26, 9.5, fit(c.device, w - 5, 5.8), bold);
            text(left + 3, top + 38, 8.5, fit(c.port, w - 5, 4.7));
            return;
          }
          const name = inTwoLines(c.device, Math.floor((w - 5) / 5.8));
          const number = name.number && ` ${name.number}`;
          const rest = name.rest && fit(name.rest, w - 5 - number.length * 5.8, 5.8);
          text(left + 3, top + 26, 9.5, fit(name.first, w - 5, 5.8), bold);
          if (rest || number) text(left + 3, top + 38, 9.5, (rest + number).trim(), bold);
        }),
      );
      x += wide + GROUP_GAP;
    }
    y += (named ? 16 : 0) + (face.oneRow ? 1 : 2) * (CELL_H + GAP) + GAP;
  }
  y += GAP;
  let x = PAD;
  const entry = (mark: string, label: string) => {
    out.push(`<rect x="${x.toFixed(1)}" y="${y}" width="10" height="10" rx="1" ${mark}/>`);
    text(x + 14, y + 9, 10, label, ' fill="#52525b"');
    x += 34 + label.length * 5.4;
  };
  for (const { speed, plug, count } of portKinds(face))
    entry(`fill="${SPEED_COLOR[speed].light}"`, `${count} × ${M.common.num(NIC_SPEED_LABEL[speed])} ${plugName(plug, speed)}`); // prettier-ignore
  if (face.ports.some((p) => p.cable?.of === 'own'))
    entry('fill="#ffffff" stroke="#71717a" stroke-dasharray="3 2"', t.own);
  if (vlans && vlans.list.length > 0) {
    y += 18;
    x = PAD;
    const items = [
      { text: vlans.words.line, color: '#52525b', high: 3.5 },
      { text: vlans.words.square, color: '#52525b', high: 5 },
      ...vlans.list.map((v) => ({ ...v, high: 10 })),
    ];
    for (const v of items) {
      const wide = 34 + v.text.length * 5.4;
      if (x > PAD && x + wide > WIDTH - PAD) {
        x = PAD;
        y += 15;
      }
      out.push(`<rect x="${x.toFixed(1)}" y="${y + (10 - v.high) / 2}" width="${v.high === 5 ? 5 : 10}" height="${v.high}" fill="${v.color}"/>`); // prettier-ignore
      text(x + 14, y + 9, 10, fit(v.text, WIDTH - 2 * PAD - 14, 5.4), ' fill="#52525b"');
      x += wide;
    }
  }
  const height = y + 10 + PAD;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="${SANS}" fill="#18181b"><rect width="${WIDTH}" height="${height}" fill="#ffffff"/><rect x="1" y="1" width="${WIDTH - 2}" height="${height - 2}" rx="4" fill="none" stroke="#a1a1aa"/>${out.join('')}</svg>`;
}

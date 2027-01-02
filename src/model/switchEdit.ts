// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, ServerRoom, SwitchId, UplinkSwitch } from './schema.ts';
import {
  actsAsOneWith,
  allSwitches,
  canLacp,
  canVlan,
  indexOfKey,
  letterOf,
  MAX_SWITCHES,
  networkSwitches,
  onlyForMaintenance,
  pairFrom,
  roomOfSwitch,
  switchId,
  switchIndex,
  switchKey,
  THIRD_SWITCH,
  uplinkOf,
} from './switches.ts';

/** What the user does with the switches of a design: more, fewer, and what each can do. Pure. */

type Config = ProjectConfig;
type SwitchSettings = Config['network']['switch'];
type Oob = Config['network']['oob'];

/** Without the settings that are not given: they are missing in the file, too. */
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const withNetwork = (c: Config, patch: Partial<Config['network']>): Config => ({
  ...c,
  network: clean({ ...c.network, ...patch }),
});
const withSwitch = (
  c: Config,
  patch: { [K in keyof SwitchSettings]?: SwitchSettings[K] | undefined },
) =>
  // prettier-ignore
  withNetwork(c, { switch: clean({ ...c.network.switch, ...patch }) as SwitchSettings });
const withOob = (c: Config, patch: { [K in keyof Oob]?: Oob[K] | undefined }): Config =>
  withNetwork(c, { oob: clean({ ...c.network.oob, ...patch }) as Oob });

/** Something beside remote maintenance is on the third switch, or meant for it. */
function thirdInUse(c: Config): boolean {
  const { network, backup, cluster, storage } = c;
  return (
    [backup.uplink, cluster.qdeviceUplink, storage.sharedUplink].includes('oob') ||
    Object.values(network.portSwitch ?? {}).includes('oob') ||
    Object.values(network.nodeSwitches ?? {}).some((x) => Object.values(x).includes('oob')) ||
    Object.entries(network.switch.own ?? {}).some(([id, x]) => x.with && (id === 'oob' || x.with === 'oob')) // prettier-ignore
  );
}

/** The third switch counts as one like the others as soon as it is more than for maintenance. */
export function tidy(c: Config): Config {
  const { oob, switch: sw } = c.network;
  if (oob.placement !== 'separate') return c;
  if (sw.third && oob.on === 'oob' && !thirdInUse(c))
    return withOob(withSwitch(c, { third: undefined }), { on: undefined });
  return c;
}
/** The third switch as one like the others; maintenance stays on it, with nothing else tagged. */
const asLikeOthers = (c: Config): Config =>
  onlyForMaintenance(c) ? withOob(withSwitch(c, { third: true }), { on: 'oob', vlan: null }) : c;

/** Which switches carry the networks. */
const flagsOf = (list: readonly number[]) => {
  const more = list.filter((i) => i > THIRD_SWITCH).length;
  return {
    redundantSwitches: list.includes(1),
    third: list.includes(THIRD_SWITCH) ? (true as const) : undefined,
    more: more || undefined,
  };
};

const roomsWith = (c: Config, room: (index: number) => ServerRoom): Config => {
  const more = Array.from({ length: c.network.switch.more ?? 0 }, (_, i) => room(THIRD_SWITCH + 1 + i)); // prettier-ignore
  const rooms: Config['rooms'] = {
    ...{ ...c.rooms, switches: [room(0), room(1)], oob: room(THIRD_SWITCH) },
    moreSwitches: more,
  };
  if (more.every((r) => r === 'a')) delete rooms.moreSwitches;
  return { ...c, rooms };
};

/** One more switch, with nothing on it yet; a second one takes half of the servers' cables. */
export function withOneMore(c: Config): Config {
  const there = allSwitches(c);
  if (there.length >= MAX_SWITCHES) return c;
  const list = networkSwitches(c);
  // The place of the second one is free where it was removed: with two or more there, a new one
  // comes behind them and nothing moves.
  const next =
    !there.includes(1) && (list.length < 2 || Math.max(...there) + 1 >= MAX_SWITCHES)
      ? 1
      : !there.includes(THIRD_SWITCH)
        ? THIRD_SWITCH
        : Math.max(THIRD_SWITCH, ...there) + 1;
  if (next >= MAX_SWITCHES) return c;
  return withSwitch(c, flagsOf([...list, next]));
}

/**
 * Without this switch: those after it move up, with everything said about them. What was on it is
 * arranged by StrataProx again.
 */
export function withoutSwitch(c: Config, index: number): Config {
  const there = allSwitches(c);
  if (there.length < 2 || !there.includes(index)) return c;
  const list = networkSwitches(c);
  const gone = switchId(index);
  // What it was there for goes over the others.
  const maintained =
    c.network.oob.placement === 'separate' && (c.network.oob.on ?? 'oob') === gone
      ? withOob(c, { placement: 'shared', on: undefined })
      : c;
  if (list.length === 1 && index === 0) return c;
  const left = list.filter((i) => i !== index);
  // One for remote maintenance only keeps its place; the others close the gap.
  const aside = onlyForMaintenance(c) && index !== THIRD_SWITCH;
  const to = Array.from({ length: MAX_SWITCHES }, (_, i) => i)
    .filter((i) => !(aside && i === THIRD_SWITCH))
    .slice(0, left.length);
  const moves = new Map<number, number | null>([[index, null]]);
  left.forEach((i, k) => moves.set(i, to[k]!));
  return lettersKept(c, renumbered(maintained, moves, to), moves);
}

/** Whoever has labelled the devices finds every one of them again: B stays B when A goes. */
function lettersKept(before: Config, after: Config, moves: Map<number, number | null>): Config {
  const from = new Map([...moves].flatMap(([a, b]) => (b === null ? [] : [[b, a] as const])));
  const plain = withSwitch(after, { letters: undefined });
  const letters = Object.fromEntries(
    allSwitches(after).flatMap((i) => {
      const letter = letterOf(before, from.get(i) ?? i);
      return letter === letterOf(plain, i) ? [] : [[switchId(i), letter] as const];
    }),
  );
  return Object.keys(letters).length > 0 ? withSwitch(plain, { letters }) : plain;
}

function renumbered(c: Config, moves: Map<number, number | null>, list: readonly number[]): Config {
  const at = (index: number): number | null => {
    const to = moves.get(index);
    return to === undefined ? index : to;
  };
  const idAt = (id: SwitchId): SwitchId | null => {
    const to = at(switchIndex(id));
    return to === null ? null : switchId(to);
  };
  const keyAt = (key: string): string | null => {
    const index = indexOfKey(key);
    const to = index === null ? null : at(index);
    return index === null ? key : to === null ? null : switchKey(to);
  };
  const keyed = <T>(o: Record<string, T> | undefined, key = keyAt): Record<string, T> | undefined =>
    o &&
    Object.fromEntries(
      Object.entries(o).flatMap(([k, v]) => {
        const now = key(k);
        return now === null ? [] : [[now, v] as const];
      }),
    );
  const pickAt = (pick: UplinkSwitch | null): UplinkSwitch | null => {
    if (pick === null) return null;
    const to = at(pick === 'a' ? 0 : pick === 'b' ? 1 : switchIndex(pick));
    return to === null ? null : uplinkOf(to);
  };
  const was = new Map(
    [...moves].flatMap(([from, to]) => (to === null ? [] : [[to, from] as const])),
  );
  const { network } = c;
  const { on } = network.oob;
  let next = withSwitch(c, {
    ...flagsOf(list),
    order: network.switch.order?.flatMap((id) => idAt(id) ?? []),
  });
  if (on) next = withOob(next, { on: idAt(on) ?? undefined });
  if (network.oob.hosts) next = withOob(next, { hosts: keyed(network.oob.hosts) });
  if (network.oob.given) next = withOob(next, { given: keyed(network.oob.given) });
  if (network.switch.partners)
    next = withSwitch(next, {
      partners: Object.fromEntries(
        Object.entries(network.switch.partners).flatMap(([a, b]) => {
          const [x, y] = [idAt(a as SwitchId), idAt(b)];
          return x && y ? [[x, y] as const] : [];
        }),
      ),
    });
  if (network.switch.drawn)
    next = withSwitch(next, { drawn: keyed(network.switch.drawn, (k) => idAt(k as SwitchId)) });
  // Each one goes on doing what it did, with those it did it with.
  const able = new Map<number, Ability>();
  let pair = false;
  for (const i of allSwitches(next)) {
    const from = was.get(i) ?? i;
    const before = actsAsOneWith(c, from).map(at).filter((x): x is number => x !== null && x < i).at(-1); // prettier-ignore
    if (i === 1 && before === 0) pair = true;
    able.set(i, {
      ...{ vlan: canVlan(c, from), lacp: canLacp(c, from) },
      with: before === undefined || (i === 1 && before === 0) ? null : switchId(before),
    });
  }
  next = withAbilities(next, able, pair);
  const portSwitch = Object.fromEntries(
    Object.entries(network.portSwitch ?? {}).flatMap(([ref, pick]) => {
      const single = pick === 'a' || pick === 'b';
      const to = at(pick === 'a' ? 0 : pick === 'b' ? 1 : switchIndex(pick));
      return to === null ? [] : [[ref, single && to < 2 ? uplinkOf(to) : switchId(to)] as const];
    }),
  );
  const nodeSwitches = Object.fromEntries(
    Object.entries(network.nodeSwitches ?? {}).flatMap(([node, all]) => {
      const left = Object.entries(all).flatMap(([ref, id]) => {
        const to = idAt(id);
        return to === null ? [] : [[ref, to] as const];
      });
      return left.length > 0 ? [[node, Object.fromEntries(left)] as const] : [];
    }),
  );
  const jackOn = Object.fromEntries(
    Object.entries(network.jackOn ?? {}).flatMap(([key, id]) => {
      const to = idAt(id);
      return to === null ? [] : [[key, to] as const];
    }),
  );
  next = withNetwork(next, {
    ...({ jackOn: Object.keys(jackOn).length > 0 ? jackOn : undefined } as object),
    ...{ nodeSwitches: Object.keys(nodeSwitches).length > 0 ? nodeSwitches : undefined } as object, // prettier-ignore
    ...{ portSwitch: Object.keys(portSwitch).length > 0 ? portSwitch : undefined } as object, // prettier-ignore
    naming: clean({ ...network.naming, devices: keyed(network.naming.devices) }) as typeof network.naming, // prettier-ignore
  });
  next = {
    ...next,
    cluster: { ...c.cluster, qdeviceUplink: pickAt(c.cluster.qdeviceUplink) },
    storage: {
      ...c.storage,
      sharedUplink: pickAt(c.storage.sharedUplink),
      extra: c.storage.extra.map((e) =>
        e.uplink ? { ...e, uplink: { ...e.uplink, pick: pickAt(e.uplink.pick) } } : e,
      ),
    },
    backup: { ...c.backup, uplink: pickAt(c.backup.uplink) },
  };
  if (network.router?.on) {
    const on = Object.fromEntries(
      Object.entries(network.router.on).flatMap(([key, id]) =>
        idAt(id) ? [[key, idAt(id)!]] : [],
      ),
    ) as NonNullable<typeof network.router.on>;
    next.network = { ...next.network, router: { ...network.router, on } };
  }
  if (network.devices)
    next.network = {
      ...next.network,
      // One that is gone from the design keeps its address, with the name it was added with.
      devices: network.devices.map(({ device, ...d }) => {
        const key = device === undefined ? null : keyAt(device);
        return key === null ? d : { ...d, device: key };
      }),
    };
  if (c.power.watts) next.power = clean({ ...c.power, watts: keyed(c.power.watts) });
  if (c.racks) next.racks = clean({ ...c.racks, place: keyed(c.racks.place), units: keyed(c.racks.units), feeds: keyed(c.racks.feeds) }); // prettier-ignore
  if (c.switchFaces) {
    const faces = keyed(c.switchFaces.faces, (k) => idAt(k as SwitchId)) ?? {};
    const items = c.switchFaces.own?.flatMap((o) => {
      const id = idAt(o.on);
      // A cable to a switch that is gone goes as well.
      const device = o.device === undefined ? undefined : keyAt(o.device);
      return id === null || device === null
        ? []
        : [{ ...o, on: id, ...(device !== undefined && { device }) }];
    });
    // The cables of their own management ports are called after them.
    for (const [k, f] of Object.entries(faces))
      if (f?.place)
        faces[k] = {
          ...f,
          place: keyed(f.place, (p) => (p.startsWith('oob/') ? (keyAt(p.slice(4)) === null ? null : `oob/${keyAt(p.slice(4))}`) : p))!, // prettier-ignore
        };
    if (Object.keys(faces).length === 0) delete next.switchFaces;
    else next.switchFaces = clean({ faces, own: items?.length ? items : undefined });
  }
  return tidy(roomsWith(next, (i) => roomOfSwitch(c, was.get(i) ?? i)));
}

export type SwitchPart =
  | 'name'
  | 'ports'
  | 'cables'
  | 'devices'
  | 'uplinks'
  | 'abilities'
  | 'maintenance'
  | 'rack'
  | 'room'
  | 'watts';

/** What somebody set on this switch: gone with it, however little is plugged in. */
export function switchParts(c: Config, index: number): SwitchPart[] {
  const id = switchId(index);
  const key = switchKey(index);
  const { network, racks, switchFaces, backup, cluster, storage } = c;
  const face = switchFaces?.faces[id];
  const pick = index < 2 ? uplinkOf(index) : id;
  const picks = [...Object.values(network.portSwitch ?? {}), ...Object.values(network.nodeSwitches ?? {}).flatMap((x) => Object.values(x)), backup.uplink, cluster.qdeviceUplink, storage.sharedUplink, ...storage.extra.map((e) => e.uplink?.pick), ...Object.values(network.router?.on ?? {})]; // prettier-ignore
  const said: Record<SwitchPart, boolean> = {
    name: !!network.naming.devices?.[key],
    ports: !!face,
    cables: Object.keys(face?.place ?? {}).length > 0,
    // A cable to another switch is none of somebody's devices.
    devices: !!switchFaces?.own?.some((o) => o.on === id && !o.far),
    uplinks: picks.some((x) => x === pick || x === id),
    abilities: !!network.switch.own?.[id],
    maintenance: network.oob.placement !== 'none' && maintenanceOf(c) === index,
    rack: [racks?.place, racks?.units, racks?.feeds].some((r) => r?.[key] !== undefined),
    room: roomOfSwitch(c, index) !== roomOfSwitch(c, 0),
    watts: c.power.watts?.[key] !== undefined,
  };
  return (Object.keys(said) as SwitchPart[]).filter((k) => said[k]);
}

/** Whether the design can do without this one. */
export const canGo = (c: Config, index: number): boolean => withoutSwitch(c, index) !== c;

/** Without all of these. From the last one on, as those behind a switch move up. */
export const withoutSwitches = (c: Config, list: readonly number[]): Config =>
  [...list].sort((a, b) => b - a).reduce(withoutSwitch, c);

/** So many switches: further ones at the end, or without the last ones. */
export function withSwitchCount(c: Config, count: number): Config {
  let next = c;
  for (let i = 0; i < MAX_SWITCHES && allSwitches(next).length < count; i++)
    next = withOneMore(next);
  for (let i = 0; i < MAX_SWITCHES && allSwitches(next).length > Math.max(1, count); i++)
    next = withoutSwitch(next, allSwitches(next).at(-1)!);
  return next;
}

/** Another thing this switch can do or no longer can; `with: null` = it acts as one with none. */
export function withAbility(
  c: Config,
  index: number,
  patch: { vlan?: boolean; lacp?: boolean; with?: number | null },
): Config {
  const base = patch.with != null ? [index, patch.with].reduce((x, i) => (i === THIRD_SWITCH ? asLikeOthers(x) : x), c) : c; // prettier-ignore
  const there = allSwitches(base);
  const { network } = base;
  const able = new Map<number, Ability>(
    there.map((i) => [
      i,
      {
        vlan: canVlan(base, i),
        lacp: canLacp(base, i),
        with: network.switch.own?.[switchId(i)]?.with ?? null,
      },
    ]),
  );
  let pair =
    network.switch.redundantSwitches &&
    network.switch.lacp8023ad &&
    actsAsOneWith(base, 0).includes(1);
  /** Nothing acts as one with it any more. */
  const alone = (i: number) => {
    able.get(i)!.with = null;
    for (const x of able.values()) if (x.with === switchId(i)) x.with = null;
    if (i < 2) pair = false;
  };
  const mine = able.get(index);
  if (!mine) return c;
  if (patch.vlan !== undefined) mine.vlan = patch.vlan;
  if (patch.lacp !== undefined) {
    mine.lacp = patch.lacp;
    if (!patch.lacp) alone(index);
    // The first two act as one as soon as both can: that is how a design with two begins.
    else if (index < 2 && network.switch.redundantSwitches && able.get(1 - index)?.lacp)
      pair = true;
  }
  if (patch.with !== undefined) {
    alone(index);
    const other = patch.with === null ? undefined : able.get(patch.with);
    if (other) {
      mine.lacp = true;
      other.lacp = true;
      if (index < 2 && patch.with! < 2) pair = true;
      else mine.with = switchId(patch.with!);
    }
  }
  return tidy(withAbilities(base, able, pair));
}

interface Ability {
  vlan: boolean;
  lacp: boolean;
  with: SwitchId | null;
}
/**
 * Writes down what each switch can do: what the first ones can is the rule, and the others say
 * where they differ. `pair`: the first two act as one.
 */
function withAbilities(c: Config, able: ReadonlyMap<number, Ability>, pair: boolean): Config {
  const first = c.network.switch.redundantSwitches ? [0, 1] : [0];
  const vlan8021q = first.every((i) => able.get(i)!.vlan);
  const lacp8023ad = first.length > 1 ? pair : able.get(0)!.lacp;
  const own = Object.fromEntries(
    [...able].flatMap(([i, x]) => {
      const differs = clean({
        vlan: x.vlan === vlan8021q ? undefined : x.vlan,
        lacp: x.lacp === lacp8023ad ? undefined : x.lacp,
        with: x.with ?? undefined,
      });
      return Object.keys(differs).length > 0 ? [[switchId(i), differs] as const] : [];
    }),
  );
  return withSwitch(c, {
    ...{ vlan8021q, lacp8023ad },
    own: Object.keys(own).length > 0 ? own : undefined,
  });
}

/** Where remote maintenance is plugged in: a switch, some of all, or it is not planned. */
export type Maintenance = 'none' | 'shared' | number;
export function maintenanceOf(c: Config): Maintenance {
  const { placement, on } = c.network.oob;
  return placement === 'separate' ? switchIndex(on ?? 'oob') : placement;
}
export function withMaintenance(c: Config, to: Maintenance): Config {
  const next = maintainedAt(c, to);
  // What has a cable to two switches keeps both: a further one is no reason to plug it in anew.
  const there = networkSwitches(next);
  const partners = Object.fromEntries(
    networkSwitches(c).flatMap((i) => {
      const old = pairFrom(c, i)[1]!;
      const stays = there.includes(i) && there.includes(old);
      return stays && pairFrom(next, i)[1] !== old ? [[switchId(i), switchId(old)] as const] : [];
    }),
  );
  return Object.keys(partners).length > 0
    ? withSwitch(next, { partners: { ...next.network.switch.partners, ...partners } })
    : next;
}
function maintainedAt(c: Config, to: Maintenance): Config {
  // The switch it was on stays: only its number says how many there are.
  const kept = onlyForMaintenance(c) && to !== THIRD_SWITCH ? withSwitch(c, { third: true }) : c;
  if (to === 'none' || to === 'shared') return withOob(kept, { placement: to, on: undefined });
  if (!allSwitches(c).includes(to)) return c;
  if (onlyForMaintenance(c) && to === THIRD_SWITCH) return c;
  return tidy(withOob(kept, { placement: 'separate', on: switchId(to) }));
}

/** These ports go to these switches, by turns; null = as StrataProx arranges them. */
export function withPortsOn(
  c: Config,
  ports: readonly { ref: string }[],
  switches: readonly number[] | null,
): Config {
  const needsThird = switches?.includes(THIRD_SWITCH) && ports.length > 1;
  const base = needsThird ? asLikeOthers(c) : c;
  const portSwitch = { ...base.network.portSwitch };
  ports.forEach(({ ref }, i) => {
    if (switches === null) delete portSwitch[ref];
    else {
      const to = switches[i % switches.length]!;
      portSwitch[ref] = ports.length === 1 ? uplinkOf(to) : switchId(to);
    }
  });
  const network = { ...base.network, portSwitch };
  if (Object.keys(portSwitch).length === 0) Reflect.deleteProperty(network, 'portSwitch');
  return tidy({ ...base, network });
}
/** The same for a port that needs a fast switch: the third one is then no longer only for maintenance. */
export const withThirdLikeOthers = asLikeOthers;

/** The room a switch stands in. */
export function withSwitchRoom(c: Config, index: number, room: ServerRoom): Config {
  return roomsWith(c, (i) => (i === index ? room : roomOfSwitch(c, i)));
}

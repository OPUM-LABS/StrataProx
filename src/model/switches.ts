// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { NIC_SPEED_GBPS } from './derive.ts';
import { SWITCH_IDS, type NicSpeed, type ProjectConfig, type ServerRoom, type SwitchId, type UplinkSwitch } from './schema.ts'; // prettier-ignore

/**
 * The switches of a design. Each has a number that stays the same: 0 and 1 are the two the servers
 * are plugged into unless somebody says otherwise, 2 is the third one, which can be there for
 * remote maintenance alone, and from 3 on they are further ones. Their letters follow from which
 * of them there are. Pure.
 */

export const MAX_SWITCHES = SWITCH_IDS.length;
/** The number of the third switch, whose ID is `oob`. */
export const THIRD_SWITCH = 2;

type WithSwitches = Pick<ProjectConfig, 'network'>;

export const switchId = (index: number): SwitchId => SWITCH_IDS[index]!;
export const switchIndex = (id: SwitchId): number => SWITCH_IDS.indexOf(id);
/** Its key among the devices: names, racks and rooms go by it. */
export const switchKey = (index: number): string =>
  index === THIRD_SWITCH ? 'oob' : `switch-${index}`;
/** The number of the switch with this key; null = it is none. */
export function indexOfKey(key: string): number | null {
  if (key === 'oob') return THIRD_SWITCH;
  const m = /^switch-([0-7])$/.exec(key);
  return m && m[1] !== String(THIRD_SWITCH) ? Number(m[1]) : null;
}

/** The third switch is there for remote maintenance and nothing else the plan knows. */
export const onlyForMaintenance = ({ network }: WithSwitches): boolean =>
  network.oob.placement === 'separate' &&
  network.oob.on === undefined &&
  network.switch.third !== true;

/** The switches that carry the networks of the servers, by number. */
export function networkSwitches({ network }: WithSwitches): number[] {
  const { redundantSwitches, third, more = 0 } = network.switch;
  return [
    0,
    ...(redundantSwitches ? [1] : []),
    ...(third ? [THIRD_SWITCH] : []),
    ...Array.from({ length: more }, (_, i) => THIRD_SWITCH + 1 + i),
  ];
}

/** Every switch there is, by number. */
export const allSwitches = (config: WithSwitches): number[] =>
  onlyForMaintenance(config)
    ? [...networkSwitches(config), THIRD_SWITCH].sort((a, b) => a - b)
    : networkSwitches(config);

/** A, B, C …: counted over those there are. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function letterOf(config: WithSwitches, index: number): string {
  const there = allSwitches(config);
  const kept = config.network.switch.letters;
  if (!kept) return ALPHABET[Math.max(0, there.indexOf(index)) || (there.includes(index) ? 0 : index)] ?? String(index + 1); // prettier-ignore
  // The others keep theirs when one goes, and a new one gets a letter none has had.
  const used = new Set(Object.values(kept));
  const out = new Map<number, string>();
  there.forEach((i, at) => {
    const free = used.has(ALPHABET[at]!) ? ALPHABET[ALPHABET.indexOf([...used].sort().at(-1)!) + 1] : ALPHABET[at]; // prettier-ignore
    const letter = kept[switchId(i)] ?? free ?? String(i + 1);
    used.add(letter);
    out.set(i, letter);
  });
  return out.get(index) ?? ALPHABET[index] ?? String(index + 1);
}

/** What a switch can do. */
/** Not one of the switches can tell two networks on one port apart. */
export const noVlansAtAll = (c: ProjectConfig): boolean =>
  !c.network.switch.vlan8021q && networkSwitches(c).every((i) => !canVlan(c, i));
export const canVlan = ({ network }: WithSwitches, index: number): boolean =>
  network.switch.own?.[switchId(index)]?.vlan ?? network.switch.vlan8021q;
export const canLacp = ({ network }: WithSwitches, index: number): boolean =>
  network.switch.own?.[switchId(index)]?.lacp ?? network.switch.lacp8023ad;

/**
 * The switches this one acts as one with (MLAG or stacking), itself among them. The first two do
 * when bonds use both of their links at once.
 */
export function actsAsOneWith(config: WithSwitches, index: number): number[] {
  const { network } = config;
  const there = networkSwitches(config);
  const pairs = there.flatMap((a) => {
    const other = network.switch.own?.[switchId(a)]?.with;
    return other !== undefined && there.includes(switchIndex(other))
      ? [[a, switchIndex(other)] as const]
      : [];
  });
  if (network.switch.redundantSwitches && network.switch.lacp8023ad) pairs.push([0, 1]);
  const out = new Set([index]);
  for (const at of out)
    for (const [a, b] of pairs) {
      if (a === at) out.add(b);
      if (b === at) out.add(a);
    }
  return [...out].sort((a, b) => a - b);
}

/** Every group of two or more that act as one. */
export const actingAsOne = (config: WithSwitches): number[][] =>
  networkSwitches(config)
    .map((i) => actsAsOneWith(config, i))
    .filter((g, i, all) => g.length > 1 && all.findIndex((x) => x[0] === g[0]) === i);

/** Whether a bond to these switches can use all of its links at once. */
export const lacpAcross = (config: WithSwitches, switches: readonly number[]): boolean =>
  switches.every((i) => canLacp(config, i)) &&
  switches.every((i) => actsAsOneWith(config, switches[0]!).includes(i));

/** The switch somebody picked; null = nobody did, or it is gone. */
export function pickedIndex(
  config: WithSwitches,
  pick: UplinkSwitch | SwitchId | null | undefined,
): number | null {
  if (!pick) return null;
  const index = pick === 'a' ? 0 : pick === 'b' ? 1 : switchIndex(pick);
  return networkSwitches(config).includes(index) ? index : null;
}

/** Whether a port of this speed goes into a switch for remote maintenance: they are slow. */
export const fitsMaintenance = (config: WithSwitches, speed: NicSpeed): boolean =>
  onlyForMaintenance(config) && NIC_SPEED_GBPS[speed] <= 2.5;

/**
 * The switch each port of a link was given by hand, in their order; null = by nobody. `node`: as it
 * is for this server, whose ports can go elsewhere than those of the others.
 */
export function pickedFor(
  config: WithSwitches,
  members: readonly { ref: string; speed: NicSpeed }[],
  node?: number,
): (number | null)[] {
  const own = node === undefined ? undefined : config.network.nodeSwitches?.[String(node)];
  const alone = members.length === 1;
  return members.map(({ ref, speed }) => {
    const pick = own?.[ref] ?? config.network.portSwitch?.[ref];
    if (pick === 'oob' && onlyForMaintenance(config))
      return alone && fitsMaintenance(config, speed) ? THIRD_SWITCH : null;
    return !alone && (pick === 'a' || pick === 'b') ? null : pickedIndex(config, pick);
  });
}

/** Where the ports of a bond go: as picked, else to the first two by turns. */
export const bondSwitches = (
  config: WithSwitches,
  members: readonly { ref: string; speed: NicSpeed }[],
  node?: number,
): number[] =>
  pickedFor(config, members, node).map(
    (pick, i) => pick ?? (config.network.switch.redundantSwitches ? i % 2 : 0),
  );
export const uplinkOf = (index: number): UplinkSwitch =>
  index === 0 ? 'a' : index === 1 ? 'b' : (switchId(index) as UplinkSwitch);

/**
 * The two switches of something with a cable to two, beginning with this one: the one it acts as
 * one with, else the other of the first two, else the one beside it.
 */
export function pairFrom(config: WithSwitches, first: number): number[] {
  if (first < THIRD_SWITCH) return [0, 1];
  const there = networkSwitches(config);
  const kept = config.network.switch.partners?.[switchId(first)];
  if (kept && there.includes(switchIndex(kept))) return [first, switchIndex(kept)];
  const partner =
    actsAsOneWith(config, first).find((i) => i !== first) ??
    there.find((i) => i > first) ??
    there.findLast((i) => i >= THIRD_SWITCH && i !== first) ??
    0;
  return [first, partner];
}

/** The room of a switch. */
export function roomOfSwitch({ rooms }: Pick<ProjectConfig, 'rooms'>, index: number): ServerRoom {
  if (index === THIRD_SWITCH) return rooms.oob;
  if (index > THIRD_SWITCH) return rooms.moreSwitches?.[index - THIRD_SWITCH - 1] ?? 'a';
  return rooms.switches[index === 1 ? 1 : 0];
}

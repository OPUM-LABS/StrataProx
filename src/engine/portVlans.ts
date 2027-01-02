// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement, maintenanceNet } from '../model/maintenance.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig, SwitchId, TrafficRole } from '../model/schema.ts';
import { indexOfKey, onlyForMaintenance, switchId, switchIndex } from '../model/switches.ts';
import { vlanKey } from '../model/vlanColors.ts';
import { networkOfDevice, planDevices } from './addressPlan.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { networkRows } from './networks.ts';
import type { Plugged, SwitchFace, VlanPicture } from './switchFaces.ts';
import { oobPlan } from './oobPlan.ts';
import { runsBetween, switchPairs } from './switchNet.ts';
import { deviceVlan } from './switchPortPlan.ts';

/** Which VLANs run on a port of a switch, and the colour of each. Pure. */

export interface PortVlans {
  /** 'native' = without a number; null = everything is tagged. */
  untagged: number | 'native' | null;
  /** Ascending. */
  tagged: number[];
}
/** By switch, then by cable. */
export type VlansAt = ReadonlyMap<SwitchId, ReadonlyMap<string, PortVlans>>;

export interface PlanVlan {
  /** Its number, or `native`. */
  key: string;
  /** The networks in it. */
  names: string[];
  color: string;
  /** Somebody chose the colour. */
  chosen: boolean;
  /** Only on ports of the switches: no network of the design. */
  further?: true;
}

/**
 * Any two can be told apart, also with red-green blindness, on a light and on a dark ground; what
 * belongs together has two shades of one colour. The number is in the list, on the card of the port
 * and in its hint all the same.
 */
export const VLAN_COLOR: Record<TrafficRole | 'oob' | 'native', string> = {
  management: '#296904',
  corosync0: '#8a435b',
  corosync1: '#cb8a8c',
  storage: '#4076f5',
  storage2: '#1f3f9c',
  cephPublic: '#861ccb',
  cephCluster: '#ab8efe',
  migration: '#5dacba',
  backup: '#7a5c00',
  vm: '#e57000',
  oob: '#6b4a2f',
  native: '#94a3b8',
};
/** Of the further networks for VMs, by turns. */
const MORE = ['#c21628', '#0f766e', '#c9557e', '#6d8f00', '#a05fc4', '#1e5a8a'];

/** VLANs somebody named or put on a port, ascending. */
export function furtherVlans({ network }: ProjectConfig): number[] {
  const links = [network, ...Object.values(network.nodePorts ?? {})].flatMap((x) => x.portLayout ?? []); // prettier-ignore
  const found = [
    ...Object.keys(network.vlanNames ?? {}).map(Number),
    ...Object.values(network.portVlans ?? {}).flatMap((v) => [...v.tagged, v.untagged]),
    ...links.flatMap((l) => [...(l.vlans ?? []), l.native]),
  ];
  return [...new Set(found.filter((v) => typeof v === 'number'))].sort((a, b) => a - b);
}

/** Every VLAN of the plan, those of the servers first, each once. */
export function planVlans(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): PlanVlan[] {
  const M = MESSAGES[locale];
  const { addressing, stack, sdn, guestVlans, oob, vlanColors: own } = config.network;
  const out = new Map<string, PlanVlan>();
  const add = (vlan: number | null, name: string, usual: string) => {
    const key = vlanKey(vlan);
    const there = out.get(key);
    if (there) {
      if (!there.names.includes(name)) there.names.push(name);
      return;
    }
    const color = own?.[key] ?? (vlan === null ? VLAN_COLOR.native : usual);
    out.set(key, { key, names: [name], color, chosen: own?.[key] !== undefined });
  };
  // With the name it has in the SDN, whose first network it is.
  const main = stack === 'linux' ? sdn.vnets.find((v) => v.id === sdn.mainVnet)?.alias : '';
  for (const r of networkRows(config, plan))
    // On the cables between the servers it reaches no switch.
    if (r.kind === 'own' && r.link !== 'mesh')
      add(addressing.vlans[r.role].id, (r.role === 'vm' && main) || M.common.labels.trafficRole[r.role], VLAN_COLOR[r.role]); // prettier-ignore
  if (stack === 'sdn' && sdn.zoneType === 'vlan')
    // The first one is the network of the VMs.
    sdn.vnets.forEach((v, i) =>
      add(v.tag, v.alias || v.id, i === 0 ? VLAN_COLOR.vm : MORE[(i - 1) % MORE.length]!),
    );
  const before = stack === 'sdn' ? sdn.vnets.length : 0;
  (guestVlans ?? []).forEach((v, i) =>
    add(v.vlan, v.name || `VLAN ${v.vlan}`, MORE[(before + i) % MORE.length]!),
  );
  (config.network.serverNets ?? []).forEach((n, i) =>
    add(n.vlan, n.name || `VLAN ${n.vlan}`, MORE[(i + 3) % MORE.length]!),
  );
  if (oob.placement !== 'none' && !inManagement(config))
    add(onlyForMaintenance(config) ? null : oob.vlan, M.wizard.network.oobNetwork, VLAN_COLOR.oob);
  // What the VMs of a further bridge send without a tag, where somebody has said its number.
  for (const l of [config.network, ...Object.values(config.network.nodePorts ?? {})].flatMap(
    (x) => x.portLayout ?? [],
  )) {
    // prettier-ignore
    const bridge = config.network.bridges?.find((b) => b.name === l.bridge);
    if (bridge && typeof l.native === 'number' && !out.has(String(l.native)))
      add(l.native, bridge.note || bridge.name, MORE[l.native % MORE.length]!);
  }
  // Those that are only on ports: nothing of the design runs in them.
  for (const v of furtherVlans(config)) {
    if (out.has(String(v))) continue;
    const name = config.network.vlanNames?.[String(v)] ?? '';
    const color = own?.[String(v)] ?? MORE[v % MORE.length]!;
    out.set(String(v), { key: String(v), names: name ? [name] : [], color, chosen: own?.[String(v)] !== undefined, further: true }); // prettier-ignore
  }
  return [...out.values()];
}

/** The colour of a VLAN, also of one that is only on a port. */
export function vlanColorOf(config: ProjectConfig, plan: NetworkPlan): (key: string) => string {
  const known = new Map(planVlans(config, plan).map((v) => [v.key, v.color]));
  return (key) =>
    known.get(key) ??
    config.network.vlanColors?.[key] ??
    (key === 'native' ? VLAN_COLOR.native : MORE[Number(key) % MORE.length]!);
}

/** A free port of a switch in `network.portVlans`. */
export const freePortKey = (on: SwitchId, port: number): string => `port/${on}/${port}`;

/**
 * What somebody chose for a cable, with what has to be there: the network its device is in goes
 * tagged where another one was made the untagged one.
 */
export function withChoice(
  needs: PortVlans | null,
  chosen: PortVlans | undefined,
): PortVlans | null {
  if (!chosen) return needs;
  const tagged = new Set(chosen.tagged);
  for (const v of needs?.tagged ?? []) tagged.add(v);
  let { untagged } = chosen;
  const must = needs?.untagged ?? null;
  if (must === 'native') untagged = 'native';
  else if (must !== null && untagged !== must) tagged.add(must);
  if (typeof untagged === 'number') tagged.delete(untagged);
  return { untagged, tagged: [...tagged].sort((a, b) => a - b) };
}

/** All cables between two switches, in `network.portVlans`: they carry the same. */
export const linkKey = (a: SwitchId, b: SwitchId): string =>
  `link/${[switchIndex(a), switchIndex(b)].sort((x, y) => x - y).join('-')}`;

export const listOf = (v: PortVlans): (number | 'native')[] => [
  ...(v.untagged === null ? [] : [v.untagged]),
  ...v.tagged,
];

/** What runs on each port something is plugged into; what the plan does not know is left out. */
export function portVlans(
  config: ProjectConfig,
  plan: NetworkPlan,
  faces: readonly SwitchFace[],
  /** Only what has to be there, whatever somebody chose. */
  needed = false,
): VlansAt {
  const { oob } = config.network;
  const chosen = needed || !config.network.switch.vlan8021q ? {} : (config.network.portVlans ?? {});
  const devices = planDevices(config, plan);
  const storages = planStorages(config);
  const access = (vlan: number | 'native' | null): PortVlans => ({
    untagged: vlan ?? 'native',
    tagged: [],
  });
  const ofDevice = (device: string): PortVlans | null => {
    const mine = (config.network.devices ?? []).find((o) => o.id === device || o.device === device);
    const store = storages.find((p) => new RegExp(`^(?:nas|san)-${p.id}[AB]?$`).test(device));
    const key = mine?.id ?? (store ? (store.main ? 'main' : `extra-${store.index}`) : device);
    const d = devices.find((x) => x.key === key || (store && x.key.startsWith(`${key}-`)));
    const network = d && networkOfDevice(plan, d, config);
    if (network) return access(deviceVlan(config, network));
    return d?.place && d.place.network !== 'outside' ? access(d.place.vlan) : null;
  };
  const direct = (c: Plugged): PortVlans | null => {
    if (c.row) return { untagged: c.row.untagged, tagged: c.row.tagged };
    if (c.of === 'mgmt') return access(maintenanceNet(config).id);
    const item = c.of === 'own' && config.switchFaces?.own?.find((o) => o.id === c.key);
    return item && item.device ? ofDevice(item.device) : null;
  };
  const at = new Map<SwitchId, Map<string, PortVlans>>();
  const on = new Map<SwitchId, Set<number | 'native'>>();
  for (const f of faces) {
    const mine = new Map<string, PortVlans>();
    for (const c of f.cables) {
      const needs = direct(c);
      const port = c.of === 'own' && !needs && f.ports.find((p) => p.cable?.key === c.key);
      // Something without a network of its own is in those of the port.
      const v = withChoice(needs, chosen[c.key] ?? (port ? chosen[freePortKey(f.id, port.number)] : undefined)); // prettier-ignore
      if (v && !c.far && c.of !== 'server') mine.set(c.key, v);
      else if (needs) mine.set(c.key, needs);
    }
    for (const p of f.ports) {
      const key = freePortKey(f.id, p.number);
      if (!p.cable && chosen[key]) mine.set(key, chosen[key]);
    }
    at.set(f.id, mine);
    on.set(f.id, new Set([...mine.values()].flatMap(listOf)));
  }
  // A switch that is managed in-band is in that network itself, also with nothing plugged in.
  if (oob.placement !== 'none')
    for (const p of oobPlan(config).ports)
      if (!p.cabled && p.address && indexOfKey(p.id) !== null)
        on.get(switchId(indexOfKey(p.id)!))?.add(maintenanceNet(config).id ?? 'native');
  // Between two switches runs what is needed on both sides, also behind a further switch.
  const pairs = switchPairs(config);
  const everywhere = new Set([...on.values()].flatMap((x) => [...x]));
  const holders = new Map([...everywhere].map((x) => [x, new Set([...on].flatMap(([id, has]) => (has.has(x) ? [switchIndex(id)] : [])))])); // prettier-ignore
  for (const f of faces)
    for (const c of f.cables) {
      if (!c.far || !on.has(c.far.on)) continue;
      const pair = [switchIndex(f.id), switchIndex(c.far.on)] as const;
      const both = [...everywhere].filter((x) => runsBetween(pairs, pair, holders.get(x)!));
      const tagged = both.filter((x) => x !== 'native').sort((a, b) => a - b);
      const needs = both.length > 0 ? { untagged: both.includes('native') ? ('native' as const) : null, tagged } : null; // prettier-ignore
      // The same on both ends, and on every cable between the two.
      const v = withChoice(needs, chosen[linkKey(f.id, c.far.on)]);
      if (v) at.get(f.id)!.set(c.key, v);
    }
  return at;
}

/** Why a VLAN cannot be set like that on a cable that is not one of the servers. */
export type NoCableVlan =
  /** What is plugged in is in it. */
  | 'needed'
  /** It has no number, so it cannot be tagged. */
  | 'noNumber';

/** One VLAN of a port, untagged, tagged or not at all (null); what was untagged goes tagged. */
export function changedVlans(
  now: PortVlans | undefined,
  needs: PortVlans | undefined,
  vlan: number | 'native' | null,
  as: 'untagged' | 'tagged' | null,
): PortVlans | { no: NoCableVlan } {
  const v = now ?? { untagged: null, tagged: [] };
  const must = needs ? listOf(needs) : [];
  /** `null` = nothing is untagged any more. */
  if (vlan === null) {
    if (v.untagged === 'native') return must.includes('native') ? { no: 'noNumber' } : { ...v, untagged: null }; // prettier-ignore
    return v.untagged === null ? v : { untagged: null, tagged: sorted([...v.tagged, v.untagged]) };
  }
  if (as === null) {
    if (must.includes(vlan)) return { no: 'needed' };
    return { untagged: v.untagged === vlan ? null : v.untagged, tagged: v.tagged.filter((x) => x !== vlan) }; // prettier-ignore
  }
  if (as === 'untagged') {
    if (vlan !== 'native' && must.includes('native')) return { no: 'noNumber' };
    const before = typeof v.untagged === 'number' && v.untagged !== vlan ? [v.untagged] : [];
    return { untagged: vlan, tagged: sorted([...v.tagged, ...before].filter((x) => x !== vlan)) };
  }
  if (vlan === 'native') return { no: 'noNumber' };
  return { untagged: v.untagged === vlan ? null : v.untagged, tagged: sorted([...v.tagged, vlan]) };
}
const sorted = (list: readonly number[]) => [...new Set(list)].sort((a, b) => a - b);

const same = (a: PortVlans | undefined, b: PortVlans | undefined) =>
  (a?.untagged ?? null) === (b?.untagged ?? null) && (a?.tagged.join() ?? '') === (b?.tagged.join() ?? ''); // prettier-ignore

/** What somebody chose for these cables or ports; nothing is kept of what is there anyway. */
export function withPortVlans(
  c: ProjectConfig,
  keys: readonly string[],
  to: PortVlans | null,
  needs?: PortVlans,
): ProjectConfig {
  const portVlans = { ...c.network.portVlans };
  for (const key of keys)
    if (to && !same(to, needs)) portVlans[key] = to;
    else delete portVlans[key];
  const network = { ...c.network, portVlans };
  if (Object.keys(portVlans).length === 0) Reflect.deleteProperty(network, 'portVlans');
  return { ...c, network };
}

/** Of these VLANs those that run on the port; undefined = none of them does. */
export function onlyVlans(
  v: PortVlans | undefined,
  only: ReadonlySet<string>,
): PortVlans | undefined {
  if (!v || !listOf(v).some((x) => only.has(vlanKey(x)))) return undefined;
  return {
    untagged: v.untagged !== null && only.has(vlanKey(v.untagged)) ? v.untagged : null,
    tagged: v.tagged.filter((x) => only.has(String(x))),
  };
}

/** So many tagged ones are drawn on a port; of more, the last mark says that there are others. */
const MOST = 7;

/** What is drawn on a port: a line for the untagged VLAN, a square for each tagged one. */
export function vlanMarks(
  v: PortVlans | undefined,
  colorOf: (key: string) => string,
): { line: string | null; squares: string[]; more: boolean } {
  if (!v) return { line: null, squares: [], more: false };
  const more = v.tagged.length > MOST;
  return {
    line: v.untagged === null ? null : colorOf(vlanKey(v.untagged)),
    squares: v.tagged.slice(0, more ? MOST - 1 : MOST).map((x) => colorOf(String(x))),
    more,
  };
}

/** The same for the picture of a switch in the documents: only the VLANs that are on it. */
export function vlanPicture(
  config: ProjectConfig,
  plan: NetworkPlan,
  at: VlansAt,
  face: SwitchFace,
  locale: Locale,
): VlanPicture {
  const t = MESSAGES[locale].wizard.faces.vlans;
  const colorOf = vlanColorOf(config, plan);
  const mine = at.get(face.id);
  const plugged = face.ports.flatMap((p) => (p.cable ? (mine?.get(p.cable.key) ?? []) : []));
  const here = new Set(plugged.flatMap(listOf).map(vlanKey));
  return {
    marks: (cable) => vlanMarks(mine?.get(cable), colorOf),
    list: planVlans(config, plan, locale)
      .filter((v) => here.has(v.key))
      .map((v) => ({
        text: [v.key === 'native' ? t.native : `VLAN ${v.key}`, v.names.join(', ')].filter(Boolean).join(': '), // prettier-ignore
        color: v.color,
      })),
    words: { line: t.line, square: t.square },
  };
}

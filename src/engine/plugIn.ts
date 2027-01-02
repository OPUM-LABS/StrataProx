// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { NicSpeed } from '../model/schema.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, switchRoom } from '../model/derive.ts';
import { upsRooms } from '../model/ups.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig, RouterConfig, SwitchFacesConfig, SwitchId } from '../model/schema.ts';
import { withUplink } from '../model/storageEdit.ts';
import { allSwitches, networkSwitches, switchId, switchIndex, switchKey, uplinkOf } from '../model/switches.ts'; // prettier-ignore
import { deviceCables, peerPairs, plainLinks } from './cables.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { portVlans } from './portVlans.ts';
import { routerCables } from './switchFailure.ts';
import { switchesApart } from './switchNet.ts';
import { withPortOnAll, withServerPortOn } from './serverCabling.ts';
import { asDrawn, cableName, switchFaces, withCableAt, withDrawn, withItem, withoutItems, type FacePort, type Plugged, type SwitchFace } from './switchFaces.ts'; // prettier-ignore
import { devicesThere, otherSwitches, type DeviceHere } from './switchItems.ts';

/** What can go into a free port of a switch: everything the project knows that stands there. Pure. */

export interface Elsewhere {
  /** The switch it is on now. */
  face: SwitchFace;
  cable: Plugged;
  /** '' = it has none. */
  port: string;
}
export interface PlugChoices {
  /** On this switch already: it moves to the port. */
  here: Plugged[];
  /** On another one, and can come here. */
  elsewhere: Elsewhere[];
  switches: DeviceHere[];
  /** One more cable of a device. */
  devices: DeviceHere[];
  /** Only a name: devices somebody noted beside the design. */
  names: string[];
}

const portOf = (face: SwitchFace, key: string): string =>
  face.ports.find((p) => p.cable?.key === key)?.label ?? '';

/** The planned devices whose single cable can go to a switch somebody picks. */
function movable(config: ProjectConfig, plan: NetworkPlan): Set<string> {
  const picks = new Set(['pbs', 'veeam', 'qdevice', 'nas', 'san']);
  return new Set(
    deviceCables(config, plan).flatMap((r) =>
      r.count === 1 && picks.has(r.device!) ? [`${r.key}/1`] : [],
    ),
  );
}

export function plugChoices(
  config: ProjectConfig,
  plan: NetworkPlan,
  faces: readonly SwitchFace[],
  face: SwitchFace,
  locale: Locale,
  /** Of the devices noted by hand, under Security. */
  noted: readonly string[] = [],
): PlugChoices {
  const index = switchIndex(face.id);
  const here = networkSwitches(config).includes(index);
  const can = here ? movable(config, plan) : new Set<string>();
  const items = new Set((config.switchFaces?.own ?? []).flatMap((o) => (o.far ? [] : [o.id])));
  const devices = devicesThere(config, locale);
  const known = new Set([
    ...devices.map((d) => d.name),
    ...faces.flatMap((f) => f.cables.map((c) => c.device)),
  ]);
  return {
    here: face.cables,
    elsewhere: faces
      .filter((f) => f.id !== face.id)
      .flatMap((f) =>
        f.cables
          .filter((c) => can.has(c.key) || items.has(c.key) || (here && isRouterCable(c.key)))
          .map((cable) => ({ face: f, cable, port: portOf(f, cable.key) })),
      ),
    switches: otherSwitches(config, index, locale),
    devices,
    names: [...new Set(noted)].filter((n) => !known.has(n)),
  };
}

const placeIn = (c: ProjectConfig, face: SwitchFace, key: string, port: number): ProjectConfig => ({
  ...c,
  switchFaces: withCableAt(withDrawn(c.switchFaces, face), face, key, port),
});
const without = (all: SwitchFacesConfig, face: SwitchFace, key: string): SwitchFacesConfig => {
  const at = all.faces[face.id];
  if (at?.place?.[key] === undefined) return all;
  const place = { ...at.place };
  delete place[key];
  return { ...all, faces: { ...all.faces, [face.id]: { ...at, place } } };
};

type RouterCable = keyof NonNullable<RouterConfig['on']>;
const isRouterCable = (key: string): key is RouterCable => /^router(?:-2|\/2)?$/.test(key);

/** This cable of the firewall or router goes to this switch; the others stay where they are. */
function withRouterOn(c: ProjectConfig, key: RouterCable, to: SwitchId): ProjectConfig {
  const { router } = c.network;
  if (!router) return c;
  const put = (on: NonNullable<RouterConfig['on']>): ProjectConfig => {
    const next = { ...router, on };
    if (Object.keys(on).length === 0) delete (next as RouterConfig).on;
    return { ...c, network: { ...c.network, router: next } };
  };
  const on = { ...router.on };
  delete on[key];
  const plain = put(on);
  // Where it goes anyway nothing is noted.
  const usual = routerCables(plain).find((x) => x.key === key)?.switch;
  return usual === switchIndex(to) ? plain : put({ ...on, [key]: to });
}

/** What hangs on another switch comes to this one, into this port. */
export function withMovedHere(
  c: ProjectConfig,
  { face: from, cable }: Elsewhere,
  face: SwitchFace,
  port: number,
): ProjectConfig {
  // The one it leaves keeps the ports it is drawn with.
  let next: ProjectConfig = { ...c, switchFaces: withDrawn(withDrawn(c.switchFaces, face), from) };
  next.switchFaces = without(next.switchFaces!, from, cable.key);
  const pick = uplinkOf(switchIndex(face.id));
  const device = cable.key.split('/')[0]!;
  const store = planStorages(c).find((p) => device === `nas-${p.id}` || device === `san-${p.id}`);
  if (next.switchFaces.own?.some((o) => o.id === cable.key))
    next.switchFaces = {
      ...next.switchFaces,
      own: next.switchFaces.own.map((o) => (o.id === cable.key ? { ...o, on: face.id } : o)),
    };
  else if (store) next = withUplink(next, store, { dual: false, pick });
  else if (isRouterCable(cable.key)) next = withRouterOn(next, cable.key, face.id);
  else if (device === 'qdevice')
    next = { ...next, cluster: { ...next.cluster, qdeviceDualUplink: false, qdeviceUplink: pick } };
  else next = { ...next, backup: { ...next.backup, dualUplink: false, uplink: pick } };
  return placeIn(next, face, cable.key, port);
}

/** One more cable of a device, or of something with this name only. */
export function withDeviceAt(
  all: SwitchFacesConfig,
  face: SwitchFace,
  port: number,
  what: { device: string } | { name: string },
): SwitchFacesConfig {
  const { next, id } = withItem(all, face, port);
  return { ...next, own: next.own!.map((o) => (o.id === id ? { ...o, ...what } : o)) };
}

/** The best free port for the other end: as fast as this one, else the next one; the last of them. */
function endOf(there: SwitchFace, here: FacePort): FacePort | undefined {
  const gbps = (p: FacePort) => NIC_SPEED_GBPS[p.speed];
  const free = there.ports.filter((p) => !p.cable);
  const far = (p: FacePort) => Math.abs(Math.log2(gbps(p) / gbps(here)));
  const least = Math.min(...free.map(far));
  return free.findLast((p) => far(p) === least);
}

/** A cable to another switch: into this port, and into a free one over there. */
export function withLinkAt(
  all: SwitchFacesConfig,
  face: SwitchFace,
  port: FacePort,
  there: SwitchFace,
): SwitchFacesConfig {
  const one = withItem(all, face, port.number);
  const two = withItem(withDrawn(one.next, there), there, endOf(there, port)?.number);
  const [here, far] = [switchKey(switchIndex(face.id)), switchKey(switchIndex(there.id))];
  return {
    ...two.next,
    own: two.next.own!.map((o) =>
      o.id === one.id
        ? { ...o, device: far, far: two.id }
        : o.id === two.id
          ? { ...o, device: here, far: one.id }
          : o,
    ),
  };
}

/** The same without ports: nobody has put it anywhere, so it goes where there is room. */
function withPlannedLink(c: ProjectConfig, a: SwitchId, b: SwitchId): ProjectConfig {
  const own = c.switchFaces?.own ?? [];
  const last = Math.max(0, ...own.map((o) => Number(o.id.slice(5))));
  const [one, two] = [`port.${last + 1}`, `port.${last + 2}`];
  const end = (id: string, on: SwitchId, far: string, to: SwitchId) => ({ id, on, far, device: switchKey(switchIndex(to)), name: '', note: '', planned: true as const }); // prettier-ignore
  return { ...c, switchFaces: { faces: {}, ...c.switchFaces, own: [...own, end(one, a, two, b), end(two, b, one, a)] } }; // prettier-ignore
}

/** One more cable between two that have a single one: with a second they stay together when it breaks. */
export function withSecondLink(c: ProjectConfig, [a, b]: readonly [number, number]): ProjectConfig {
  const faces = switchFaces(c, planNetwork(c), {}, 'en', true);
  const [x, y] = [a, b].map((i) => faces.find((f) => f.id === switchId(i))) as [SwitchFace | undefined, SwitchFace | undefined]; // prettier-ignore
  if (!x || !y) return c;
  // As fast as the one that is there, and on ports that are free.
  const first = x.cables.find((k) => k.far?.on === y.id);
  const port = x.ports.findLast((p) => !p.cable && p.speed === (first?.speed ?? p.speed)) ?? x.ports.findLast((p) => !p.cable); // prettier-ignore
  if (x.guessed || y.guessed || !port || !y.ports.some((p) => !p.cable))
    return withPlannedLink(c, x.id, y.id);
  return { ...c, switchFaces: withLinkAt(withDrawn(c.switchFaces, x), x, port, y) };
}

/**
 * Two cables of one speed between two switches, where a second one of the speed of the first finds no
 * port: a slow one beside a fast one would be a loop, and no bundle. Null = nowhere are two free.
 */
export function withEvenLink(
  c: ProjectConfig,
  pair: readonly [number, number],
): ProjectConfig | null {
  const first = plainLinks(c).find((l) => l.pair.toSorted().join() === pair.toSorted().join());
  if (!first || !c.switchFaces) return null;
  const clean = { ...c, switchFaces: withoutItems(c.switchFaces, first.ends) };
  const facesOf = (x: ProjectConfig) => {
    const faces = switchFaces(x, planNetwork(x), {}, 'en', true);
    return pair.map((i) => faces.find((f) => f.id === switchId(i))) as [SwitchFace | undefined, SwitchFace | undefined]; // prettier-ignore
  };
  const [a, b] = facesOf(clean);
  if (!a || !b || a.guessed || b.guessed) return null;
  const free = (f: SwitchFace, s: NicSpeed) => f.ports.filter((p) => !p.cable && p.speed === s);
  const speeds = [...new Set(a.ports.map((p) => p.speed))]
    .filter((s) => free(a, s).length > 1 && free(b, s).length > 1)
    .sort((x, y) => NIC_SPEED_GBPS[y] - NIC_SPEED_GBPS[x]);
  for (const s of speeds) {
    let next: ProjectConfig = clean;
    for (let k = 0; k < 2; k++) {
      const [x, y] = facesOf(next);
      const port = x && free(x, s).at(-1);
      if (!x || !y || !port) return null;
      next = { ...next, switchFaces: withLinkAt(withDrawn(next.switchFaces, x), x, port, y) };
    }
    return next;
  }
  return null;
}

/** For a list: `core-1 enp1s0 (2)`. */
export const withPort = (c: Plugged, port: string): string => `${cableName(c)} (${port})`;

/** Why a cable cannot go to another switch by itself. */
export type Stays = 'maintenance' | 'switches' | 'both' | 'room' | 'only';

/**
 * Null = it can. The plan has one switch for all of the remote maintenance; a device with a cable to
 * each switch has them for a failure.
 */
export function staysHere(
  config: ProjectConfig,
  plan: NetworkPlan,
  cable: Plugged,
  to: SwitchId,
): Stays | null {
  if (isJack(config, cable)) {
    if (cable.of === 'mgmt' && config.network.oob.placement !== 'shared') return 'maintenance';
    const from = switchFaces(config, plan).find((f) => f.cables.some((x) => x.key === cable.key));
    const [here, there] = [from ? switchIndex(from.id) : 0, switchIndex(to)];
    if (!networkSwitches(config).includes(there)) return 'only';
    return switchRoom(config, here) === switchRoom(config, there) ? null : 'room';
  }
  if (cable.of === 'peer') return 'switches';
  if (cable.of === 'own' || cable.of === 'server') return null;
  if (isRouterCable(cable.key))
    return networkSwitches(config).includes(switchIndex(to)) ? null : 'only';
  if (!movable(config, plan).has(cable.key)) {
    const run = deviceCables(config, plan).find((r) => cable.key.startsWith(`${r.key}/`));
    return run && run.count > 1 ? 'both' : 'room';
  }
  return networkSwitches(config).includes(switchIndex(to)) ? null : 'only';
}

/** A port for remote maintenance or a UPS: which switch in the room it goes to does not matter to it. */
const isJack = (config: ProjectConfig, cable: Plugged): boolean =>
  cable.of === 'mgmt' ||
  upsRooms(config).some((r) => r.names.some((name) => cable.key === `${name}/1`));

/** Somebody puts its cable on this switch (`network.jackOn`); on its usual one nothing is noted. */
function withJackOn(c: ProjectConfig, key: string, to: SwitchId): ProjectConfig {
  const jackOn = { ...c.network.jackOn };
  delete jackOn[key];
  const kept = (c.network.jackKept ?? []).filter((k) => k !== key);
  const plain = { ...c, network: { ...c.network, jackOn, jackKept: kept } };
  const usual = switchFaces(plain, planNetwork(plain)).find((f) => f.cables.some((x) => x.key === key)); // prettier-ignore
  if (usual?.id !== to) {
    jackOn[key] = to;
    kept.push(key);
  }
  if (Object.keys(jackOn).length === 0) delete (plain.network as Partial<typeof plain.network>).jackOn; // prettier-ignore
  if (kept.length === 0) delete (plain.network as Partial<typeof plain.network>).jackKept;
  return plain;
}

/** `server-2/0.1`: the server, and the port as all of them have it. */
const portOfServer = (key: string) => {
  const m = /^server-(\d+)\/(.+)$/.exec(key);
  return m && { node: Number(m[1]), ref: m[2]! };
};

/** The same port of the other servers, as long as their cables are still on this switch. */
export const sameOnOthers = (from: SwitchFace, cable: Plugged): Plugged[] => {
  const at = portOfServer(cable.key);
  return at
    ? from.cables.filter((c) => c.key !== cable.key && portOfServer(c.key)?.ref === at.ref)
    : [];
};

/** They go where this one went; StrataProx finds their ports. */
export function withSameOnOthers(
  c: ProjectConfig,
  { from, key, to }: { from: SwitchId; key: string; to: SwitchId },
): ProjectConfig {
  const at = portOfServer(key);
  const faces = drawnNow(c);
  const [a, b] = [from, to].map((id) => faces.find((f) => f.id === id));
  if (!at || !a || !b) return c;
  const drawn = asDrawn(withDrawn(asDrawn(withDrawn(c.switchFaces, a), a), b), b);
  return withPortOnAll({ ...c, switchFaces: drawn }, at.node, at.ref);
}

/** The cable goes to this switch; which port, StrataProx decides. */
function onSwitch(
  c: ProjectConfig,
  from: SwitchFace,
  cable: Plugged,
  to: SwitchFace,
): ProjectConfig {
  const index = switchIndex(to.id);
  const server = portOfServer(cable.key);
  if (isJack(c, cable)) {
    const faces = without(withDrawn(c.switchFaces, to), from, cable.key);
    return { ...withJackOn(c, cable.key, to.id), switchFaces: faces };
  }
  if (!server) {
    const next = withMovedHere(c, { face: from, cable, port: '' }, to, 1);
    // Drawn as before: what is in port 1 stays there.
    const faces = without(withDrawn(c.switchFaces, to), from, cable.key);
    return { ...next, switchFaces: { ...next.switchFaces!, faces: faces.faces } };
  }
  const faces = without(withDrawn(c.switchFaces, to), from, cable.key);
  return { ...withServerPortOn(c, server.node, server.ref, index), switchFaces: faces };
}

const drawnNow = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);

/**
 * These cables go to another switch: the first one into this port, the others beside it as they
 * were. Without a port, StrataProx finds one. What was in the way looks for another port there. Of a
 * server only this cable moves, not the same port of the others.
 */
export function withCablesOn(
  c: ProjectConfig,
  { from, keys, to, port }: { from: SwitchId; keys: readonly string[]; to: SwitchId; port?: number }, // prettier-ignore
): ProjectConfig {
  const [left, right] = [from, to].map((id) => drawnNow(c).find((f) => f.id === id));
  if (!left || !right) return c;
  const goes = keys.filter((key) => {
    const cable = left.cables.find((x) => x.key === key);
    return cable !== undefined && staysHere(c, planNetwork(c), cable, to) === null;
  });
  if (goes.length === 0) return c;
  const was = (key: string) => left.ports.find((p) => p.cable?.key === key)?.number ?? 1;
  // Every other cable stays in its port, and both switches keep the ports they are drawn with.
  const drawn = asDrawn(withDrawn(c.switchFaces, left), left);
  let next: ProjectConfig = { ...c, switchFaces: asDrawn(withDrawn(drawn, right), right) };
  for (const key of goes) {
    const faces = drawnNow(next);
    const [a, b] = [from, to].map((id) => faces.find((f) => f.id === id));
    const cable = a?.cables.find((x) => x.key === key);
    if (!a || !b || !cable) continue;
    next = onSwitch(next, a, cable, b);
  }
  if (port === undefined) return next;
  for (const key of goes) {
    const face = drawnNow(next).find((f) => f.id === to);
    const at = face?.ports[port - 1 + was(key) - was(goes[0]!)];
    if (face?.cables.some((x) => x.key === key) && at) next = placeIn(next, face, key, at.number);
  }
  return withChangedPlaces(next, { from, to, left, right, goes });
}

/**
 * What found no port any more on the switch a cable came to goes where that one was, as inside one
 * switch: until round 31 it was nowhere, though the port it fits had just become free.
 */
function withChangedPlaces(
  c: ProjectConfig,
  { from, to, left, right, goes }: { from: SwitchId; to: SwitchId; left: SwitchFace; right: SwitchFace; goes: readonly string[] }, // prettier-ignore
): ProjectConfig {
  const lost = (x: ProjectConfig) => drawnNow(x).reduce((n, f) => n + f.homeless.length, 0);
  const free = left.ports.filter((p) => p.cable && goes.includes(p.cable.key));
  let next = c;
  for (const cable of drawnNow(c).find((f) => f.id === to)?.homeless ?? []) {
    if (cable.of !== 'server' || right.homeless.some((h) => h.key === cable.key)) continue;
    const faces = drawnNow(next);
    const [a, b] = [to, from].map((id) => faces.find((f) => f.id === id));
    const port = free.find((p) => p.plug === cable.plug && p.speed === cable.speed) ?? free[0];
    if (!a || !b || !port) break;
    const moved = onSwitch(next, a, cable, b);
    const there = drawnNow(moved).find((f) => f.id === from);
    const placed = there?.cables.some((x) => x.key === cable.key) ? placeIn(moved, there, cable.key, port.number) : moved; // prettier-ignore
    if (lost(placed) >= lost(next)) continue;
    next = placed;
    free.splice(free.indexOf(port), 1);
  }
  return next;
}

/**
 * With a cable to the switches that have no way to the others although they need one: from the
 * fastest port both have free, as far as the servers can use it. Where no port is free it stays.
 */
export function withSwitchesLinked(c: ProjectConfig): ProjectConfig {
  let next = c;
  for (let i = 0; i < allSwitches(c).length; i++) {
    const plan = planNetwork(next);
    const faces = switchFaces(next, plan, {}, 'en', true);
    const [apart] = switchesApart(next, faces, portVlans(next, plan, faces));
    if (!apart) return next;
    const faceOf = (i: number) => faces.find((f) => f.id === switchId(i))!;
    const from = networkSwitches(next).find((x) => !apart.switches.includes(x));
    if (from === undefined) return next;
    const [a, b] = [faceOf(from), faceOf(apart.switches[0]!)];
    if (!next.meta.running && [a, b].every((f) => f.guessed || f.ports.some((p) => !p.cable))) {
      next = withPlannedLink(next, a.id, b.id);
      continue;
    }
    const gbps = (p: FacePort) => NIC_SPEED_GBPS[p.speed];
    const most = Math.max(...faces.flatMap((f) => f.cables).map((x) => (x.of === 'server' && x.speed ? NIC_SPEED_GBPS[x.speed] : 1))); // prettier-ignore
    const free = (f: SwitchFace) => f.ports.filter((p) => !p.cable);
    const best = Math.min(most, ...[a, b].map((f) => Math.max(0, ...free(f).map(gbps))));
    const port = free(a).findLast((p) => gbps(p) === best) ?? free(a).findLast((p) => gbps(p) > best); // prettier-ignore
    if (!port || best === 0) return next;
    next = { ...next, switchFaces: withLinkAt(withDrawn(next.switchFaces, a), a, port, b) };
  }
  return next;
}

/**
 * After switches were added, or act as one no longer: those that had a way to each other keep one,
 * and a plain cable goes where two that act as one have their own.
 */
export function withWaysKept(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  const pairOf = (x: ProjectConfig) => peerPairs(x).map((p) => p.toSorted().join());
  const fresh = pairOf(after).filter((p) => !pairOf(before).includes(p));
  const extra = plainLinks(after).filter((l) => fresh.includes(l.pair.toSorted().join()));
  const base =
    extra.length > 0 && after.switchFaces
      ? { ...after, switchFaces: withoutItems(after.switchFaces, extra.flatMap((l) => l.ends)) } // prettier-ignore
      : after;
  const kept = withPairsLinked(before, base);
  const isApart = (x: ProjectConfig) => {
    const plan = planNetwork(x);
    const faces = switchFaces(x, plan, {}, 'en', true);
    return switchesApart(x, faces, portVlans(x, plan, faces)).length > 0;
  };
  return isApart(kept) && !isApart(before) ? withSwitchesLinked(kept) : kept;
}

/**
 * Two that acted as one and no longer do: one of their cables stays, as a plain one in its port.
 * Over a third switch they would only have its way, often a slower one.
 */
function withPairsLinked(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  const pairs = peerPairs(after).map((p) => p.toSorted().join());
  const linked = plainLinks(after).map((l) => l.pair.toSorted().join());
  const there = allSwitches(after);
  const lost = peerPairs(before).filter(
    (p) =>
      p.every((i) => there.includes(i)) &&
      !pairs.includes(p.toSorted().join()) &&
      !linked.includes(p.toSorted().join()),
  );
  if (lost.length === 0) return after;
  if (!after.meta.running)
    return lost.reduce((next, [x, y]) => withPlannedLink(next, switchId(x), switchId(y)), after);
  const was = switchFaces(before, planNetwork(before), {}, 'en', true);
  return lost.reduce((next, [x, y]) => {
    const faces = switchFaces(next, planNetwork(next), {}, 'en', true);
    const [a, b] = [x, y].map((i) => faces.find((f) => f.id === switchId(i)));
    const old = was
      .find((f) => f.id === switchId(x))
      ?.ports.findLast((p) => p.cable?.far?.on === switchId(y));
    const port = a?.ports.find((p) => p.number === old?.number && !p.cable);
    if (!a || !b || !port) return next;
    return { ...next, switchFaces: withLinkAt(withDrawn(next.switchFaces, a), a, port, b) };
  }, after);
}

/**
 * One cable less between two switches that act as one: this one goes, and the other stays in its
 * port. `null` = the second one is planned again.
 */
export function withPairCables(
  c: ProjectConfig,
  face: SwitchFace,
  gone: string | null,
): ProjectConfig {
  const rest = { ...c.network.switch };
  delete rest.pairCables;
  const network = { ...c.network, switch: gone === null ? rest : { ...rest, pairCables: 1 as const } }; // prettier-ignore
  const next = { ...c, network };
  const cable = face.cables.find((x) => x.key === gone);
  if (!cable?.far || !c.switchFaces) return next;
  // The first one has the name of the one that stays: it takes over the port of the other.
  const number = (key: string) => Number(key.split('/')[1]);
  if (number(cable.key) % 2 === 0) return next;
  const faces = { ...c.switchFaces.faces };
  for (const { on, key } of [{ on: face.id, key: cable.key }, cable.far]) {
    const f = faces[on];
    const to = f?.place?.[`peer/${number(key) + 1}`];
    if (f && to !== undefined) faces[on] = { ...f, place: { ...f.place, [key]: to } };
  }
  return { ...next, switchFaces: { ...c.switchFaces, faces } };
}

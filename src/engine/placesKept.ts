// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, SwitchId } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planNetwork } from './networkGenerator.ts';
import { switchFaces, type FacePort, type Plugged, type SwitchFace } from './switchFaces.ts';
import { switchRoom } from '../model/derive.ts';
import { letterOf, networkSwitches, switchId, switchIndex } from '../model/switches.ts';
import { upsRooms } from '../model/ups.ts';
import { maintenanceRoom } from './cables.ts';
import { islandsOf } from './switchNet.ts';

/**
 * On a switch somebody has arranged, a cable that comes later gets a free port from StrataProx. That
 * port is written down as well: otherwise it would change as soon as another one gets free. Pure.
 */
export function withPlacesKept(
  c: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const all = c.switchFaces;
  if (!all || !Object.values(all.faces).some((f) => f?.place)) return c;
  const faces = { ...all.faces };
  let more = false;
  for (const face of switchFaces(c, planNetwork(c), servers)) {
    const told = all.faces[face.id];
    if (!told?.place) continue;
    const at = new Map(
      face.ports.flatMap((p) => (p.cable ? [[p.number, p.cable.key] as const] : [])),
    );
    // A cable that is not there has no claim on a port somebody else has got meanwhile.
    const kept = Object.entries(told.place).filter(([key, port]) => (at.get(port) ?? key) === key);
    const place = { ...Object.fromEntries(kept), ...Object.fromEntries([...at].map(([port, key]) => [key, port])) }; // prettier-ignore
    const same =
      Object.keys(place).length === Object.keys(told.place).length &&
      Object.entries(place).every(([key, port]) => told.place![key] === port);
    if (same) continue;
    more = true;
    faces[face.id as SwitchId] = { ...told, place };
  }
  return more ? { ...c, switchFaces: { ...all, faces } } : c;
}

/**
 * The switches of a running cluster are drawn as they would do while nobody has said which ports
 * they have. An edit must not draw them anew: the switch and the cables that stand there stay
 * where the last printout says. Pure.
 */
export function withSwitchesDrawn(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const faces = (c: ProjectConfig) =>
    new Map(
      switchFaces(c, planNetwork(c), servers, 'en', true)
        .filter((f) => f.guessed)
        .map((f) => [letterOf(c, switchIndex(f.id)), f] as const),
    );
  const placeIn = (f: SwitchFace) =>
    Object.fromEntries(f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number] as const] : [])));
  const rest = { ...after.network.switch };
  delete rest.drawn;
  const plain = { ...after, network: { ...after.network, switch: rest } };
  const was = faces(before);
  const kept = [...faces(plain)].flatMap(([letter, now]) => {
    const old = was.get(letter);
    if (!old || old.cables.length === 0) return [];
    const [from, to] = [placeIn(old), placeIn(now)];
    const same =
      JSON.stringify(old.groups) === JSON.stringify(now.groups) &&
      Object.entries(from).every(([key, at]) => (to[key] ?? at) === at);
    return same ? [] : [[now.id, { groups: old.groups, place: from }] as const];
  });
  if (kept.length === 0) return plain;
  return { ...plain, network: { ...plain.network, switch: { ...rest, drawn: Object.fromEntries(kept) } } }; // prettier-ignore
}

/**
 * A cable that is new or another one now goes where it fits: its old port was right for the old
 * cable. Whoever puts it into a wrong port by hand is told so, StrataProx does not do it itself.
 */
export function withPlacesFitting(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const all = after.switchFaces;
  if (!all || !Object.values(all.faces).some((f) => f?.place)) return after;
  const looks = (x: Plugged) => `${x.speed} ${x.plug}`;
  const wrong = (c: ProjectConfig) =>
    new Map(
      switchFaces(c, planNetwork(c), servers).map((f) => [
        f.id,
        {
          cables: new Map(f.cables.map((x) => [x.key, looks(x)])),
          bad: f.ports.flatMap((p) => (p.cable && (p.slow || p.misfit) ? [p.cable.key] : [])),
        },
      ]),
    );
  const was = wrong(before);
  let next = after;
  for (const [id, { bad, cables }] of wrong(after)) {
    const place = after.switchFaces?.faces[id]?.place;
    if (!place) continue;
    // Not one somebody has just put there, and not one whose port was changed: that is said.
    const told = before.switchFaces?.faces[id]?.place ?? {};
    const old = was.get(id)?.cables;
    const mine = bad.filter(
      (k) =>
        // One between two switches is made for the ports it is in.
        !/^(?:peer\/|port\.)/.test(k) &&
        place[k] !== undefined &&
        place[k] === told[k] &&
        old?.get(k) !== cables.get(k),
    );
    if (mine.length === 0) continue;
    const rest = Object.fromEntries(Object.entries(place).filter(([k]) => !mine.includes(k)));
    const faces = { ...next.switchFaces!.faces, [id]: { ...next.switchFaces!.faces[id]!, place: rest } }; // prettier-ignore
    const tried = { ...next, switchFaces: { ...next.switchFaces!, faces } };
    // Only when it is better there.
    const now = wrong(tried).get(id)!;
    if (now.bad.length < bad.length) next = tried;
  }
  return next;
}

/**
 * A cable for remote maintenance or of a UPS needs an RJ45 port, whatever switch it goes to. Where
 * StrataProx would put it into a slot, or finds no port, it goes to another switch in the same room
 * that has one free and a way to the others. As soon as the usual one has room again, it is back
 * there. What is plugged in on a running cluster stays where it is.
 */
export function withJacksFound(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): ProjectConfig {
  const next = withJacksBack(withFreeJacks(before, after, servers), servers);
  return withJacksAway(before, next, servers);
}

/**
 * RJ45 cables that sit in slots because no jack was free: one of them gets the jack that is free now.
 * Where there was a jack all the time, somebody wanted it like that.
 */
function withFreeJacks(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts>,
): ProjectConfig {
  if (after.meta.running || !after.switchFaces) return after;
  const drawn = (c: ProjectConfig) => switchFaces(c, planNetwork(c), servers, 'en', true);
  const jacks = (f: SwitchFace) => f.ports.filter((p) => p.plug === 'rj45' && !p.cable).length;
  const inSlots = (f: SwitchFace) =>
    f.ports.flatMap((p) => (p.cable?.plug === 'rj45' && p.misfit ? [p.cable.key] : []));
  const was = new Map(drawn(before).map((f) => [f.id, f]));
  let faces = after.switchFaces;
  for (const f of drawn(after)) {
    const old = was.get(f.id);
    const place = faces.faces[f.id]?.place;
    if (!old || !place || old.guessed || jacks(old) > 0) continue;
    const stay = new Set(inSlots(old));
    const goes = inSlots(f)
      .filter((k) => stay.has(k) && place[k] !== undefined)
      .slice(0, jacks(f));
    if (goes.length === 0) continue;
    const rest = Object.fromEntries(Object.entries(place).filter(([k]) => !goes.includes(k)));
    faces = { ...faces, faces: { ...faces.faces, [f.id]: { ...faces.faces[f.id]!, place: rest } } };
  }
  return faces === after.switchFaces ? after : { ...after, switchFaces: faces };
}

/** Those that went elsewhere for want of a port, one after the other, as far as there is one now. */
function withJacksBack(c: ProjectConfig, servers: Record<string, ServerFacts>): ProjectConfig {
  if (c.meta.running) return c;
  const without = (x: ProjectConfig, key: string): ProjectConfig => {
    const rest = { ...x.network.jackOn };
    delete rest[key];
    const network = { ...x.network, jackOn: rest };
    if (Object.keys(rest).length === 0) delete (network as Partial<typeof network>).jackOn;
    return { ...x, network };
  };
  /** RJ45 cables in a slot or in no port. */
  const stuck = (x: ProjectConfig) =>
    switchFaces(x, planNetwork(x), servers, 'en', true).reduce(
      (n, f) => n + [...f.ports.flatMap((p) => (p.cable && p.misfit ? [p.cable] : [])), ...f.homeless].filter((k) => k.plug === 'rj45').length, // prettier-ignore
      0,
    );
  let [out, now] = [c, -1];
  const chosen = c.network.jackKept ?? [];
  for (const key of Object.keys(c.network.jackOn ?? {}).filter((k) => !chosen.includes(k))) {
    if (now < 0) now = stuck(out);
    const tried = without(out, key);
    const then = stuck(tried);
    if (then <= now) [out, now] = [tried, then];
  }
  return out;
}

function withJacksAway(
  before: ProjectConfig,
  after: ProjectConfig,
  servers: Record<string, ServerFacts>,
): ProjectConfig {
  // Only where somebody has said which ports there are: suggested ones are as the cables need them.
  if (!after.switchFaces) return after;
  const drawn = (c: ProjectConfig) => switchFaces(c, planNetwork(c), servers, 'en', true);
  const faces = drawn(after);
  const mine = (x: Plugged) =>
    (x.of === 'mgmt' && after.network.oob.placement === 'shared') ||
    (x.order !== undefined && upsRooms(after).some((r) => r.names.includes(x.order!.key)));
  const fits = (p: FacePort) => p.plug === 'rj45' && !p.cable;
  const stuck = faces.flatMap((f) => {
    if (f.guessed) return [];
    const slots = f.ports.flatMap((p) => (p.cable && p.misfit ? [p.cable] : []));
    return [...slots, ...f.homeless].filter(mine).map((cable) => ({ from: f, cable }));
  });
  if (stuck.length === 0) return after;
  const was = new Map(drawn(before).map((f) => [f.id, f]));
  const there = networkSwitches(after);
  const islands = islandsOf(after);
  const free = new Map(faces.map((f) => [f.id, f.ports.filter(fits).length]));
  const stood = (f: SwitchFace, key: string) => was.get(f.id)?.cables.some((x) => x.key === key);
  const wasStuck = (f: SwitchFace, key: string) => {
    const old = was.get(f.id)!;
    const at = old.ports.find((p) => p.cable?.key === key);
    return !old.guessed && (!at || at.misfit !== null);
  };
  const found = new Map<string, SwitchId>();
  for (const { from, cable } of stuck) {
    let goes: Plugged | undefined = cable;
    if (stood(from, cable.key)) {
      // Whoever has put it there is told; it is not taken out again.
      const placed = after.switchFaces.faces[from.id]?.place?.[cable.key] !== undefined;
      if (placed || wasStuck(from, cable.key)) continue;
      // One that came just now took its port: that one goes elsewhere.
      const fresh = from.ports.find((p) => p.cable && p.plug === 'rj45' && mine(p.cable) && !found.has(p.cable.key) && !stood(from, p.cable.key)); // prettier-ignore
      goes = fresh?.cable ?? (after.meta.running ? undefined : cable);
    }
    const room = switchRoom(after, switchIndex(from.id));
    // On a switch without a way to the others nobody would reach it.
    const near = islands.find((g) => g.includes(switchIndex(from.id))) ?? [];
    const to = there.find((i) => near.includes(i) && switchRoom(after, i) === room && (free.get(switchId(i)) ?? 0) > 0); // prettier-ignore
    if (goes && to === undefined && !after.meta.running) {
      // One whose device stands in the other room has a switch there, too: this one, or else one
      // that has a jack here, which it leaves to this one.
      const here = from.ports.flatMap((p) => (p.plug === 'rj45' && p.cable ? [p.cable] : []));
      for (const other of [goes, ...here]) {
        if (other.of !== 'mgmt' || found.has(other.key)) continue;
        // Put here by hand: it stays.
        if (after.network.jackKept?.includes(other.key)) continue;
        const home = maintenanceRoom(after, other.key.replace(/^oob\//, ''));
        if (home === null || home === room) continue;
        const at = there.find((i) => near.includes(i) && switchRoom(after, i) === home && (free.get(switchId(i)) ?? 0) > 0); // prettier-ignore
        if (at === undefined) continue;
        free.set(switchId(at), free.get(switchId(at))! - 1);
        found.set(other.key, switchId(at));
        break;
      }
    }
    if (!goes || to === undefined) continue;
    free.set(switchId(to), free.get(switchId(to))! - 1);
    found.set(goes.key, switchId(to));
  }
  if (found.size === 0) return after;
  const jackOn = { ...after.network.jackOn, ...Object.fromEntries(found) };
  return { ...after, network: { ...after.network, jackOn } };
}

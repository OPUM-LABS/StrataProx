import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig, SwitchFacesConfig, SwitchId } from '../model/schema.ts';
import { withUplink } from '../model/storageEdit.ts';
import { withPortsOn, withThirdLikeOthers } from '../model/switchEdit.ts';
import { fitsMaintenance, networkSwitches, onlyForMaintenance, switchIndex, switchKey, THIRD_SWITCH, uplinkOf } from '../model/switches.ts'; // prettier-ignore
import { deviceCables } from './cables.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { switchCabling, uplinksOf } from './switchFailure.ts';
import { asDrawn, cableName, switchFaces, withCableAt, withDrawn, withItem, type FacePort, type Plugged, type SwitchFace } from './switchFaces.ts'; // prettier-ignore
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
  const can = networkSwitches(config).includes(index) ? movable(config, plan) : new Set<string>();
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
          .filter((c) => can.has(c.key) || items.has(c.key))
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

/** For a list: `core-1 enp1s0 (2)`. */
export const withPort = (c: Plugged, port: string): string => `${cableName(c)} (${port})`;

/** Why a cable cannot go to another switch by itself. */
export type Stays = 'maintenance' | 'switches' | 'both' | 'room' | 'only';

/**
 * Null = it can. The plan has one switch for all of the remote maintenance, and says by the room
 * where the firewall goes; a device with a cable to each switch has them for a failure.
 */
export function staysHere(
  config: ProjectConfig,
  plan: NetworkPlan,
  cable: Plugged,
  to: SwitchId,
): Stays | null {
  if (cable.of === 'mgmt') return 'maintenance';
  if (cable.of === 'peer') return 'switches';
  if (cable.of === 'own' || cable.of === 'server') return null;
  if (!movable(config, plan).has(cable.key)) {
    const run = deviceCables(config, plan).find((r) => cable.key.startsWith(`${r.key}/`));
    return run && run.device !== 'router' && run.count > 1 ? 'both' : 'room';
  }
  return networkSwitches(config).includes(switchIndex(to)) ? null : 'only';
}

/** `server-2/0.1`: the server, and the port as all of them have it. */
const portOfServer = (key: string) => {
  const m = /^server-(\d+)\/(.+)$/.exec(key);
  return m && { node: Number(m[1]), ref: m[2]! };
};

/** The cables of other servers that go along: a port goes to the same switch on each of them. */
export const goAlong = (from: SwitchFace, cable: Plugged): Plugged[] => {
  const at = portOfServer(cable.key);
  return at
    ? from.cables.filter((c) => c.key !== cable.key && portOfServer(c.key)?.ref === at.ref)
    : [];
};

/** The cable goes to this switch; which port, StrataProx decides. */
function onSwitch(
  c: ProjectConfig,
  plan: NetworkPlan,
  from: SwitchFace,
  cable: Plugged,
  to: SwitchFace,
): ProjectConfig {
  const index = switchIndex(to.id);
  const server = portOfServer(cable.key);
  if (!server) {
    const next = withMovedHere(c, { face: from, cable, port: '' }, to, 1);
    // Drawn as before: what is in port 1 stays there.
    const faces = without(withDrawn(c.switchFaces, to), from, cable.key);
    return { ...next, switchFaces: { ...next.switchFaces!, faces: faces.faces } };
  }
  const own = planForNode(c, server.node, plan);
  const link = uplinksOf(own).find((l) => l.members.some((m) => m.ref === server.ref));
  if (!link) return c;
  const slow = link.members.length === 1 && fitsMaintenance(c, link.members[0]!.speed);
  const like = index === THIRD_SWITCH && onlyForMaintenance(c) && !slow ? withThirdLikeOthers(c) : c; // prettier-ignore
  // The other ports of the bond stay where they are.
  const switches = (switchCabling(c, own)[link.name] ?? []).map((s, i) =>
    link.members[i]!.ref === server.ref ? index : s,
  );
  let faces = withDrawn(c.switchFaces, to);
  for (const k of [cable, ...goAlong(from, cable)]) faces = without(faces, from, k.key);
  return { ...withPortsOn(like, link.members, switches), switchFaces: faces };
}

const drawnNow = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);

/**
 * These cables go to another switch: the first one into this port, the others beside it as they
 * were. Without a port, StrataProx finds one. What was in the way looks for another port there. A
 * port of a server moves on all servers.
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
    // One of the same port of the servers has come along already.
    if (!a || !b || !cable) continue;
    next = onSwitch(next, planNetwork(next), a, cable, b);
  }
  if (port === undefined) return next;
  for (const key of goes) {
    const face = drawnNow(next).find((f) => f.id === to);
    const at = face?.ports[port - 1 + was(key) - was(goes[0]!)];
    if (face?.cables.some((x) => x.key === key) && at) next = placeIn(next, face, key, at.number);
  }
  return next;
}

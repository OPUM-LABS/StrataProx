import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig, SwitchFacesConfig } from '../model/schema.ts';
import { withUplink } from '../model/storageEdit.ts';
import { networkSwitches, switchIndex, switchKey, uplinkOf } from '../model/switches.ts';
import { deviceCables } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { cableName, withCableAt, withDrawn, withItem, type FacePort, type Plugged, type SwitchFace } from './switchFaces.ts'; // prettier-ignore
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
  let next: ProjectConfig = { ...c, switchFaces: withDrawn(c.switchFaces, face) };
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

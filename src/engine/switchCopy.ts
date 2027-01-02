// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { withAbility, withOneMore, withSwitchRoom } from '../model/switchEdit.ts';
import { allSwitches, canLacp, canVlan, roomOfSwitch, switchId, switchIndex, switchKey } from '../model/switches.ts'; // prettier-ignore
import type { SwitchFace } from './switchFaces.ts';
import { withDrawn } from './switchFaces.ts';

/**
 * One more switch like this one: its ports with their speeds, what it can do, its height, watts and
 * room. Its name, the cables and the own devices belong to one switch only. The design as it was
 * when there is no room for another. Pure.
 */
export function withSwitchCopy(c: ProjectConfig, face: SwitchFace): ProjectConfig {
  const from = switchIndex(face.id);
  const before = allSwitches(c);
  const more = withOneMore(c);
  const to = allSwitches(more).find((i) => !before.includes(i));
  if (to === undefined || !before.includes(from)) return c;
  let next = withAbility(more, to, { vlan: canVlan(c, from), lacp: canLacp(c, from) });
  next = withSwitchRoom(next, to, roomOfSwitch(c, from));

  // Ports that were only assumed are those of both from now on.
  const faces = withDrawn(next.switchFaces, face);
  const ports = structuredClone(faces.faces[face.id]!);
  delete ports.place;
  next = { ...next, switchFaces: { ...faces, faces: { ...faces.faces, [switchId(to)]: ports } } };

  const [mine, its] = [switchKey(from), switchKey(to)];
  const alike = <T>(o: Record<string, T> | undefined) =>
    o?.[mine] === undefined ? o : { ...o, [its]: o[mine] };
  const watts = alike(next.power.watts);
  if (watts) next = { ...next, power: { ...next.power, watts } };
  const units = alike(next.racks?.units);
  if (next.racks && units) next = { ...next, racks: { ...next.racks, units } };

  // Below the one it is like, as they stand on the page; in a rack that is asked for there.
  const order = (c.network.switch.order ?? []).map(switchIndex).filter((i) => before.includes(i));
  const all = [...new Set([...order, ...before])];
  all.splice(all.indexOf(from) + 1, 0, to);
  const sw = { ...next.network.switch, order: all.map(switchId) };
  return { ...next, network: { ...next.network, switch: sw } };
}

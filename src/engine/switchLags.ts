// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, SwitchId } from '../model/schema.ts';
import { actsAsOneWith, canLacp, letterOf, switchIndex } from '../model/switches.ts';
import type { Plugged, SwitchFace } from './switchFaces.ts';

/**
 * Which cables between switches work together as one: those between two that act as one (their peer
 * link or stack), and several from one switch, or a pair that acts as one, to another. Without that
 * the switches would shut all but one of them down, as they make a loop. Pure.
 */

/** By switch, then by cable: the name of the LAG, `A-B` or `AB-D`. */
export type SwitchLags = ReadonlyMap<SwitchId, ReadonlyMap<string, string>>;

export function switchLags(config: ProjectConfig, faces: readonly SwitchFace[]): SwitchLags {
  const letters = (group: readonly number[]) => group.map((i) => letterOf(config, i)).join('');
  const found = new Map<string, { on: SwitchId; cable: Plugged }[]>();
  for (const face of faces)
    for (const cable of face.cables) {
      if (!cable.far) continue;
      const [a, b] = [switchIndex(face.id), switchIndex(cable.far.on)].sort((x, y) => x - y);
      const [here, there] = [actsAsOneWith(config, a!), actsAsOneWith(config, b!)];
      const one = here.includes(b!);
      if (!one && ![...here, ...there].every((i) => canLacp(config, i))) continue;
      const sides = one ? [[a!], [b!]] : [here, there].sort((x, y) => x[0]! - y[0]!);
      const name = sides.map(letters).join('-');
      found.set(name, [...(found.get(name) ?? []), { on: face.id, cable }]);
    }
  const out = new Map<SwitchId, Map<string, string>>();
  for (const [name, ends] of found) {
    // Each cable has two ends. Links of unlike speed cannot be one.
    if (ends.length < 4 || new Set(ends.map((e) => e.cable.speed)).size > 1) continue;
    for (const { on, cable } of ends)
      out.set(on, (out.get(on) ?? new Map<string, string>()).set(cable.key, name));
  }
  return out;
}

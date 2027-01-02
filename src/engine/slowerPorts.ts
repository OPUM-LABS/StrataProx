// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planNetwork } from './networkGenerator.ts';
import { goesInto, isBlocked } from './plugs.ts';
import { switchFaces, withCableAt } from './switchFaces.ts';

/**
 * Devices whose cable finds no port of its speed take a free one that is slower, the fastest first:
 * the NAS with 10 GbE on a switch that has only 1 GbE left. Null = a server is among them, or there
 * is no such port for all.
 */
export function withSlowerPorts(c: ProjectConfig): ProjectConfig | null {
  const faces = switchFaces(c, planNetwork(c)).filter((f) => f.homeless.length > 0);
  if (faces.length === 0 || faces.some((f) => f.homeless.some((k) => k.of !== 'device'))) return null; // prettier-ignore
  let all = c.switchFaces;
  for (const f of faces) {
    const used = new Set<number>();
    for (const k of f.homeless) {
      const to = f.ports
        .filter((p) => !p.cable && !used.has(p.number) && !isBlocked(goesInto(k, p)))
        .sort(
          (a, b) => NIC_SPEED_GBPS[b.speed] - NIC_SPEED_GBPS[a.speed] || a.number - b.number,
        )[0];
      if (!to) return null;
      used.add(to.number);
      // The places of the others stay those of the drawing.
      const now = switchFaces({ ...c, ...(all && { switchFaces: all }) }, planNetwork(c)).find((x) => x.id === f.id)!; // prettier-ignore
      all = withCableAt(all, now, k.key, to.number);
    }
  }
  const next = { ...c, ...(all && { switchFaces: all }) };
  return switchFaces(next, planNetwork(next)).some((f) => f.homeless.length > 0) ? null : next;
}

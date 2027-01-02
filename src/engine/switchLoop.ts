// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { actsAsOneWith, canLacp, switchIndex } from '../model/switches.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { switchFaces } from './switchFaces.ts';
import { switchLags } from './switchLags.ts';

export interface SwitchLoop {
  /** Those on the way round, by their titles. */
  switches: string[];
  /** Why the cables are no LAG: one of the switches cannot, they are unlike, or they are a ring. */
  why: 'lacp' | 'speed' | 'ring';
}

/**
 * Whether there is a way round over the cables between the switches. What acts as one counts as one
 * switch, and a LAG as one cable. Null = every way leads to an end. Pure.
 */
export function switchLoop(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): SwitchLoop | null {
  const faces = switchFaces(config, plan, {}, locale, true);
  const lags = switchLags(config, faces);
  /** The first of those that act as one stands for all of them. */
  const one = (i: number) => Math.min(...actsAsOneWith(config, i));
  const edges = new Map<string, { a: number; b: number; ends: number[]; speed: string }>();
  for (const f of faces)
    for (const c of f.cables) {
      if (!c.far) continue;
      const [here, there] = [switchIndex(f.id), switchIndex(c.far.on)];
      // Each cable has two ends: it counts at the first one.
      if (here > there || one(here) === one(there)) continue;
      const id = lags.get(f.id)?.get(c.key) ?? `${f.id}/${c.key}`;
      edges.set(id, { a: one(here), b: one(there), ends: [here, there], speed: c.speed ?? '' });
    }
  // Ends of the tree go one after the other; what is left is on a way round.
  let left = [...edges.values()];
  for (;;) {
    const count = new Map<number, number>();
    for (const { a, b } of left) for (const i of [a, b]) count.set(i, (count.get(i) ?? 0) + 1);
    const next = left.filter((e) => count.get(e.a)! > 1 && count.get(e.b)! > 1);
    if (next.length === left.length) break;
    left = next;
  }
  if (left.length === 0) return null;
  const on = [...new Set(left.flatMap((e) => e.ends))].sort((x, y) => x - y);
  const twoOnly = new Set(left.flatMap((e) => [e.a, e.b])).size === 2;
  const why = !twoOnly ? 'ring' : on.some((i) => !canLacp(config, i)) ? 'lacp' : 'speed';
  return { switches: on.map((i) => faces.find((f) => switchIndex(f.id) === i)!.title), why };
}

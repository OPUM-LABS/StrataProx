// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K];
};

function merge<T>(base: T, patch: DeepPartial<T>): T {
  const out = structuredClone(base) as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v)
        ? merge(out[k], v as DeepPartial<unknown>)
        : v;
  }
  return out as T;
}

/**
 * A "clean" baseline that triggers no critical/warning findings: 3-node Ceph with HA,
 * 2×1G + 4×25G, redundant switches, dedicated storage net, PBS on dedicated HW with offsite copy,
 * a named admin.
 */
export function cleanConfig(patch: DeepPartial<ProjectConfig> = {}): ProjectConfig {
  const base = merge(createDefaultConfig(new Date('2026-01-01T00:00:00Z')), {
    network: {
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 4, speed: '25G' },
      ],
      switch: { vlan8021q: true, lacp8023ad: true, redundantSwitches: true },
    },
    storage: { dedicatedStorageNetwork: true },
    backup: { offsiteCopy: true, repository: 'enterprise' },
    security: { admins: ['alice'] },
  });
  return merge(base, patch);
}

/** Shorthand to build a cluster/standalone patch with a consistent node count. */
export function nodes(
  n: number,
  extra: DeepPartial<ProjectConfig['cluster']> = {},
): DeepPartial<ProjectConfig> {
  return { cluster: { deployment: n === 1 ? 'standalone' : 'cluster', nodeCount: n, ...extra } };
}

/**
 * Time limit for tests that run the generated bash scripts in a sandbox. They take 2–4 s on
 * a fast machine and several times that on a shared CI runner, past vitest's 5 s default.
 */
export const SCRIPT_TEST = { timeout: 30_000 };

/** Rooms with `a` servers in room A and `b` in room B, switch A in A and switch B in B. */
export const splitRooms = (a: number, b: number) => ({
  servers: [...Array<'a'>(a).fill('a'), ...Array<'b'>(b).fill('b')],
  switches: ['a', 'b'] as ['a', 'b'],
});

/** The fields the search knows, which are those of the design. */
export const FIELDS_OF_DESIGN = (): string => readFileSync('src/engine/searchFields.ts', 'utf8');

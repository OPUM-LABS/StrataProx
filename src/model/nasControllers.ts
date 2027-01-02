// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from './extraStorage.ts';
import type { ProjectConfig } from './schema.ts';

/**
 * A NAS with two controllers is two devices with one address: when one fails, the other takes over.
 * So each has ports of its own, and a bond never goes over both (round 29). Pure.
 */

/** Of the main storage it is said; `key` as in `devicePorts`. */
export const hasTwoControllers = (config: ProjectConfig, key?: string): boolean => {
  if (config.storage.nasControllers !== 2 || config.storage.primary !== 'shared-file') return false;
  return key === undefined || key === `nas-${planStorages(config).find((p) => p.main)?.id}`;
};

interface Ports {
  count: number;
  bonds: { ports: number[] }[];
}

/** What works together by itself: a bond, or a port alone; each is at one controller. */
const groupsOf = ({ count, bonds }: Ports): number[][] => {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  return [
    ...bonds.map((b) => b.ports),
    ...all.filter((n) => !bonds.some((b) => b.ports.includes(n))).map((n) => [n]),
  ].sort((a, b) => a[0]! - b[0]!);
};

/** Its controller, 1 or 2: the groups by turns, the first half of them at the first one. */
export const controllerOf = (ports: Ports, n: number): 1 | 2 => {
  const groups = groupsOf(ports);
  return groups.findIndex((g) => g.includes(n)) < Math.ceil(groups.length / 2) ? 1 : 2;
};
export const bothHavePorts = (ports: Ports): boolean => groupsOf(ports).length > 1;

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Where the units of a rack are drawn. A rack is mostly air: a longer run of free units is drawn as
 * one low band that says how many they are, unless every unit is wanted. Pure.
 */

/** From this many free units in a row on, they are drawn as one band. */
export const MIN_BAND = 6;
/** Height of a band, in units. */
const BAND = 2;

export interface RackBand {
  /** The lowest unit in it, and how many. */
  from: number;
  units: number;
  /** One band for all of them, or a line for each. */
  free: boolean;
  /** Its lower edge and height, in heights of one unit. */
  bottom: number;
  height: number;
}

export interface RackRows {
  /** From the floor up. */
  bands: RackBand[];
  /** Of the whole rack. */
  height: number;
  /** The lower edge of a unit; of the one above the last one, the top of the rack. */
  bottomOf: (unit: number) => number;
  /** The unit whose lower edge is nearest to this height. */
  unitAt: (height: number) => number;
}

export function rackRows(
  units: number,
  devices: readonly { at: number; units: number }[],
  every: boolean,
): RackRows {
  const used = new Set(devices.flatMap((d) => Array.from({ length: d.units }, (_, i) => d.at + i)));
  const runs: { from: number; units: number; free: boolean }[] = [];
  for (let u = 1; u <= units; u++) {
    const free = !used.has(u);
    const last = runs.at(-1);
    if (last?.free === free) last.units++;
    else runs.push({ from: u, units: 1, free });
  }
  let bottom = 0;
  const bands = runs.map((r): RackBand => {
    const band = r.free && !every && r.units >= MIN_BAND;
    const out = { ...r, free: band, bottom, height: band ? BAND : r.units };
    bottom += out.height;
    return out;
  });
  const height = bottom;
  return {
    ...{ bands, height },
    bottomOf: (unit) => {
      const b = bands.find((x) => unit < x.from + x.units);
      return b ? b.bottom + ((unit - b.from) / b.units) * b.height : height;
    },
    unitAt: (h) => {
      const b = bands.find((x) => h < x.bottom + x.height) ?? bands.at(-1);
      if (!b) return 1;
      return b.from + Math.round((Math.max(0, h - b.bottom) / b.height) * b.units);
    },
  };
}

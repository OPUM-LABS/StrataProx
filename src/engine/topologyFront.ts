// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { RealUse } from './realStorage.ts';
import type { Carries, Tone } from './topology.ts';

/**
 * What makes the devices of the drawing look like their fronts: the ports of a switch, the disks
 * of a server, a light, how full a storage is, a small picture of what a box is, and cables with
 * round corners. Everything drawn as in use is in the design or was read; what is not known (how
 * many ports a switch has, empty bays) is left out and never made up. Pure.
 */

/** A port or a disk. */
export interface FrontPart extends Carries {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: Tone;
  /** Nothing is plugged in, or nothing is on it. */
  free?: true;
  /** Taken down by the simulated failure. */
  failed?: boolean;
  /** What it is, for the pointer: `pve1 nic2 · bond0`. */
  about: string;
  /** `plug:switch0:server-1/1.0` or `disk:1:vm-pool`, the same for all disks of a storage; missing = free. */
  key?: string;
  /** Whose port it is: a server with the number of the cable in its bond, or a box. */
  owner?: {
    node?: number;
    member?: number;
    device?: string;
    /** Its port for remote maintenance. */
    care?: true;
    /** The server whose remote maintenance it is. */
    behind?: number;
  };
}
/** The line across a disk, its handle; null where it is too small for one. */
export const handleY = (p: FrontPart, disk: boolean): number | null =>
  disk && p.w >= 5 && p.h >= 10 ? p.y + 3 : null;
export type PartOf = Omit<FrontPart, 'x' | 'y' | 'w' | 'h'>;

/** The strip along the bottom of a device with its ports or disks. */
export interface Front {
  x: number;
  y: number;
  w: number;
  h: number;
  parts: FrontPart[];
}

/** As last read: all well, not all of it, down, or not read. */
export const LIGHTS = ['up', 'partly', 'down', 'unread'] as const;
export type LightState = (typeof LIGHTS)[number];
export interface Light {
  x: number;
  y: number;
  state: LightState;
}

/** How full a storage is, or will be with the data planned for it. */
export interface Fill {
  /** 0 to 1. */
  share: number;
  /** Can be over 100 where more is planned than fits. */
  percent: number;
  /** Up to here it is safe; missing = not known. */
  limit?: number;
  planned?: true;
  text: string;
}

/** A pool or folder of one server that is no storage of Proxmox VE. */
export interface PoolLook {
  id: string;
  node: number;
  name: string;
  kind: RealUse['kind'];
  layout: RealUse['layout'];
  set: RealUse['set'];
  /** Used part; null = not told. */
  share: number | null;
}
export const poolId = (node: number, name: string): string => `pool-${node}-${name}`;

/** What the last read adds to the drawing. */
export interface Looks {
  /** By the ID of a box, or `server-1`. */
  lights: Record<string, LightState>;
  /** Used part of a storage, by the ID of its box. */
  fills: Record<string, number>;
  /** Disks that are in a server, by its number. */
  disks: Record<number, number>;
  /** In the order they stand under their server. */
  pools: PoolLook[];
}

interface Shape {
  /** From one to the next, at most. */
  pitch: number;
  /** At least, in one row and in two; null = never two rows. */
  one: number;
  two: number | null;
  /** Height of one row, at most; `square`: never higher than wide. */
  row: number;
  square?: true;
}
export const PORTS: Shape = { pitch: 10, one: 8, two: 4.5, row: 8, square: true };
export const DISKS: Shape = { pitch: 10, one: 4, two: 3, row: 13 };
export const TILE_DISKS: Shape = { pitch: 7, one: 2.5, two: null, row: 5 };

interface Grid {
  rows: 1 | 2;
  pitch: number;
}
/** How so many parts go into this width: in one row, else in two; null = not at all. */
function gridFor(count: number, width: number, shape: Shape): Grid | null {
  for (const rows of [1, 2] as const) {
    const least = rows === 1 ? shape.one : shape.two;
    const pitch = Math.min(shape.pitch, width / Math.max(1, Math.ceil(count / rows)));
    if (least !== null && pitch >= least) return { rows, pitch };
  }
  return null;
}

export interface Row {
  used: readonly PartOf[];
  free: readonly PartOf[];
  /** All of them in the order they really have, where that is known. */
  order?: readonly PartOf[] | undefined;
  area: { x: number; y: number; w: number; h: number };
}

/**
 * Puts the parts of several devices beside each other, one above the other in pairs where one row
 * is too long. All devices get the same rows and sizes, so that two alike look alike: those the
 * fullest one needs. The free parts are left out of all where one has no room for them, and all
 * parts of a device where even the used ones do not fit: a few of many would be wrong.
 */
export function placeParts(devices: readonly Row[], shape: Shape, centred = false): FrontPart[][] {
  const gridsOf = (free: boolean) =>
    devices.map((d) => gridFor(d.used.length + (free ? d.free.length : 0), d.area.w, shape));
  const withFree = gridsOf(true).every((g) => g !== null);
  const grids = gridsOf(withFree);
  const fits = grids.filter((g) => g !== null);
  const rows = fits.some((g) => g.rows === 2) ? 2 : 1;
  // In two rows, those that had one are half as long and have room for the same size.
  const pitch = Math.min(...fits.filter((g) => g.rows === rows).map((g) => g.pitch));
  return devices.map(({ used, free, order, area }, i) => {
    const parts = withFree ? (order ?? [...used, ...free]) : used;
    if (!grids[i] || parts.length === 0) return [];
    const cols = Math.ceil(parts.length / rows);
    const w = pitch * 0.8;
    const gap = 1.5;
    const most = Math.min(shape.row, (area.h - (rows - 1) * gap) / rows);
    const h = shape.square ? Math.min(w, most) : most;
    const x0 = area.x + (centred ? (area.w - cols * pitch + pitch - w) / 2 : 0);
    const y0 = area.y + (area.h - rows * h - (rows - 1) * gap) / 2;
    return parts.map((p, k) => ({
      ...p,
      ...{ x: x0 + Math.floor(k / rows) * pitch, y: y0 + (k % rows) * (h + gap), w, h },
    }));
  });
}

// ------------------------------------------------------------------- small pictures

const STACK = 'M1 2H13V6H1Z M1 8H13V12H1Z M3.5 4H4.5 M3.5 10H4.5';
const DRUM =
  'M1.5 3.5C1.5 2 4 1 7 1S12.5 2 12.5 3.5 10 6 7 6 1.5 5 1.5 3.5Z M1.5 3.5V10.5C1.5 12 4 13 7 13S12.5 12 12.5 10.5V3.5 M1.5 7C1.5 8.5 4 9.5 7 9.5S12.5 8.5 12.5 7';
const VOTE = 'M2 1.5H12V12.5H2Z M4.5 7L6.5 9L9.7 4.8';
/** 14 × 14, drawn as lines. */
const GLYPHS: Record<string, string> = {
  pbs: STACK,
  veeam: STACK,
  'other-backup': STACK,
  offsite:
    'M4 11.5A3 3 0 0 1 4 5.5A4 4 0 0 1 11 6.5A2.5 2.5 0 0 1 11 11.5Z M7.2 9.8V6.8 M5.8 8L7.2 6.6L8.6 8',
  qdevice: VOTE,
  'san-witness': VOTE,
  pdm: 'M1.5 1.5H6V6H1.5Z M8 1.5H12.5V6H8Z M1.5 8H6V12.5H1.5Z M8 8H12.5V12.5H8Z',
  internet: 'M7 1A6 6 0 1 0 7 13A6 6 0 1 0 7 1Z M1 7H13 M7 1C4 4 4 10 7 13C10 10 10 4 7 1',
  router: 'M1 2H13V12H1Z M1 5.3H13 M1 8.7H13 M5 2V5.3 M9 5.3V8.7 M5 8.7V12',
  'shared-storage': DRUM,
  'san-a': DRUM,
  'san-b': DRUM,
};
export const GLYPH = 14;

export interface Glyph {
  x: number;
  y: number;
  d: string;
}

/** The picture of a box at its left, where the text in its middle leaves room; else none. */
export function glyphOf(b: {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string | undefined;
}): Glyph | null {
  const d = GLYPHS[b.id] ?? (b.id.startsWith('extra-') ? DRUM : undefined);
  if (!d || b.h < GLYPH + 8) return null;
  const text = Math.max(b.title.length * 6.2, (b.sub?.length ?? 0) * 4.8);
  if ((b.w - text) / 2 < 8 + GLYPH + 3) return null;
  return { x: b.x + 8, y: b.y + (b.h - GLYPH) / 2, d };
}

/** Where the two lines of a box stand, from its top. */
export function textLines(b: { h: number; sub?: string; front?: Front; fill?: Fill }): {
  title: number;
  sub: number;
} {
  if (b.front) return { title: 17, sub: 31 };
  const small = b.h < 40;
  const up = b.fill ? (small ? 1 : 4) : 0;
  if (!b.sub) return { title: b.h / 2 + 4 - up, sub: 0 };
  return small ? { title: 12 - up, sub: 24 - up } : { title: 20 - up, sub: 35 - up };
}

// ------------------------------------------------------------------- cables

/**
 * The same way with round corners. It knows absolute M, H and V, which is all the layout draws; a
 * corner is as round as the shorter of its two sides allows.
 */
export function softPath(d: string, radius = 7): string {
  const n = (v: number) => String(Math.round(v * 100) / 100);
  return d
    .split(/(?=M)/)
    .map((part) => {
      const pts: [number, number][] = [];
      for (const [, op, a, b] of part.matchAll(/([MHV])\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?/g)) {
        const [x, y] = pts.at(-1) ?? [0, 0];
        pts.push(
          op === 'M' ? [Number(a), Number(b)] : op === 'H' ? [Number(a), y] : [x, Number(a)],
        );
      }
      // Steps of no length have no direction.
      const way = pts.filter(
        (p, i) => i === 0 || p[0] !== pts[i - 1]![0] || p[1] !== pts[i - 1]![1],
      );
      const [start] = way;
      if (!start) return '';
      return way.slice(1).reduce(
        (out, p, i) => {
          const from = way[i]!;
          const next = way[i + 2];
          const len = Math.abs(p[0] - from[0]) + Math.abs(p[1] - from[1]);
          const after = next ? Math.abs(next[0] - p[0]) + Math.abs(next[1] - p[1]) : 0;
          const straight = !next || (from[0] === p[0]) === (p[0] === next[0]);
          const r = straight ? 0 : Math.min(radius, len / 2, after / 2);
          if (r < 0.5) return `${out} L${n(p[0])} ${n(p[1])}`;
          const [dx, dy] = [Math.sign(p[0] - from[0]), Math.sign(p[1] - from[1])];
          const [ex, ey] = [Math.sign(next![0] - p[0]), Math.sign(next![1] - p[1])];
          return `${out} L${n(p[0] - dx * r)} ${n(p[1] - dy * r)} Q${n(p[0])} ${n(p[1])} ${n(p[0] + ex * r)} ${n(p[1] + ey * r)}`;
        },
        `M${n(start[0])} ${n(start[1])}`,
      );
    })
    .filter(Boolean)
    .join(' ');
}

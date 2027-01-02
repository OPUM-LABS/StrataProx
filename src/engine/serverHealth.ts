// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ServerFacts } from '../model/serverFacts.ts';

/**
 * Services that keep failing and the UPS of a running server (PLAN.md v1.44), from what the
 * collector read. Pure.
 */

type Json = unknown;
const rec = (v: Json): Record<string, Json> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {};
const text = (v: Json, max = 128) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export type ServerService = NonNullable<ServerFacts['services']>[number];
export type ServerUps = NonNullable<ServerFacts['ups']>;

/** So many restarts in a row while it is starting again: it does not come up. */
const STUCK = 3;
/** Restarts that count as often when there is at least one a day; a few in a year are normal. */
const OFTEN = 10;

/**
 * `systemctl show` blocks of the units that failed or were restarted; undefined = not read.
 * `uptime` in seconds: systemd counts restarts since the last start by hand or of the server.
 */
export function readServices(v: Json, uptime: number | null): ServerService[] | undefined {
  if (typeof v !== 'string') return undefined;
  const days = Math.max(1, (uptime ?? 0) / 86_400);
  return v
    .split(/\n\s*\n/)
    .flatMap((block): ServerService[] => {
      const props = new Map(
        block.split('\n').map((l) => {
          const i = l.indexOf('=');
          return [l.slice(0, i).trim(), l.slice(i + 1).trim()] as const;
        }),
      );
      const name = (props.get('Id') ?? '').replace(/\.service$/, '').slice(0, 128);
      const restarts = Math.max(0, Math.trunc(Number(props.get('NRestarts')) || 0));
      const active = props.get('ActiveState');
      const starting = active === 'activating' || props.get('SubState') === 'auto-restart';
      const about = (props.get('About') ?? '').slice(0, 128);
      const more = about ? { about } : {};
      if (!name) return [];
      if (active === 'failed') return [{ name, state: 'failed', restarts, ...more }];
      return (starting && restarts >= STUCK) || (restarts >= OFTEN && restarts / days >= 1)
        ? [{ name, state: 'restarting', restarts, ...more }]
        : [];
    })
    .slice(0, 100);
}

/** How long a battery lasts, where a UPS says so; some answer 0 or nothing. */
function lasts(runtime: string, perMinute: number, load: string) {
  const minutes = Math.floor(parseFloat(runtime) / perMinute);
  const percent = Math.round(parseFloat(load));
  return minutes > 0 ? { minutes, ...(percent > 0 ? { load: percent } : {}) } : {};
}

/** The collector's `ups` section; undefined = not read. */
export function readUps(v: Json): ServerUps | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const root = rec(v);
  const nut = rec(root.nut);
  const apc = rec(root.apcupsd);
  const on = (x: Record<string, Json>) => text(x.active) === 'active';
  // `COMMLOST`: apcupsd runs, but the UPS does not answer.
  const apcStatus = text(apc.status)
    .replace(/\s*COMMLOST\s*/, ' ')
    .trim();
  return {
    usb: (Array.isArray(root.usb) ? root.usb : [])
      .map(rec)
      .map((u) => {
        const maker = text(u.maker);
        // APC adds its firmware: "Back-UPS ES 700G FW:871.O4 .I USB FW:O4".
        const product = text(u.product)
          .replace(/\s+FW:.*$/, '')
          .replace(/\s+/g, ' ');
        return product.toLowerCase().startsWith(maker.toLowerCase())
          ? product
          : `${maker} ${product}`.trim();
      })
      .map((name) => name || 'USB')
      .slice(0, 16),
    monitors: [
      ...(Array.isArray(nut.monitors) ? nut.monitors : [])
        .map(rec)
        .map((m) => ({
          ...{ name: text(m.ups), status: text(m.status, 64) || null },
          // Seconds.
          ...lasts(text(m.runtime), 60, text(m.load)),
        }))
        .filter((m) => m.name),
      ...(on(apc)
        ? [
            {
              ...{ name: 'apcupsd', status: apcStatus.slice(0, 64) || null },
              // “42.0 Minutes”
              ...lasts(text(apc.runtime), 1, text(apc.load)),
            },
          ]
        : []),
    ].slice(0, 16),
    running: on(nut) || on(apc),
    other: root.other === true,
  };
}

export type UpsProblem =
  /** Plugged in, but no program looks at it. */
  | { kind: 'unwatched'; names: string[] }
  /** The program that shuts the server down is off. */
  | { kind: 'off'; names: string[] }
  /** It asks for a UPS that does not answer. */
  | { kind: 'silent'; names: string[] }
  /** The UPS asks for a new battery. */
  | { kind: 'battery'; names: string[] };

/** Why the server would not shut down in time; null = nothing found, or no UPS in sight. */
export function upsProblem(ups: ServerUps): UpsProblem | null {
  // Programs of the makers tell the script nothing.
  if (ups.other) return null;
  if (ups.monitors.length === 0)
    return ups.usb.length > 0 ? { kind: 'unwatched', names: ups.usb } : null;
  const names = (list: ServerUps['monitors']) => list.map((m) => m.name);
  if (!ups.running) return { kind: 'off', names: names(ups.monitors) };
  const silent = ups.monitors.filter((m) => m.status === null);
  if (silent.length > 0) return { kind: 'silent', names: names(silent) };
  // RB in NUT, REPLACEBATT in apcupsd.
  const battery = ups.monitors.filter((m) => /\b(RB|REPLACEBATT)\b/.test(m.status ?? ''));
  return battery.length > 0 ? { kind: 'battery', names: names(battery) } : null;
}

/** It hears from a UPS that answers and shuts down with it. */
export const hearsUps = (ups: ServerUps): boolean =>
  ups.running && ups.monitors.some((m) => m.status !== null);

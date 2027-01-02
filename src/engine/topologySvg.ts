// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { notThere } from './notThere.ts';
import { poolsOf } from './topologyLive.ts';
import { liveState, signSpots } from './topologySigns.ts';
import type { PoolLook } from './topologyFront.ts';
import { fit, fitList } from '../lib/fitText.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import {
  buildTopology,
  cardLineY,
  strandsOf,
  trafficOf,
  type Carries,
  type Tone,
  type TopoBox,
  type TopoLane,
  type TopoNode,
  type TopoRoom,
  type Topology,
} from './topology.ts';

import { handleY, softPath, textLines, type Front, type FrontPart } from './topologyFront.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { guestsByServer } from './guestCompare.ts';
import { TRAFFIC_COLOR } from './trafficColors.ts';
/**
 * The topology as one standalone SVG file (PLAN.md v1.6 item 6): the same layout as the live
 * diagram, in fixed light colours for print, with the caption and the legend as text under
 * the drawing. No classes, scripts or external fonts, so it opens in a browser and in office
 * suites alike. Pure.
 */

const COLOR: Record<Tone, string> = {
  ...TRAFFIC_COLOR,
  muted: '#a1a1aa',
  danger: '#dc2626',
};
const TEXT = '#18181b';
const SUBTEXT = '#71717a';
const LINE = '#d4d4d8';
const RED_TEXT = '#dc2626';
const RED_TINT = '#fef2f2';
const SANS =
  "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO =
  "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Attrs = Record<string, string | number | undefined>;
const attrs = (a: Attrs) =>
  Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join('');
const el = (name: string, a: Attrs, body?: string) =>
  body === undefined ? `<${name}${attrs(a)}/>` : `<${name}${attrs(a)}>${body}</${name}>`;
const text = (a: Attrs, s: string) => el('text', a, esc(s));

const tone = (p: { tone: Tone; failed?: boolean }): Tone => (p.failed ? 'danger' : p.tone);
const dash = (p: { dashed?: boolean; failed?: boolean }) =>
  p.failed ? '4 3' : p.dashed ? '5 4' : undefined;

/** A dot in the colour of its traffic; a square with a stripe for each when there are several. */
function mark(
  p: Carries & { tone: Tone; failed?: boolean },
  x: number,
  y: number,
  r: number,
): string {
  const all = trafficOf(p);
  if (p.failed || all.length < 2) return el('circle', { cx: x, cy: y, r, fill: COLOR[tone(p)] });
  const h = (2 * r) / all.length;
  return all
    .map((c, i) =>
      el('rect', { x: x - r, y: y - r + i * h, width: 2 * r, height: h, fill: COLOR[c] }),
    )
    .join('');
}

/** Lays the legend out in rows of swatch + label; returns the SVG and its height. */
function legendRows(topo: Topology, y0: number): { svg: string; height: number } {
  const parts: string[] = [];
  let x = 16;
  let y = y0;
  for (const l of topo.legend) {
    const w = 22 + l.label.length * 5.8 + 14;
    if (x + w > topo.width - 16 && x > 16) {
      x = 16;
      y += 16;
    }
    parts.push(
      el('line', {
        x1: x,
        y1: y - 3.5,
        x2: x + 16,
        y2: y - 3.5,
        stroke: COLOR[l.tone],
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
      }),
      text({ x: x + 22, y, 'font-size': 10.5, fill: TEXT }, l.label),
    );
    x += w;
  }
  return { svg: parts.join(''), height: topo.legend.length ? y - y0 + 16 : 0 };
}

/** A port or a disk: in the colour of its traffic, a stripe for each; an empty one is a frame. */
function part(p: FrontPart, disk = false): string {
  const at = { x: p.x, y: p.y, width: p.w, height: p.h, rx: 1 };
  if (p.free) return el('rect', { ...at, fill: '#ffffff', stroke: LINE, 'stroke-width': 0.75 });
  const all = trafficOf(p);
  const handle = handleY(p, disk);
  if (p.failed || all.length < 2)
    return (
      el('rect', { ...at, fill: COLOR[tone(p)] }) +
      (handle === null
        ? ''
        : el('line', { x1: p.x + 1.5, x2: p.x + p.w - 1.5, y1: handle, y2: handle, stroke: '#ffffff', 'stroke-width': 0.9 })) // prettier-ignore
    );
  const h = p.h / all.length;
  return all
    .map((c, i) => el('rect', { x: p.x, y: p.y + i * h, width: p.w, height: h, fill: COLOR[c] }))
    .join('');
}

/** The strip along the bottom of a device, with its ports or disks. */
const front = (f: Front, failed: boolean | undefined, disks: boolean): string =>
  el('path', {
    d: `M${f.x + 0.6} ${f.y} H${f.x + f.w - 0.6} V${f.y + f.h - 3} Q${f.x + f.w - 0.6} ${f.y + f.h - 0.6} ${f.x + f.w - 3} ${f.y + f.h - 0.6} H${f.x + 3} Q${f.x + 0.6} ${f.y + f.h - 0.6} ${f.x + 0.6} ${f.y + f.h - 3} Z`,
    fill: failed ? '#fee2e2' : '#f4f4f5',
  }) + f.parts.map((p) => part(p, disks)).join('');

const roomFill = (r: TopoRoom) => (r.failed ? RED_TINT : '#fafafa');

/** A room as a framed area behind what stands in it. */
const roomFrame = (r: TopoRoom): string =>
  el('rect', {
    x: r.x,
    y: r.y,
    width: r.w,
    height: r.h,
    rx: 8,
    fill: roomFill(r),
    stroke: r.failed ? COLOR.danger : LINE,
    'stroke-width': r.failed ? 1.5 : 1,
    'stroke-dasharray': r.dashed || r.failed ? '5 4' : undefined,
  });

/** The room's name in its top left corner, on a tag over the cables that cross it. */
function roomLabel(r: TopoRoom): string {
  const label = fit(r.label, r.w - 20, 5.6);
  return (
    el('rect', {
      x: r.x + 5,
      y: r.y + 3,
      width: label.length * 5.7 + 10,
      height: 14,
      rx: 3,
      fill: roomFill(r),
    }) +
    text(
      {
        x: r.x + 10,
        y: r.y + 13,
        'font-size': 10.5,
        'font-weight': 600,
        fill: r.failed ? RED_TEXT : SUBTEXT,
      },
      label,
    )
  );
}

/** How full a storage is, with a mark up to where it is safe. */
function bar(b: TopoBox, x: number, y: number, w: number, h: number): string {
  const f = b.fill!;
  return [
    el('rect', { x, y, width: w, height: h, rx: 1.5, fill: '#e4e4e7' }),
    el('rect', {
      ...{ x, y, width: w * f.share, height: h, rx: 1.5, fill: COLOR[tone(b)] },
      'fill-opacity': f.planned ? 0.55 : undefined,
    }),
    f.limit
      ? el('rect', { x: x + w * f.limit - 0.5, y: y - 1, width: 1, height: h + 1, fill: TEXT })
      : '',
  ].join('');
}

function box(b: TopoBox): string {
  if (b.h === 0)
    return text(
      {
        x: b.x + b.w / 2,
        y: b.y + 10,
        'text-anchor': 'middle',
        'font-size': 11,
        'font-weight': 500,
        fill: b.failed ? RED_TEXT : b.tone === 'muted' ? SUBTEXT : COLOR[b.tone],
      },
      b.title,
    );
  const t = tone(b);
  // A ground of its own: no cable behind it shows through the text.
  const at = { x: b.x, y: b.y, width: b.w, height: b.h, rx: 4 };
  const frame =
    el('rect', { ...at, fill: '#ffffff' }) +
    el('rect', {
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      rx: 4,
      fill: t === 'muted' ? '#ffffff' : COLOR[t],
      'fill-opacity': t === 'muted' ? undefined : 0.1,
      stroke: COLOR[t],
      'stroke-width': b.failed ? 2 : 1.25,
      'stroke-dasharray': dash(b),
    });
  if (b.cells) {
    const cells = b.cells.map(
      (c) =>
        el('rect', {
          x: c.x,
          y: b.y + 8,
          width: c.w,
          height: 20,
          rx: 3,
          fill: c.failed ? RED_TINT : '#ffffff',
          'fill-opacity': c.failed ? undefined : 0.7,
          stroke: c.failed ? COLOR.danger : LINE,
          'stroke-width': c.failed ? 1.5 : 1,
          'stroke-dasharray': c.failed ? '4 3' : undefined,
        }) +
        text(
          {
            x: c.x + c.w / 2,
            y: b.y + 21.5,
            'text-anchor': 'middle',
            'font-family': MONO,
            'font-size': 11,
            'font-weight': c.failed ? 600 : undefined,
            fill: c.failed ? RED_TEXT : TEXT,
          },
          fit(c.text, c.w - 8, 6.4),
        ),
    );
    const f = b.fill;
    const barW = f ? b.w - 32 - f.text.length * 5 : 0;
    return [
      frame,
      ...cells,
      f ? bar(b, b.x + 12, b.y + 68, barW, 5) : '',
      f ? text({ x: b.x + 20 + barW, y: b.y + 74, 'font-size': 11, fill: TEXT }, f.text) : '',
      text(
        { x: b.x + 12, y: b.y + 46, 'font-size': 12, 'font-weight': 600, fill: TEXT },
        fit(b.title, b.w - 24, 6.6),
      ),
      b.sub
        ? text(
            { x: b.x + 12, y: b.y + 60, 'font-size': 11, fill: SUBTEXT },
            fitList(b.sub, b.w - 24, 5.7, ' · '),
          )
        : '',
    ].join('');
  }
  const small = b.h < 40;
  const line = textLines(b);
  return [
    frame,
    b.front ? front(b.front, b.failed, false) : '',
    b.fill ? bar(b, b.x + 1, b.y + b.h - 5, b.w - 2, 4) : '',
    b.glyph
      ? el('path', {
          d: b.glyph.d,
          transform: `translate(${b.glyph.x} ${b.glyph.y})`,
          fill: 'none',
          stroke: COLOR[t],
          'stroke-width': 1.2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      : '',
    text(
      {
        x: b.x + b.w / 2,
        y: b.y + line.title,
        'text-anchor': 'middle',
        'font-size': small ? 11 : 12,
        'font-weight': 600,
        fill: TEXT,
      },
      fit(b.title, b.w - 12, small ? 5.8 : 6.4),
    ),
    b.sub
      ? text(
          {
            x: b.x + b.w / 2,
            y: b.y + line.sub,
            'text-anchor': 'middle',
            'font-size': 10.5,
            fill: SUBTEXT,
          },
          fitList(b.sub, b.w - 12, 5.6, ' · '),
        )
      : '',
  ].join('');
}

function lane(l: TopoLane): string {
  return [
    ...strandsOf(l, 2.5).map((s) =>
      el('line', {
        x1: l.x1,
        y1: l.y + s.offset,
        x2: l.x2,
        y2: l.y + s.offset,
        stroke: COLOR[s.tone],
        'stroke-width': s.width,
        'stroke-linecap': 'round',
        'stroke-dasharray': dash(l),
      }),
    ),
    mark(l, 20, l.y - (l.detail ? 4 : 0), 3.5),
    text(
      {
        x: 28,
        y: l.y - (l.detail ? 1 : -3),
        'font-family': MONO,
        'font-size': 11,
        'font-weight': 600,
        fill: TEXT,
      },
      fitList(l.label, l.x1 - 34, 6.6),
    ),
    l.detail
      ? text(
          {
            x: 28,
            y: l.y + 11,
            'font-size': 10.5,
            'font-weight': l.failed ? 600 : undefined,
            fill: l.failed ? RED_TEXT : SUBTEXT,
          },
          fitList(l.detail, l.x1 - 34, 5.4),
        )
      : '',
    l.detail2
      ? text(
          { x: 28, y: l.y + 21, 'font-size': 10.5, fill: l.failed ? RED_TEXT : SUBTEXT },
          fitList(l.detail2, l.x1 - 34, 5.4),
        )
      : '',
  ].join('');
}

function node(n: TopoNode): string {
  const parts = [
    el('rect', {
      x: n.x,
      y: n.y,
      width: n.w,
      height: n.h,
      rx: 4,
      fill: n.failed ? RED_TINT : '#ffffff',
      stroke: n.failed ? COLOR.danger : LINE,
      'stroke-width': n.failed ? 2 : 1.25,
      'stroke-dasharray': dash(n),
    }),
    n.front ? front(n.front, n.failed, true) : '',
  ];
  const spacing = n.ports.length > 1 ? n.ports[1]!.x - n.ports[0]!.x : n.w;
  for (const p of n.ports) {
    const full = p.label.length * 5.4 + 16;
    const named = full <= spacing - 3;
    const w = named ? full : 11;
    parts.push(
      el('rect', {
        x: p.x - w / 2,
        y: n.y - (named ? 8 : 5.5),
        width: w,
        height: named ? 15 : 11,
        rx: named ? 4 : 3,
        fill: '#ffffff',
        stroke: LINE,
        'stroke-width': 1,
      }),
      mark(p, named ? p.x - w / 2 + 6 : p.x, n.y - 0.5 + (named ? 0 : 0.5), 2.5),
      named
        ? text(
            {
              x: p.x + 3,
              y: n.y + 3,
              'text-anchor': 'middle',
              'font-family': MONO,
              'font-size': 10,
              'font-weight': 600,
              fill: TEXT,
            },
            p.label,
          )
        : '',
    );
  }
  parts.push(
    text({ x: n.x + 10, y: n.y + 24, 'font-size': 13, 'font-weight': 600, fill: TEXT }, n.title),
    text(
      {
        x: n.stacked ? n.x + 10 : n.x + n.w - 10,
        y: n.y + (n.stacked ? 37 : 24),
        'text-anchor': n.stacked ? 'start' : 'end',
        'font-family': MONO,
        'font-size': 10.5,
        'font-weight': n.failed ? 600 : undefined,
        fill: n.failed ? RED_TEXT : SUBTEXT,
      },
      n.sub ?? '',
    ),
  );
  for (const tile of n.tiles ?? [])
    parts.push(
      el('rect', {
        x: tile.x,
        y: tile.y,
        width: tile.w,
        height: tile.h,
        rx: 3,
        fill: tile.failed ? RED_TINT : '#fafafa',
        stroke: tile.failed ? COLOR.danger : LINE,
        'stroke-width': tile.failed ? 1.5 : 1,
        'stroke-dasharray': dash(tile),
      }),
      text(
        { x: tile.x + 7, y: tile.y + 13, 'font-size': 11, 'font-weight': 600, fill: TEXT },
        tile.title,
      ),
      text(
        {
          x: tile.x + 7,
          y: tile.y + 24,
          'font-family': MONO,
          'font-size': 10,
          fill: tile.failed ? RED_TEXT : SUBTEXT,
        },
        fit(tile.sub, tile.w - 12, 6.1),
      ),
      ...tile.disks.map((p) => part(p, true)),
    );
  n.facts.forEach((f, i) =>
    parts.push(
      text(
        { x: n.x + 10, y: cardLineY(n, i), 'font-size': 11, fill: SUBTEXT },
        fitList(f, n.w - 18, 5.6, ' · '),
      ),
    ),
  );
  n.rows.forEach((r, i) => {
    const y = cardLineY(n, n.facts.length + i);
    const labelW = r.label.length * 6.6 + 8;
    parts.push(
      mark(r, n.x + 13, y - 3, 3.5),
      text(
        { x: n.x + 22, y, 'font-family': MONO, 'font-size': 11, fill: r.failed ? RED_TEXT : TEXT },
        fit(r.label, n.w - 28, 6.6),
      ),
      n.w - 30 - labelW >= 28
        ? text(
            { x: n.x + 22 + labelW, y, 'font-size': 10.5, fill: SUBTEXT },
            fitList(r.detail, n.w - 30 - labelW, 5.3),
          )
        : '',
    );
  });
  return parts.join('');
}

/** As in the app (components/topology/SignMark.tsx). */
const noCableMark = (x: number, y: number): string =>
  el('circle', { cx: x, cy: y, r: 6.5, fill: '#e2e8f0', stroke: '#ffffff', 'stroke-width': 1.5 }) +
  el('path', {
    d: `M${x - 2.6} ${y} H${x + 2.6}`,
    ...{ stroke: '#475569', 'stroke-width': 1.8, 'stroke-linecap': 'round' },
  });

/** What the last read says of ports without a cable, on this drawing. */
function noCableOn(
  topo: Topology,
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  servers: Record<string, ServerFacts>,
) {
  const signs = liveState(config, plan, servers, locale)?.signs ?? [];
  return {
    at: signSpots(topo, signs.filter((s) => s.kind === 'noCable'), config), // prettier-ignore
    text: MESSAGES[locale].engine.topology.signs.noCable,
  };
}

/** The diagram as a standalone SVG document, with `title` as its accessible name. */
/** `heading`: a line above it, for a picture that goes on its way alone. */
export function topologySvg(
  topo: Topology,
  title: string,
  heading = '',
  /** Ports without a cable on purpose, and what their mark means. */
  noCable: { at: readonly { x: number; y: number }[]; text: string } = { at: [], text: '' },
  /** What is drawn and not on the servers. */
  missing = '',
): string {
  const above = heading ? 30 : 0;
  const line = (noCable.at.length > 0 ? 16 : 0) + (missing ? 16 : 0);
  const captionY = topo.height + 14;
  const legend = legendRows(topo, captionY + 20 + line);
  const height = Math.ceil(captionY + 8 + line + (topo.legend.length ? legend.height + 4 : 0));
  const edges = topo.edges.map((e) =>
    [
      // Only straight risers and drops carry several kinds: moving them sideways is enough.
      ...strandsOf(e, e.width ?? 1.5).map((s) =>
        el('path', {
          d: softPath(e.d),
          stroke: COLOR[s.tone],
          'stroke-width': s.width,
          'stroke-dasharray': dash(e),
          transform: s.offset ? `translate(${s.offset} 0)` : undefined,
        }),
      ),
      e.label
        ? text(
            {
              x: e.label.at.x,
              y: e.label.at.y,
              'text-anchor': 'middle',
              'font-size': 10.5,
              fill: SUBTEXT,
              stroke: 'none',
            },
            e.label.text,
          )
        : '',
    ].join(''),
  );
  const body = [
    el('title', {}, esc(title)),
    el('desc', {}, esc(topo.caption)),
    el('rect', {
      y: -above || undefined,
      width: topo.width,
      height: height + above,
      fill: '#ffffff',
    }),
    heading
      ? text(
          { x: 16, y: -10, 'font-size': 13, 'font-weight': 600, fill: TEXT },
          fit(heading, topo.width - 32, 7),
        )
      : '',
    ...topo.rooms.map(roomFrame),
    el('g', { fill: 'none', 'stroke-linecap': 'round' }, edges.join('')),
    ...topo.lanes.map(lane),
    ...topo.junctions.map((j) => mark(j, j.x, j.y, trafficOf(j).length > 1 && !j.failed ? 4 : 3)),
    ...topo.rooms.map(roomLabel),
    ...topo.boxes.map(box),
    ...topo.nodes.map(node),
    text(
      { x: 16, y: captionY, 'font-size': 10.5, fill: SUBTEXT },
      fit(topo.caption, topo.width - 32, 5.2),
    ),
    ...noCable.at.map(({ x, y }) => noCableMark(x, y)),
    missing
      ? text(
          { x: 16, y: captionY + line, 'font-size': 10.5, 'font-weight': 600, fill: TEXT },
          fit(missing, topo.width - 32, 5.6),
        )
      : '',
    noCable.at.length > 0
      ? noCableMark(22, captionY + 12) +
        text({ x: 34, y: captionY + 16, 'font-size': 10.5, fill: SUBTEXT }, noCable.text)
      : '',
    legend.svg,
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
${el(
  'svg',
  {
    xmlns: 'http://www.w3.org/2000/svg',
    width: topo.width,
    height: height + above,
    viewBox: `0 ${-above} ${topo.width} ${height + above}`,
    role: 'img',
    'font-family': SANS,
  },
  `\n${body}\n`,
)}
`;
}

/** Only of a cluster that is there: before that, a disk may hold a pool of its former life. */
const drawnPools = (
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  servers: Record<string, ServerFacts>,
): PoolLook[] =>
  liveState(config, plan, servers, locale)
    ? poolsOf(config, servers).map((p) => ({ ...p, share: null }))
    : [];

/** Width the exports lay the diagram out for: the wide layout, about an A4 page's width. */
export const EXPORT_WIDTH = 760;

/**
 * To save and send: as in the full-width view, where every server has a card of its own if that is
 * possible, with the name of the project and the day.
 */
export function savedTopologySvg(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  servers: Record<string, ServerFacts>,
  day: string,
): string {
  const guests = guestsByServer(config, servers);
  const pools = drawnPools(config, plan, locale, servers);
  const at = (width: number) => buildTopology(config, plan, locale, { width, guests, pools });
  const tries = [900, 1050, 1200].map(at);
  const topo = tries.find((x) => x.nodes.every((n) => !n.tiles)) ?? tries[0]!;
  const title = `${config.meta.name}: ${MESSAGES[locale].output.summary.topology}`;
  const none = noCableOn(topo, config, plan, locale, servers);
  return topologySvg(
    topo,
    title,
    `${config.meta.name} · ${day}`,
    none,
    missingOf(config, plan, locale, servers),
  );
}

/** `In the design, but not on the servers: vmbr1.`; '' = all of it is there, or nobody has read them. */
function missingOf(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  servers: Record<string, ServerFacts>,
): string {
  // prettier-ignore
  if (!config.meta.running) return '';
  const m = notThere(config, plan, servers);
  const all = [...m.bridges, ...m.storages];
  return all.length > 0 ? MESSAGES[locale].engine.topology.live.notThere(all.join(', ')) : '';
}

/** The project's topology as `topology.svg` (and the picture in the PDF). */
export function exportTopologySvg(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  servers: Record<string, ServerFacts> = {},
): string {
  const guests = guestsByServer(config, servers);
  const pools = drawnPools(config, plan, locale, servers);
  const topo = buildTopology(config, plan, locale, { width: EXPORT_WIDTH, guests, pools });
  const title = `${config.meta.name}: ${MESSAGES[locale].output.summary.topology}`;
  return topologySvg(
    topo,
    title,
    '',
    noCableOn(topo, config, plan, locale, servers),
    missingOf(config, plan, locale, servers),
  );
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { storageTargets } from '../../model/backupTargets.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { Locale } from '../../i18n/types.ts';
import { isMetro, isTwoSites, serversAt, siteName, SITE_LETTER } from '../../model/derive.ts';
import { zfsReplication, holdsDisks, planStorages } from '../../model/extraStorage.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { openQuestions } from '../confirm.ts';
import { cephCapacity } from '../cephCapacity.ts';
import type { NetworkPlan } from '../networkGenerator.ts';
import { allNodes } from '../networkRenderer.ts';
import { switchCount } from '../switchFailure.ts';
import { fit } from '../../lib/fitText.ts';
import { TRAFFIC_COLOR } from '../trafficColors.ts';

/**
 * The picture of the overview: network, servers, storage and backup in plain words, for readers
 * who know none of the terms of the technical drawing (topologySvg.ts). The colours of storage
 * and backup are the same there. What nobody confirmed of a running cluster is dashed and says
 * so. Standalone, without fonts or classes. Pure.
 */

export const PICTURE_WIDTH = 760;
const M = 16;
/** Network, servers and storage; the backup stands beside them. */
const MAIN = 512;
const SIDE_X = M + MAIN + 40;
const SIDE_W = PICTURE_WIDTH - M - SIDE_X;
const GAP = 14;
const PAD = 10;
/** The title of the frame around the servers. */
const HEADER = 50;
const SERVER_H = 36;
/** Servers side by side, over both rooms. */
const PER_ROW = 4;
/** More servers are only counted. */
const MAX_BOXES = 12;

const TEXT = '#18181b';
const SUBTEXT = '#52525b';
const LINE = '#a1a1aa';
const STORAGE = TRAFFIC_COLOR.storage;
const BACKUP = TRAFFIC_COLOR.backup;
const SANS =
  "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (name: string, a: Record<string, string | number | undefined>, body?: string) => {
  const attrs = Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join('');
  return body === undefined ? `<${name}${attrs}/>` : `<${name}${attrs}>${body}</${name}>`;
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  /** Lines under the title. */
  lines?: string[];
  color?: string;
  dashed?: boolean;
}

/** Breaks a text at spaces into lines of at most `chars` characters. */
export function wrap(text: string, chars: number): string[] {
  const out: string[] = [];
  for (const word of text.split(' ')) {
    const last = out.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= chars) out[out.length - 1] += ` ${word}`;
    else out.push(word);
  }
  return out;
}

const TITLE_CHAR = 7.2;
const LINE_CHAR = 5.9;

/** A title with lines under it, centred on `x`; `y` is the baseline of the title. */
const words = (x: number, y: number, room: number, title: string, lines: string[]): string =>
  [
    el(
      'text',
      { x, y, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: TEXT },
      esc(fit(title, room, TITLE_CHAR)),
    ),
    ...lines.map((l, i) =>
      el(
        'text',
        { x, y: y + 16 + i * 15, 'text-anchor': 'middle', 'font-size': 11, fill: SUBTEXT },
        esc(fit(l, room, LINE_CHAR)),
      ),
    ),
  ].join('');

function box({ x, y, w, h, title, lines = [], color, dashed }: Box): string {
  const top = y + (h - 15 - lines.length * 15) / 2 + 12;
  return (
    el('rect', {
      x,
      y,
      width: w,
      height: h,
      rx: 6,
      fill: color ?? '#ffffff',
      'fill-opacity': color ? 0.1 : undefined,
      stroke: color ?? LINE,
      'stroke-width': 1.5,
      'stroke-dasharray': dashed ? '6 4' : undefined,
    }) + words(x + w / 2, top, w - 14, title, lines)
  );
}

/** A room by its own name, or as `Room A`. */
const roomTitle = (config: ProjectConfig, site: 0 | 1, room: (letter: string) => string) => {
  const name = siteName(config, site);
  return name === SITE_LETTER[site] ? room(name) : name;
};

const line = (d: string, color = LINE, dashed = false) =>
  el('path', {
    d,
    fill: 'none',
    stroke: color,
    'stroke-width': 2,
    'stroke-dasharray': dashed ? '6 4' : undefined,
  });
/** The head of an arrow that points right at `x`. */
const head = (x: number, y: number, color: string) =>
  el('path', { d: `M${x - 9} ${y - 5} L${x} ${y} L${x - 9} ${y + 5} Z`, fill: color });

/** What the document says elsewhere too, so that both agree. */
export interface PictureFacts {
  /** How far the backups go back, in words; '' = not known. */
  reach: string;
  /** The second switch takes over everything, by the failure simulation. */
  switchCovered: boolean;
  /** So many guests are on the disks of one server only. */
  onOne: number;
}

export function overviewSvg(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  { reach, switchCovered, onOne }: PictureFacts,
): string {
  const t = MESSAGES[locale].engine.report.picture;
  const d = plan.derived;
  const open = new Set(openQuestions(config));
  const { storage, backup } = config;
  const nodes = allNodes(config);
  const parts: string[] = [];
  const under: string[] = [];

  // ---- The network above the servers
  const net: Box = {
    x: M,
    y: M,
    w: MAIN,
    h: 48,
    title: t.network,
    lines: [
      open.has('switches')
        ? t.switchesUnknown
        : switchCount(config) === 1
          ? t.oneSwitch
          : switchCovered
            ? t.switches
            : t.switchesPart,
    ],
    dashed: open.has('switches'),
  };
  parts.push(box(net));
  let y = net.y + net.h + 34;

  // ---- The servers in a frame, or in one per room: what touches it, touches all of them
  const groups = isTwoSites(config)
    ? ([0, 1] as const).map((site) => ({
        name: roomTitle(config, site, t.room),
        hosts: nodes.filter((n) => serversAt(config, site).includes(n.index)),
      }))
    : [{ name: '', hosts: nodes }];
  const areaW = (MAIN - (groups.length - 1) * GAP) / groups.length;
  const perRow = PER_ROW / groups.length;
  const rows = nodes.length > MAX_BOXES ? 0 : Math.max(...groups.map((g) => Math.ceil(g.hosts.length / perRow))); // prettier-ignore
  const areaH = HEADER + rows * (SERVER_H + PAD);
  const serversTop = y;
  groups.forEach(({ name, hosts }, i) => {
    const x = M + i * (areaW + GAP);
    const count = t.servers(hosts.length);
    parts.push(
      el('rect', { x, y, width: areaW, height: areaH, rx: 6, fill: '#f4f4f5', stroke: LINE, 'stroke-width': 1.5 }), // prettier-ignore
      words(x + areaW / 2, y + 21, areaW - 2 * PAD, name ? `${name}: ${count}` : count, [
        t.guests(hosts.length),
      ]),
    );
    if (rows > 0) {
      const w = (areaW - (perRow + 1) * PAD) / perRow;
      hosts.forEach((h, n) => {
        const row = Math.floor(n / perRow);
        const inRow = Math.min(perRow, hosts.length - row * perRow);
        const left = x + (areaW - (inRow * (w + PAD) - PAD)) / 2;
        parts.push(
          box({
            x: left + (n % perRow) * (w + PAD),
            y: y + HEADER + row * (SERVER_H + PAD),
            w,
            h: SERVER_H,
            title: h.hostname,
          }),
        );
      });
    }
    under.push(line(`M${x + areaW / 2} ${net.y + net.h} V${y}`));
  });
  y += areaH;

  // ---- The storage below them
  const main = planStorages(config).filter(holdsDisks)[0];
  const inServers =
    storage.primary === 'ceph'
      ? {
          title: t.cephTitle,
          text: [t.ceph(cephCapacity(config).size), onOne > 0 && t.exceptOnOne(onOne)]
            .filter(Boolean)
            .join('. '),
        }
      : storage.primary === 'zfs-replication' && d.isCluster && zfsReplication(config) === 'yes'
        ? { title: t.ownTitle, text: t.replication }
        : storage.primary === 'local' || storage.primary === 'zfs-replication'
          ? {
              title: d.isCluster ? t.ownTitle : t.singleTitle,
              text: d.isCluster ? t.own : t.single,
            }
          : null;
  const chars = Math.floor((MAIN - 14) / LINE_CHAR);
  const storageY = y + 30;
  let storageH: number;
  if (inServers) {
    const lines = wrap(inServers.text, chars);
    storageH = 30 + lines.length * 15;
    parts.push(
      box({
        ...{ x: M, y: storageY, w: MAIN, h: storageH, color: STORAGE },
        title: inServers.title,
        lines,
      }),
    );
  } else if (isMetro(storage)) {
    const w = (MAIN - 60) / 2;
    storageH = 52;
    for (const [i, title] of [t.centralFirst, t.centralSecond].entries())
      parts.push(box({ x: M + i * (w + 60), y: storageY, w, h: storageH, title, color: STORAGE }));
    const mid = storageY + storageH / 2;
    under.push(line(`M${M + w} ${mid} H${M + w + 60}`, STORAGE));
    parts.push(
      el(
        'text',
        {
          x: M + MAIN / 2,
          y: mid - 7,
          'text-anchor': 'middle',
          'font-size': 10,
          fill: SUBTEXT,
        },
        esc(fit(t.mirror, 58, 5.2)),
      ),
    );
  } else {
    storageH = 48;
    parts.push(
      box({
        ...{ x: M + 60, y: storageY, w: MAIN - 120, h: storageH, color: STORAGE },
        title: main?.kind === 'shared-file' ? t.nas : t.central,
        lines: d.isCluster ? [t.centralText] : [],
      }),
    );
  }
  for (let i = 0; i < groups.length; i++) {
    const x = M + i * (areaW + GAP) + areaW / 2;
    under.push(line(`M${x} ${y} V${storageY}`, STORAGE));
  }
  y = storageY + storageH;

  // ---- The backup beside the servers
  const mid = serversTop + areaH / 2;
  const sideChars = Math.floor((SIDE_W - 14) / LINE_CHAR);
  const unknownPlace = open.has('backupPlace');
  if (!d.hasBackup) {
    parts.push(
      box({
        ...{ x: SIDE_X, y: mid - 32, w: SIDE_W, h: 64, dashed: true },
        title: t.noBackup,
        lines: wrap(t.noBackupText, sideChars).slice(0, 2),
      }),
    );
  } else {
    const place = d.usesPbs ? backup.pbsPlacement : 'dedicated';
    const lines = [
      ...wrap(
        unknownPlace ? t.placeUnknown : d.onlyStorage ? t.placeStorage(storageTargets(config).map((p) => p.id).join(', ')) : d.usesOther && !d.usesPbs ? t.placeOther(backup.product ?? '') : place === 'vm' ? t.placeVm : place === 'remote' ? t.placeRemote : t.placeOwn, // prettier-ignore
        sideChars,
      ),
      ...(reach && !open.has('retention') ? wrap(t.reach(reach), sideChars) : []),
    ].slice(0, 4);
    const h = 30 + lines.length * 15;
    const top = Math.max(M, mid - h / 2);
    parts.push(
      box({
        ...{ x: SIDE_X, y: top, w: SIDE_W, h, color: BACKUP, dashed: unknownPlace },
        title: t.backup,
        lines,
      }),
      head(SIDE_X - 2, mid, BACKUP),
    );
    under.push(line(`M${M + MAIN} ${mid} H${SIDE_X - 8}`, BACKUP));
    // Another site is that second place already.
    if (place !== 'remote' && (open.has('offsite') || backup.offsiteCopy)) {
      const unknown = open.has('offsite');
      const text = wrap(
        unknown ? t.offsiteUnknown : t.offsiteText[config.rooms.offsite],
        sideChars,
      ).slice(0, 2);
      const oy = top + h + 26;
      const oh = 30 + text.length * 15;
      parts.push(
        box({
          ...{ x: SIDE_X, y: oy, w: SIDE_W, h: oh, color: BACKUP, dashed: unknown },
          title: t.offsite,
          lines: text,
        }),
      );
      under.push(line(`M${SIDE_X + SIDE_W / 2} ${top + h} V${oy}`, BACKUP, unknown));
      y = Math.max(y, oy + oh);
    }
  }

  // ---- The battery below everything
  if (config.power.ups !== 'none' && !open.has('ups')) {
    parts.push(
      box({ x: M, y: y + 18, w: PICTURE_WIDTH - 2 * M, h: 44, title: t.ups, lines: [t.upsText] }),
    );
    y += 18 + 44;
  }

  const height = Math.ceil(y + M);
  const body = [
    el('title', {}, esc(`${config.meta.name}: ${t.title}`)),
    el('rect', { width: PICTURE_WIDTH, height, fill: '#ffffff' }),
    ...under,
    ...parts,
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
${el(
  'svg',
  {
    xmlns: 'http://www.w3.org/2000/svg',
    width: PICTURE_WIDTH,
    height,
    viewBox: `0 0 ${PICTURE_WIDTH} ${height}`,
    role: 'img',
    'font-family': SANS,
  },
  `\n${body}\n`,
)}
`;
}

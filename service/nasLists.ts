// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  type NasNotice,
  qnapNotices,
  synologyFeed,
  synologyPage,
  trueNasHoles,
} from '../src/engine/nasNotices.ts';
import type { NasLists } from '../src/engine/nasCheck.ts';
import type { NasMaker } from '../src/engine/nasRead.ts';

/** Fetches the advisories of the makers of NAS: always all of them, whatever somebody has. */

const FEED = 'https://www.synology.com/api/rssfeed/security/en-global';
const PAGE = 'https://www.synology.com/en-global/security/advisory/';
const QNAP = 'https://www.qnap.com/api/v1/security-advisory/get-list?no_paginate=1&locale=en';
const TRUENAS = 'https://security.truenas.com/advisories/';

const DAY = 24 * 3600_000;
/** DSM 7 came in 2021; what is older is in every version since. */
const FROM = '2021';
/** So long a page still changes; one without a repair is looked at each week. */
const YOUNG = 45 * DAY;
const OPEN = 7 * DAY;
const OLD = 120 * DAY;

export type KeptNas =
  | { maker: 'synology'; pages: Record<string, { at: number; notice: NasNotice }> }
  | { maker: 'qnap'; notices: NasNotice[] }
  | { maker: 'truenas'; versions: string[]; holes: ReturnType<typeof trueNasHoles>['holes'] };
type Get = (url: string, max: number) => Promise<Buffer>;
const MB = 1024 * 1024;
const LOOKS_DIFFERENT = 'the advisories look different now';

async function synology(get: Get, kept: KeptNas | null, now: number): Promise<KeptNas> {
  const feed = synologyFeed((await get(FEED, 10 * MB)).toString('utf8')).filter((f) => f.day >= FROM); // prettier-ignore
  if (feed.length < 100) throw new Error(LOOKS_DIFFERENT);
  const before = kept?.maker === 'synology' ? kept.pages : {};
  const pages: Record<string, { at: number; notice: NasNotice }> = {};
  const isDue = (key: string, day: string) => {
    const page = before[key];
    if (!page) return true;
    const age = now - page.at;
    const open = page.notice.rows?.some((r) => /^(?:Ongoing|Pending)/i.test(r.fix));
    return age > (now - Date.parse(day) < YOUNG ? DAY / 2 : open ? OPEN : OLD);
  };
  const due = feed.filter((f) => isDue(f.key, f.day));
  for (const f of feed) if (before[f.key]) pages[f.key] = before[f.key]!;
  let odd = 0;
  // A few at a time: it is the first time that there are many.
  const work = async () => {
    for (let f = due.shift(); f; f = due.shift()) {
      const notice = synologyPage((await get(PAGE + f.key, 5 * MB)).toString('utf8'), f.key);
      if (!notice && ++odd > 3) throw new Error(LOOKS_DIFFERENT);
      // One nobody can read is one to look at, not one that does not exist.
      pages[f.key] = { at: now, notice: notice ?? { id: f.id, title: f.id, url: PAGE + f.key, day: f.day, cves: [], unread: true } }; // prettier-ignore
    }
  };
  await Promise.all([work(), work(), work()]);
  return { maker: 'synology', pages };
}

export async function fetchNasList(
  maker: NasMaker,
  get: Get,
  kept: KeptNas | null,
  now: number,
): Promise<KeptNas> {
  // prettier-ignore
  if (maker === 'synology') return synology(get, kept, now);
  if (maker === 'qnap') {
    const notices = qnapNotices((await get(QNAP, 20 * MB)).toString('utf8')).filter((n) => n.day >= FROM); // prettier-ignore
    if (notices.filter((n) => n.text || n.list).length < 100) throw new Error(LOOKS_DIFFERENT);
    return { maker, notices };
  }
  const read = async (name: string) =>
    trueNasHoles((await get(`${TRUENAS}${name}.json`, 100 * MB)).toString('utf8'));
  const [scale, core] = [await read('SCALE'), await read('CORE')];
  if (scale.versions.length < 5 || scale.holes.length < 100) throw new Error(LOOKS_DIFFERENT);
  return {
    maker,
    versions: [...scale.versions, ...core.versions],
    holes: [...scale.holes, ...core.holes],
  };
}

export const nasListOf = (kept: KeptNas): NasLists =>
  kept.maker === 'synology'
    ? { synology: Object.values(kept.pages).map((p) => p.notice) }
    : kept.maker === 'qnap'
      ? { qnap: kept.notices }
      : { truenas: { versions: kept.versions, holes: kept.holes } };

export const nasCves = (lists: NasLists): string[] => [
  ...[...(lists.synology ?? []), ...(lists.qnap ?? [])].flatMap((n) => n.cves),
  ...(lists.truenas?.holes ?? []).map((h) => h.cve),
];

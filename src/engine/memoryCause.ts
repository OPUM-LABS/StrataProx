// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../i18n/dates.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { memoryFull } from './guestSizing.ts';
import { guestKills } from './swapState.ts';

/**
 * Why the memory of a guest ran out, from what the kernel wrote down at that moment, and what
 * helps against it. It only explains: nothing in a guest is ever changed. Pure.
 */

/** From this share of the limit on, files in RAM are the cause and not the programs. */
const FILES = 0.3;
/** A process with this share alone is the cause, not the sum of all. */
const ALONE = 0.4;
/** So many moments, all in so few hours: a job that runs at that time. */
const PATTERN_FROM = 3;
const PATTERN_MINUTES = 120;
const DAY_MINUTES = 24 * 60;

export interface MemoryCause {
  /** What happened last, in sentences. */
  facts: string[];
  /** Who used most at that moment. */
  top: { name: string; usedGb: number }[];
  tips: string[];
}

/** The part of the day that holds all of these times, in minutes; null = they are spread out. */
export function dailyWindow(times: readonly string[]): { from: number; to: number } | null {
  const days = new Map(
    times.map((t) => {
      const d = new Date(t);
      return [d.toDateString(), d.getHours() * 60 + d.getMinutes()] as const;
    }),
  );
  if (days.size < PATTERN_FROM) return null;
  const minutes = [...days.values()].sort((a, b) => a - b);
  // Around midnight the day begins anew: the widest gap between two of them is outside.
  const gaps = minutes.map((m, i) => (minutes[i + 1] ?? minutes[0]! + DAY_MINUTES) - m);
  const widest = gaps.indexOf(Math.max(...gaps));
  if (DAY_MINUTES - gaps[widest]! > PATTERN_MINUTES) return null;
  const half = (m: number, round: (n: number) => number) => (round(m / 30) * 30) % DAY_MINUTES;
  const from = half(minutes[(widest + 1) % minutes.length]!, Math.floor);
  const to = half(minutes[widest]!, Math.ceil);
  return { from, to: from === to ? (to + 30) % DAY_MINUTES : to };
}

const clock = (minutes: number, locale: Locale) =>
  new Date(2026, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(
    TEXT_DATES[locale],
    {
      timeStyle: 'short',
    },
  );

/** null = its memory never ran out, or nobody told more than that. */
export function memoryCause(
  live: LiveGuest,
  servers: Record<string, ServerFacts>,
  readAt: string,
  locale: Locale = 'en',
): MemoryCause | null {
  const M = MESSAGES[locale];
  const t = M.guests.memory;
  const reads = Object.values(currentReads(servers));
  const usage = reads.flatMap((f) => f.guestUsage ?? []).find((u) => u.id === live.id);
  const full = usage ? memoryFull(live, usage, readAt) : null;
  const kill = guestKills(live, reads, readAt)?.last;
  const all = reads
    .find((f) => f.host === live.node && f.swap)
    ?.swap!.kills?.filter((k) => k.id === live.id && k.type === live.type);
  const window = dailyWindow([
    ...(all ?? []).map((k) => k.at),
    // Of a VM the cache counts too, so a high value says nothing.
    ...(live.type === 'container' ? (usage?.memFull?.near ?? []) : []),
  ]);
  if (!kill && !full?.needsMore && !(full && window)) return null;

  const num = (n: number) => M.common.num(String(Math.round(n * 10) / 10));
  const facts: string[] = [];
  const tips: string[] = [];
  if (kill) {
    const { usedGb, limitGb, programsGb, filesGb, limit, process } = kill;
    const ofLimit = usedGb !== undefined && limitGb ? usedGb / limitGb : 0;
    // Who was killed and when stands right above it (memoryTexts.ts).
    if (usedGb !== undefined && limitGb) facts.push(t.used(process, num(usedGb), num(limitGb)));
    const files = limitGb && filesGb !== undefined && filesGb >= limitGb * FILES;
    if (programsGb !== undefined && filesGb !== undefined)
      facts.push((files ? t.filledFiles : t.filledPrograms)(num(programsGb), num(filesGb)));
    if (limit === 'server') tips.push(t.tips.server);
    else if (limit === 'inside') tips.push(t.tips.inside);
    else if (files) tips.push(t.tips.files);
    else if (ofLimit >= ALONE) tips.push(t.tips.alone(process));
    else if (usedGb !== undefined) tips.push(t.tips.sum);
  } else if (full?.needsMore) tips.push(t.tips.sum);
  if (window) {
    facts.push(t.pattern(clock(window.from, locale), clock(window.to, locale)));
    tips.push(t.tips.job);
  }
  const names = [kill?.process ?? '', ...(kill?.top ?? []).map((p) => p.name)];
  if (kill && /^Plex /.test(kill.process)) tips.push(t.tips.plex);
  // ffmpeg is what Jellyfin starts for its work, but others do so too.
  else if (kill && /^(?:ffmpeg|ffprobe|jellyfin)/i.test(kill.process))
    tips.push(names.some((n) => /^jellyfin/i.test(n)) ? t.tips.jellyfin : t.tips.ffmpeg);
  if (live.type === 'container' && live.check?.swapMb === 0 && kill?.limit === 'guest')
    tips.push(t.tips.noSwap);
  const top = kill?.top ?? [];
  return facts.length + tips.length + top.length > 0 ? { facts, top, tips } : null;
}

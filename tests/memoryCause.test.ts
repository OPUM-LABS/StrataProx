// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { dailyWindow, memoryCause } from '../src/engine/memoryCause.ts';
import type { LiveGuest, ServerFacts, SwapFacts } from '../src/model/serverFacts.ts';

const READ = new Date(2026, 11, 23, 22).toISOString();
/** In the time of whoever looks, as the page shows it. */
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).toISOString();
type Kill = NonNullable<SwapFacts['kills']>[number];
const kill = (more: Partial<Kill> = {}): Kill => ({
  ...{ at: at(7, 2, 9), process: 'Plex Transcoder', id: 200, type: 'container', limit: 'guest' },
  ...{ usedGb: 6.54, limitGb: 14, programsGb: 13.33, filesGb: 0.27 },
  ...more,
});
const live = (swapMb?: number) =>
  ({ id: 200, type: 'container', name: 'media', node: 'pve1', running: true, memoryGb: 14, cores: 8, check: { swapMb } }) as LiveGuest; // prettier-ignore
const servers = (kills: Kill[], near?: string[], killed = kills.length) =>
  ({
    '1': {
      host: 'pve1',
      collectedAt: READ,
      swap: { guests: [{ id: 200, type: 'container', usedGb: 0, limitGb: 0, killed }], kills },
      guestUsage: near && [{ id: 200, days: 30, cpuPeak: 1, cpuHigh: 1, memPeakGb: 13.3, memFull: { days: 1, at: near.at(-1), near } }], // prettier-ignore
    },
  }) as unknown as Record<string, ServerFacts>;
const cause = (kills: Kill[], near?: string[], swapMb?: number) =>
  memoryCause(live(swapMb), servers(kills, near), READ);
const tips = (more: Partial<Kill>) => cause([kill(more)])!.tips.join(' ');

describe('why the memory of a guest ran out', () => {
  it('says who was killed, with how much, and what filled the memory', () => {
    const { facts } = cause([kill()])!;
    expect(facts[0]).toBe('Plex Transcoder used 6.5 of the 14 GB that were allowed.');
    expect(facts[1]).toBe(
      'The memory was full of programs (13.3 GB), not of files in RAM (0.3 GB).',
    );
  });

  it('gives the tip that fits the cause, and only that one', () => {
    const one = (more: Partial<Kill>, has: string) => {
      const text = tips({ process: 'java', ...more });
      const all = ['alone used a large part', 'all together', '/dev/shm', 'docker stats', 'whole server was full']; // prettier-ignore
      expect(all.filter((x) => text.includes(x))).toEqual([has]);
    };
    one({}, 'alone used a large part');
    one({ usedGb: 2 }, 'all together');
    one({ filesGb: 9, programsGb: 5, usedGb: 3 }, '/dev/shm');
    one({ limit: 'inside' }, 'docker stats');
    one({ limit: 'server' }, 'whole server was full');
  });

  it('knows where to look in Plex and Jellyfin', () => {
    expect(tips({})).toContain('Scheduled Tasks');
    expect(tips({})).not.toContain('Trickplay');
    const top = [{ name: 'jellyfin', usedGb: 1 }];
    expect(tips({ process: 'ffmpeg', top })).toContain('Trickplay');
    expect(tips({ process: 'ffmpeg' })).toContain('Frigate');
    expect(tips({ process: 'java' })).not.toContain('Plex');
  });

  it('says to leave the swap off when it is', () => {
    expect(cause([kill()], undefined, 0)!.tips.join(' ')).toContain('swap at 0');
    expect(cause([kill()], undefined, 512)!.tips.join(' ')).not.toContain('swap at 0');
  });

  it('sees when it always comes close at the same time', () => {
    const near = [at(1, 2, 30), at(2, 2, 30)];
    const { facts, tips } = cause([kill()], near)!;
    expect(facts.at(-1)).toMatch(/always came close between 02:00 and 02:30/);
    expect(tips.join(' ')).toContain('A job probably runs at that time');
    expect(cause([kill()], [at(1, 14), at(2, 2)])!.facts.join(' ')).not.toContain('always');
  });

  it('is silent when nothing ran out, or when the log tells nothing more', () => {
    expect(memoryCause(live(), servers([]), READ)).toBeNull();
    // Counted, but no longer in the log.
    expect(memoryCause(live(), servers([], undefined, 1), READ)).toBeNull();
    const old = cause([{ at: at(7, 2), process: 'x', id: 200, type: 'container', limit: 'guest' }]);
    expect(old).toBeNull();
  });
});

describe('the time of day', () => {
  it('needs three different days', () => {
    expect(dailyWindow([at(1, 2), at(1, 2, 10), at(2, 2)])).toBeNull();
    expect(dailyWindow([at(1, 2, 5), at(2, 2, 10), at(3, 2, 40)])).toEqual({ from: 120, to: 180 });
  });

  it('may reach over midnight', () => {
    expect(dailyWindow([at(1, 23, 40), at(2, 0, 10), at(4, 23, 50)])).toEqual({
      from: 23 * 60 + 30,
      to: 30,
    });
  });

  it('is none when the times are spread out', () => {
    expect(dailyWindow([at(1, 2), at(2, 5), at(3, 9)])).toBeNull();
    expect(dailyWindow([at(1, 2), at(2, 2), at(3, 2)])).toEqual({ from: 120, to: 150 });
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { guestSizing, sizeOf as judge } from '../src/engine/guestSizing.ts';
import { guestGaps } from '../src/engine/guestList.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { GuestUsageFacts, LiveGuest } from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const guest = (more: Partial<LiveGuest> = {}) =>
  ({ id: 100, type: 'vm', name: 'erp', node: 'pve1', running: true, cores: 8, memoryGb: 16, ...more }) as LiveGuest; // prettier-ignore
const used = (more: Partial<GuestUsageFacts> = {}): GuestUsageFacts => ({
  ...{ id: 100, days: 30, cpuPeak: 5, cpuHigh: 3, memPeakGb: 12, ...more },
});

const READ = '2026-12-23T22:00:00Z';
const sizeOf = (g: LiveGuest, u: GuestUsageFacts) => judge(g, u, READ);

describe('the size of a guest', () => {
  it('fits when it uses a good part of it', () => {
    expect(sizeOf(guest(), used())).toBeNull();
  });

  it('is too large far below what it has, with room above the peak', () => {
    expect(sizeOf(guest(), used({ memPeakGb: 3 }))).toMatchObject({
      ram: { peakGb: 3, enoughGb: 4 },
    });
    expect(sizeOf(guest(), used({ cpuPeak: 1.4 }))!.cpu).toEqual({ peak: 1.4, enough: 3 });
    // Never below two cores, and not for little.
    expect(sizeOf(guest(), used({ cpuPeak: 0.1 }))!.cpu!.enough).toBe(2);
    expect(sizeOf(guest({ cores: 3 }), used({ cpuPeak: 0.1, cpuHigh: 0 }))).toBeNull();
    expect(sizeOf(guest({ memoryGb: 2 }), used({ memPeakGb: 0.4 }))).toBeNull();
  });

  it('is too small when its cores are full most of the time', () => {
    expect(sizeOf(guest(), used({ cpuPeak: 8, cpuHigh: 7.4 }))!.small).toEqual(['cpu']);
    // The cache of a VM fills its memory; that of a container does not count.
    expect(sizeOf(guest(), used({ memPeakGb: 15.9 }))).toBeNull();
  });

  it('of a container needs more RAM when it was full lately or often, not once weeks ago', () => {
    const container = guest({ type: 'container' });
    const full = (days: number, at?: string) =>
      sizeOf(container, used({ memPeakGb: 15.9, memFull: { days, ...(at ? { at } : {}) } }));
    expect(full(1, '2026-12-22T10:00:00Z')!.small).toEqual(['ram']);
    expect(full(4, '2026-12-01T10:00:00Z')!.small).toEqual(['ram']);
    expect(full(1, '2026-12-01T10:00:00Z')).toBeNull();
    expect(full(0)).toBeNull();
    // An older collector does not say when: that is no reason to ask for more.
    expect(sizeOf(container, used({ memPeakGb: 15.9 }))).toBeNull();
  });

  it('is not judged when it is off or known for a few days only', () => {
    expect(sizeOf(guest({ running: false }), used({ memPeakGb: 1 }))).toBeNull();
    expect(sizeOf(guest(), used({ days: 9, memPeakGb: 1 }))).toBeNull();
  });
});

describe('the guests of a cluster', () => {
  const GB = 2 ** 30;
  const load = (usage: Raw[] | undefined) => {
    const raw = fakeCluster((s: Raw) => {
      s.guestUsage = usage;
    });
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };

  it('tell what could be free, once for each though every server is read', () => {
    const p = load([
      { id: 100, days: 30.4, cpuPeak: 0.3, cpuHigh: 0.1, memPeak: 0.4 * GB },
      { id: 101, days: 30.4, cpuPeak: 3.9, cpuHigh: 3.8, memPeak: 7 * GB },
    ]);
    const r = guestSizing(p.config, p.servers)!;
    const running = p.servers['1']!.guests.list!.filter((g) => g.running && g.id < 102);
    expect(r.told).toBe(running.length);
    const sum = r.large.reduce((n, s) => n + (s.ram ? s.guest.memoryGb - s.ram.enoughGb : 0), 0);
    expect(r.freeGb).toBe(sum);
    const large = r.large.find((s) => s.ram);
    if (large) {
      const own = p.guests.find((g) => g.id === large.guest.id)!;
      expect(guestGaps(own, p.config, p.servers).notes.join()).toContain('Never used more than');
    }
  });

  it('say nothing with an older script', () => {
    const p = load(undefined);
    expect(guestSizing(p.config, p.servers)).toBeNull();
    expect(factsOf(fakeCluster()[0] as never).guestUsage).toBeUndefined();
  });
});

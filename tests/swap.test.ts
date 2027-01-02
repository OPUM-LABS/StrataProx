// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { readCollectorFile } from '../src/engine/collector.ts';
import { changeCommands, checkGuest } from '../src/engine/guestCompare.ts';
import { guestCommands } from '../src/engine/guestGuide.ts';
import { changeKind, guestGaps, newGuest } from '../src/engine/guestList.ts';
import { takeLiveValues } from '../src/engine/guestStatus.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { named } from './findingItems.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';

const GB = 2 ** 30;
const KB = 2 ** 20;
interface Swap {
  total: number;
  used: number;
  available: number;
  swappiness: number;
  killed: number;
  devices: string[];
  guests: object[];
}
/** The same swap on pve3, where container 200 (dns) runs; the others have none. */
const project = (more: Partial<Swap> = {}, change: (s: Raw) => void = () => {}) => {
  const swap = { total: 8, used: 1, available: 100, swappiness: 10, killed: 0, devices: ['/dev/dm-0'], guests: [], ...more }; // prettier-ignore
  const r = importCluster(
    fakeCluster((s) => {
      const here = s.system.hostname === 'pve3';
      const { total, used, available, ...rest } = swap;
      s.system.swap = here ? rest : { guests: [], killed: 0, swappiness: 60, devices: [] };
      s.system.meminfo += `\nMemAvailable: ${(here ? available : 100) * KB} kB\nSwapTotal: ${(here ? total : 0) * KB} kB\nSwapFree: ${(here ? total - used : 0) * KB} kB\n`;
      change(s);
    }),
    newProject(),
  );
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const DNS = (more: object = {}) => ({ id: 200, type: 'container', used: 0, max: GB, killed: 0, ...more }); // prettier-ignore
const find = (p: ReturnType<typeof project>, id: string, locale: 'en' | 'de' = 'en') =>
  evaluate(p.config, {}, undefined, locale, p.servers).findings.find((f) => f.ruleId === id);

describe('the swap of a server', () => {
  it('says nothing while there is room, or without any', () => {
    for (const p of [project(), project({ total: 0, used: 0 })])
      for (const id of ['live.swap', 'live.swap-limits', 'live.swap-zfs', 'live.killed'])
        expect(find(p, id), id).toBeUndefined();
  });

  it('is nearly full: who uses it, and worse when RAM is short too', () => {
    const guests = [DNS({ used: 3 * GB }), { id: 101, type: 'vm', used: 2 * GB }];
    const p = project({ used: 7.5, guests });
    expect(named(find(p, 'live.swap'))).toBe('pve3 (7.5 of 8 GB, dns 3 GB, gpu 2 GB)');
    expect(find(p, 'live.swap')!.severity).toBe('info');
    expect(find(project({ used: 7.5, available: 1 }), 'live.swap')!.severity).toBe('warning');
  });

  it('advises less swapping only where Linux swaps early', () => {
    expect(find(project({ used: 8 }), 'live.swap')!.detail).not.toContain('swappiness=10');
    expect(find(project({ used: 8, swappiness: 60 }), 'live.swap')!.detail).toContain(
      'vm.swappiness=10',
    );
  });

  it('is smaller than what the containers may use, once some of it is in use', () => {
    const guests = [DNS({ max: 6 * GB }), DNS({ id: 201, max: 4 * GB }), { id: 101, type: 'vm', used: 0 }]; // prettier-ignore
    expect(named(find(project({ used: 3, guests }), 'live.swap-limits'))).toBe(
      'pve3 (limits of 10 GB, swap of 8 GB)',
    );
    expect(find(project({ used: 1, guests }), 'live.swap-limits')).toBeUndefined();
    const open = [DNS({ max: null })];
    expect(named(find(project({ used: 3, guests: open }), 'live.swap-limits'))).toContain(
      'no limit',
    );
  });

  it('should not be on ZFS', () => {
    expect(named(find(project({ devices: ['/dev/zd16'] }), 'live.swap-zfs'))).toBe('pve3');
    expect(find(project({ devices: ['/dev/sda3'] }), 'live.swap-zfs')).toBeUndefined();
  });
});

describe('a peak between two reads', () => {
  const at = (iso: string) => Date.parse(iso) / 1000;
  const span = (used: number, low = 0, free = 100) => ({
    swap: { used: used * GB, total: 8 * GB, low: low * GB, free: free * GB, at: at('2026-12-18T20:40:00Z') }, // prettier-ignore
    ram: { free: free * GB, total: 251 * GB, at: at('2026-12-18T21:00:00Z') },
  });
  const peaks = (day: object, month: object = day) =>
    project({}, (s) => {
      if (s.system.hostname === 'pve3') s.system.memoryPeaks = { day, month };
    });

  it('is a warning when the swap filled up within a day, with the time', () => {
    const f = find(peaks(span(7.9)), 'live.swap')!;
    expect(f).toMatchObject({ severity: 'warning', title: 'Swap was nearly full on 1 server' });
    expect(named(f)).toMatch(/^pve3 \(99 % full on 18 Dec 2026.*1 of 8 GB when read\)$/);
  });

  it('is only worth knowing when it was always full, or weeks ago', () => {
    expect(find(peaks(span(7.9, 7.5)), 'live.swap')!.severity).toBe('info');
    expect(find(peaks(span(1), span(7.9)), 'live.swap')!.severity).toBe('info');
    expect(find(peaks(span(3)), 'live.swap')).toBeUndefined();
  });

  it('is a warning too when RAM was short at that moment', () => {
    expect(find(peaks(span(7.9, 7.5, 5)), 'live.swap')!.severity).toBe('warning');
  });

  it('gives an accepted risk back only when it gets worse, not every night', () => {
    const later = { ...span(7.2), ram: span(7.2).ram };
    later.swap.at += 86_400;
    expect(find(peaks(later), 'live.swap')!.fingerprint).toBe(
      find(peaks(span(7.9)), 'live.swap')!.fingerprint,
    );
  });

  it('says what the swap is now while it is full', () => {
    const p = project({ used: 7.5 }, (s) => {
      if (s.system.hostname === 'pve3') s.system.memoryPeaks = { day: span(7.9) };
    });
    expect(find(p, 'live.swap')).toMatchObject({ severity: 'warning', title: 'Swap nearly full on 1 server' }); // prettier-ignore
    expect(named(find(p, 'live.swap'))).toBe('pve3 (7.5 of 8 GB)');
  });

  it('is missing without records, and without swap only the RAM is told', () => {
    expect(project().servers['3']!.memoryPeaks).toBeUndefined();
    const { ram } = span(1);
    expect(peaks({ ram }).servers['3']!.memoryPeaks!.day).toEqual({
      ram: { freeGb: 100, totalGb: 251, at: '2026-12-18T21:00:00.000Z' },
    });
  });
});

describe('processes killed for lack of memory', () => {
  it('names the container, and what is left for the server', () => {
    const p = project({ killed: 5, guests: [DNS({ killed: 3 })] });
    const f = find(p, 'live.killed')!;
    expect(f.severity).toBe('warning');
    expect(f.title).toContain('1 guest');
    expect(named(f)).toBe(
      'dns (200: 3 processes since it started), pve3 (2 processes on the server itself or in guests that were restarted since)',
    );
    const dns = p.guests.find((g) => g.id === 200)!;
    expect(guestGaps(dns, p.config, p.servers).warnings.join(' ')).toContain(
      '3 processes were killed',
    );
  });

  const kill = (iso: string, more: object = {}) => ({
    ...{ at: Date.parse(iso) / 1000, process: 'ffmpeg', id: 200, type: 'container', limit: 'guest' }, // prettier-ignore
    ...more,
  });
  const logged = (...kills: object[]) =>
    project({ killed: 1, guests: [DNS({ killed: 1 })] }, (s) => {
      if (s.system.hostname === 'pve3') s.system.swap.kills = kills;
    });
  const gaps = (p: ReturnType<typeof project>) =>
    guestGaps(
      p.guests.find((g) => g.id === 200)!,
      p.config,
      p.servers,
    );

  it('is a warning while it is recent, with the process and the time', () => {
    const p = logged(kill('2026-12-17T14:10:00Z'));
    expect(find(p, 'live.killed')!.severity).toBe('warning');
    expect(named(find(p, 'live.killed'))).toContain('last ffmpeg on 17 Dec 2026');
    expect(gaps(p).warnings.join(' ')).toMatch(/17 Dec 2026.*Linux killed ffmpeg\./);
  });

  it('is only worth knowing once it is weeks ago, or no longer in the log', () => {
    for (const p of [logged(kill('2026-11-28T14:10:00Z')), logged()]) {
      expect(find(p, 'live.killed')!.severity).toBe('info');
      expect(gaps(p).warnings.join(' ')).not.toContain('killed');
      expect(gaps(p).notes.join(' ')).toContain('killed');
    }
  });

  it('names the texts about memory, so the page can explain them in the same box', () => {
    const recent = gaps(logged(kill('2026-12-17T14:10:00Z')));
    expect(recent.memory).toHaveLength(1);
    expect(recent.warnings).toContain(recent.memory![0]);
    const old = gaps(logged(kill('2026-11-28T14:10:00Z')));
    expect(old.notes).toContain(old.memory![0]);
    expect(gaps(project()).memory).toEqual([]);
  });

  it('says so when the log does not know the process any more', () => {
    expect(gaps(logged()).notes.join(' ')).toContain('no longer says which');
    const older = project({ killed: 1, guests: [DNS({ killed: 1 })] });
    expect(gaps(older).warnings.join(' ')).not.toContain('no longer says which');
  });

  it('says when it was the limit of something inside, or the whole server', () => {
    const text = (limit: string) => {
      const p = logged(kill('2026-12-17T14:10:00Z', { limit }));
      return gaps(p).warnings.join(' ');
    };
    expect(text('inside')).toContain('Docker');
    expect(text('server')).toContain('whole server');
    expect(text('guest')).not.toContain('Docker');
  });

  it('is only worth knowing when no running guest is known for it', () => {
    expect(find(project({ killed: 1 }), 'live.killed')!.severity).toBe('info');
  });
});

describe('a container that filled its memory', () => {
  const full = (memFull?: object) => {
    const p = project({}, (s) => {
      s.guestUsage = [{ id: 200, days: 30, cpuPeak: 0.1, cpuHigh: 0.1, memPeak: 0.5 * GB, memFull }]; // prettier-ignore
    });
    return guestGaps(
      p.guests.find((g) => g.id === 200)!,
      p.config,
      p.servers,
    );
  };
  const at = (iso: string) => Date.parse(iso) / 1000;

  it('needs more when it was full in the last days', () => {
    expect(full({ days: 1, at: at('2026-12-17T10:00:00Z') }).warnings.join(' ')).toMatch(
      /nearly full once, around 17 Dec 2026.*Give it more/,
    );
  });

  it('does not need more after one moment weeks ago, and says what it used since', () => {
    const g = full({ days: 1, at: at('2026-11-28T10:00:00Z'), since: 0.3 * GB });
    expect(g.warnings).toEqual([]);
    expect(g.notes.join(' ')).toMatch(
      /nearly full once, around 28 Nov 2026.*Since then it used at most 0\.3 of 0\.5 GB\./,
    );
  });

  it('says of an older collector only what is known', () => {
    expect(full().warnings).toEqual([]);
    expect(full().notes.join(' ')).toContain('at some moment in the last month');
  });
});

describe('the swap of a container', () => {
  const plan = (c = cleanConfig()) => [c, planNetwork(c), {}] as const;
  const code = (g: ReturnType<typeof newGuest>) => guestCommands(g, ...plan()).code;

  it('is 512 MB as in Proxmox VE, or what was entered, also none', () => {
    const g = newGuest('container', []);
    expect(g.swapMb).toBe(512);
    expect(code(g)).toContain('--swap 512');
    expect(code({ ...g, swapMb: undefined })).toBe(code(g));
    expect(code({ ...g, swapMb: 0 })).toContain('--swap 0');
    expect(newGuest('linux', []).swapMb).toBeUndefined();
    expect(changeKind(g, 'linux', [], cleanConfig()).swapMb).toBeUndefined();
  });

  it('comes from the servers, and a change gives the command for it', () => {
    const p = project({}, (s) => {
      s.guestDetails = 2;
      s.guestConfigs = s.guestConfigs.replace('rootfs: ceph_vms:vm-200', 'swap: 2048\nrootfs: ceph_vms:vm-200'); // prettier-ignore
    });
    const dns = p.guests.find((g) => g.id === 200)!;
    expect(dns.swapMb).toBe(2048);
    expect(p.guests.find((g) => g.id === 100)!.swapMb).toBeUndefined();
    const live = Object.values(p.servers)[0]!.guests.list!;
    expect(checkGuest(dns, live).state).toBe('created');
    const none = { ...dns, swapMb: 0 };
    const check = checkGuest(none, live);
    expect(check.differences).toEqual(['Swap: 0 MB in the project, 2048 MB on the server.']);
    expect(changeCommands(none, check).code).toContain('pct set 200 --swap 0');
    expect(takeLiveValues(none, check.live!).swapMb).toBe(2048);
    // Nobody said anything about it here: then nothing differs.
    expect(checkGuest({ ...dns, swapMb: undefined }, live).state).toBe('created');
  });

  it('is not guessed from files of an older collector', () => {
    expect(project().guests.find((g) => g.id === 200)!.swapMb).toBeUndefined();
    const none = project({}, (s) => {
      s.guestDetails = 2;
    });
    expect(none.guests.find((g) => g.id === 200)!.swapMb).toBe(0);
  });
});

describe('the collector', () => {
  it('reads the swap, who uses it and what was killed', SCRIPT_TEST, () => {
    const [item] = readCollectorFile(runCollectorSandbox(['--stdout'], { cluster: true }));
    if (!item?.parse.ok) throw new Error('not read');
    expect(item.parse.value.swap).toEqual({
      ...{ totalGb: 8, usedGb: 7, availableGb: 4, swappiness: 60, onZfs: true, killed: 4 },
      guests: [
        { id: 200, type: 'container', usedGb: 0.5, limitGb: 0.5, killed: 3 },
        { id: 100, type: 'vm', usedGb: 2, limitGb: null, killed: 0 },
      ],
      kills: [
        { at: '2025-12-17T19:33:21.000Z', process: 'Plex Transcoder', id: 200, type: 'container', limit: 'guest', usedGb: 6.54, limitGb: 14, programsGb: 13.33, filesGb: 0.27, top: [{ name: 'Plex Transcoder', usedGb: 6.54 }, { name: 'Plex Media Serv', usedGb: 0.57 }, { name: 'Plex Script Hos', usedGb: 0.05 }] }, // prettier-ignore
        { at: '2025-12-17T19:33:22.000Z', process: 'ffmpeg', id: 200, type: 'container', limit: 'inside' }, // prettier-ignore
        { at: '2025-12-17T19:33:23.000Z', process: 'kvm', id: 100, type: 'vm', limit: 'server' },
        { at: '2025-12-17T19:33:24.000Z', process: 'pvedaemon worke', limit: 'server' },
      ],
    });
  });
});

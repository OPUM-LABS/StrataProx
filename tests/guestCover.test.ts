// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { byNeed, coverOf, guestCover, needsBackup, worthOf } from '../src/engine/guestCover.ts';
import { operationOf } from '../src/lib/operation.ts';
import { uncoveredGuests } from '../src/engine/coverGuests.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { readiness } from '../src/engine/readiness.ts';
import { serviceViews, withoutBackup } from '../src/engine/services.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { StoredBackups } from '../src/model/backupFacts.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { ServerFactsSchema, type LiveGuest, type ServerFacts } from '../src/model/serverFacts.ts';
import { parseHash, toHash } from '../src/lib/routes.ts';
import { OPERATION_VIEWS, PARTS } from '../src/lib/places.ts';
import { fillLines, fullestOf } from '../src/engine/storageFill.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster } from './clusterFixture.ts';
import { importCluster } from '../src/engine/clusterImport.ts';

const NOW = Date.parse('2026-12-31T08:00:00Z');
const S = NOW / 1000;
const DAY = 86_400;
const live = (id: number, backup: boolean | null = true) =>
  ({ id, name: `g${id}`, node: 'pve1', running: true, check: { backup, noBackup: [] } }) as unknown as LiveGuest; // prettier-ignore
const copy = (id: number, days: number, verified: boolean | null = true) => ({
  ...{ id, count: 3, newest: S - days * DAY, verified, lastGood: null, damaged: 0 },
});
const read = (guests: StoredBackups['guests']) =>
  [
    { host: 'pve1', stored: [{ storage: 'pbs1', type: 'pbs', guests }] },
  ] as unknown as ServerFacts[];

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if ('error' in r || !('project' in r)) throw new Error('fixture');
  return structuredClone(r.project) as ProjectData;
};

describe('how a VM is backed up', () => {
  const guests = [live(100), live(101), live(102), live(103), live(104), live(105, false), live(106, null)]; // prettier-ignore
  const reads = read([copy(100, 0.4), copy(101, 0.4, false), copy(102, 12), copy(103, 3), copy(105, 0.4)]); // prettier-ignore
  const cover = coverOf(guests, reads, NOW, '22:00');

  it('is said once, with whoever would be lost first', () => {
    expect(cover.map((c) => c.worth)).toEqual(['good', 'damaged', 'old', 'late', 'none', 'good', 'none']); // prettier-ignore
    expect([...cover].sort(byNeed).map((c) => c.guest.id)).toEqual([104, 106, 101, 105, 102, 103, 100]); // prettier-ignore
    expect(cover.filter(needsBackup).map((c) => c.guest.id)).toEqual([101, 102, 103, 104, 105, 106]); // prettier-ignore
  });

  it('is not known where no storage for backups was read', () => {
    expect(coverOf([live(100)], [{ host: 'pve1' } as never], NOW)[0]).toMatchObject({ worth: 'unknown', newest: null, days: null }); // prettier-ignore
    expect(worthOf([], 100, NOW)).toBe('unknown');
    // A weekly job misses nothing after three days.
    expect(worthOf(read([copy(100, 3)])[0]!.stored!, 100, NOW, false)).toBe('good');
  });
});

describe('every page says the same of a backup', () => {
  /** A read cluster whose guests have the backups given. */
  const project = (stored: (ids: number[]) => StoredBackups['guests']): ProjectData => {
    const p = imported();
    for (const f of Object.values(p.servers)) {
      const ids = (f.guests.list ?? []).map((g) => g.id);
      f.guests.list?.forEach((g) => { g.check = { ...g.check!, backup: true }; }); // prettier-ignore
      f.collectedAt = new Date(NOW).toISOString();
      f.stored = [{ storage: 'pbs1', type: 'pbs', guests: stored(ids) }];
      f.backups = [];
    }
    return p;
  };
  const says = (p: ProjectData) => {
    const cover = guestCover(p.config, p.servers, NOW)!;
    const ids = cover.map((c) => c.guest.id);
    const all = { ...p, services: [{ id: 'a', name: 'All', guests: ids, needs: [], mayBeOff: false }] } as unknown as ProjectData; // prettier-ignore
    return {
      cover: cover.filter((c) => ['none', 'damaged', 'old'].includes(c.worth)).map((c) => c.guest.id).sort(), // prettier-ignore
      service: serviceViews(all, NOW).flatMap((v) => withoutBackup(v.parts)).map((x) => x.id).sort(), // prettier-ignore
      ready: readiness(p, { now: NOW, service: true }).find((i) => i.id === 'guests')!,
      lines: operationOf(p, NOW, 'en').backups.filter((l) => l.key?.startsWith('stored:')).map((l) => l.text).join(), // prettier-ignore
      uncovered: uncoveredGuests(p).length,
    };
  };

  it('in the table, the services, the readiness and the red lines', () => {
    const p = project((ids) => ids.slice(1).map((id, i) => copy(id, i === 0 ? 20 : 0.3)));
    const said = says(p);
    expect(said.cover.length).toBeGreaterThan(1);
    expect(said.service).toEqual(said.cover);
    // One has none at all: that comes before those that are only old.
    expect(said.ready).toMatchObject({ state: 'missing' });
    expect(said.ready.why).toBeUndefined();
    expect(said.ready.names!.length).toBeGreaterThan(0);
    for (const id of said.cover) expect(said.lines).toContain(`(${id})`);
    expect(said.uncovered).toBe(0);
  });

  it('and nothing where all is well', () => {
    const said = says(project((ids) => ids.map((id) => copy(id, 0.3))));
    expect(said).toMatchObject({ cover: [], service: [], lines: '' });
    expect(said.ready.state).toBe('ok');
  });
});

it('a storage whose room or backups were read is not called missing', () => {
  const config = cleanConfig({});
  config.backup = { ...config.backup, solution: 'pbs' };
  const p = { ...createDefaultProject(), config };
  const facts = (more: object) =>
    ({ ...ServerFactsSchema.parse(JSON.parse(JSON.stringify(factsWith(more)))) }) as ServerFacts;
  const lines = (more: object) =>
    verifyServers(p.config, planNetwork(p.config), { '1': facts(more) }, 'en')
      .servers[0]!.lines.filter((l) => /Backup Server storage|pbs1/.test(l.text))
      .map((l) => `${l.state}: ${l.text}`);
  expect(lines({})).toEqual(['fail: No Proxmox Backup Server storage is set up']);
  expect(lines({ stored: [{ storage: 'pbs1', type: 'pbs', guests: [] }] })).toEqual([
    'unknown: Storage pbs1 is there, but the server does not say whether it is active',
  ]);
});

/** One read server that lists only `local`. */
function factsWith(more: object) {
  const f = Object.values(imported().servers)[0]!;
  delete f.stored;
  return {
    ...f,
    live: { ...f.live, storageStatus: [{ id: 'local', type: 'dir', active: true }] },
    ...more,
  };
}

it('old links to the cluster status open Today, and no part leads to a page that is gone', () => {
  expect(parseHash('#/status')).toEqual({ view: 'operation' });
  for (const view of Object.values(PARTS)) {
    expect(OPERATION_VIEWS).toContain(view);
    expect(parseHash(toHash({ view } as never))).toEqual({ view });
  }
});

describe('how full something is', () => {
  const server = (more: object) =>
    ({ '1': { ...Object.values(imported().servers)[0]!, ...more } }) as unknown as Record<string, ServerFacts>; // prettier-ignore
  const live = (storageStatus: object[]) => ({
    live: { ...Object.values(imported().servers)[0]!.live, storageStatus },
  });
  const pool = (used: number) => ({ id: 'tank', type: 'zfspool', active: true, usedBytes: used, totalBytes: 100 }); // prettier-ignore
  const texts = (s: Record<string, ServerFacts>) => fillLines(imported().config, s, 'en').map((l) => `${l.help} ${l.text}`); // prettier-ignore

  it('has one limit for a ZFS pool, whoever tells of it', () => {
    const beside = { diskUse: [{ kind: 'zfs', name: 'media', storages: [], disks: [], sizeBytes: 100, usedBytes: 81 }] }; // prettier-ignore
    expect(texts(server({ ...live([pool(81)]), diskUse: [] })).join()).toMatch(/^poolFull .*tank.*81/); // prettier-ignore
    expect(texts(server({ ...live([]), ...beside })).join()).toMatch(/^poolFull .*media.*81/);
    expect(texts(server({ ...live([pool(79)]), diskUse: [] }))).toEqual([]);
  });

  it('names the fullest once, also one Proxmox VE does not know', () => {
    const s = server({
      ...live([pool(50)]),
      diskUse: [
        { kind: 'zfs', name: 'tank', storages: ['tank'], disks: [], sizeBytes: 100, usedBytes: 99 },
        { kind: 'zfs', name: 'media', storages: [], disks: [], sizeBytes: 100, usedBytes: 60 },
      ],
    });
    // The storage may have a part of the pool only: once that is full, the part is as well.
    expect(fullestOf(s)).toEqual({ id: 'tank', share: 0.99 });
    // Else the number of Proxmox VE counts, and the pool is not named a second time.
    s['1']!.diskUse![0]!.usedBytes = 40;
    expect(fullestOf(s)).toEqual({ id: 'media', share: 0.6 });
  });
});

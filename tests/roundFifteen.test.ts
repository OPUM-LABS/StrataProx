// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { cableChange } from '../src/engine/cableChange.ts';
import { asOf, coverOf, needsBackup } from '../src/engine/guestCover.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { boundTo } from '../src/engine/serverLoss.ts';
import { portSets, withServerPorts } from '../src/engine/serverPorts.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { guestsOfRound, seenRunning, startMaintenance } from '../src/engine/updateRound.ts';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { orderState, sentNow } from '../src/lib/ordered.ts';
import { approvalOf, validApproval } from '../src/engine/approval.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { withOrder } from '../src/model/order.ts';
import type { Guest } from '../src/model/guests.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = Date.parse('2026-12-31T08:00:00Z');
const S = NOW / 1000;

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if ('error' in r) throw new Error('fixture');
  return structuredClone((r as unknown as { project: ProjectData }).project);
};

describe('a VM whose disk only one server has', () => {
  /** One running guest of server 1 lies on a pool that only server 1 has. */
  const bound = () => {
    const p = imported();
    const live = Object.values(p.servers)[0]!.guests.list!.find((g) => g.running && g.node === p.servers['1']!.host)!; // prettier-ignore
    p.config.storage.extra = [
      { ...newExtraStorage(p.config, 'local-zfs'), id: 'archive', nodes: [1] },
    ];
    const guest = p.guests.find((g) => g.id === live.id) as Guest;
    guest.storage = 'archive';
    return { p, live, guest };
  };

  it('stands still when its server goes away for a while, and is not moved', () => {
    const { p, live, guest } = bound();
    expect(boundTo(p.config, guest)).toEqual(['archive']);
    const how = guestsOfRound(p.config, p.servers, p.guests).guests.find((g) => g.id === live.id)!;
    expect(how).toMatchObject({ how: 'stop', to: '' });
  });

  it('needs room where it goes when its storage is taken away', () => {
    const { p, guest } = bound();
    guest.diskGb = 90_000;
    const without = structuredClone(p.config);
    without.storage.extra = [];
    const space = diffStorage(p.config, without, p.guests).changes.find((c) => c.change.area === 'extra')?.space; // prettier-ignore
    expect(space?.state).toBe('over');
  });
});

it('whether a server is empty, a read since then says', () => {
  const p = imported();
  const host = p.servers['1']!.host;
  const round = startMaintenance(p.config, p.servers, 1, new Date(NOW), p.guests);
  // Read before it began: nobody knows.
  expect(seenRunning(round, host, p.config, p.servers)).toBeNull();
  for (const f of Object.values(p.servers)) f.collectedAt = new Date(NOW + 60_000).toISOString();
  expect(seenRunning(round, host, p.config, p.servers)!.length).toBeGreaterThan(0);
  for (const f of Object.values(p.servers)) f.guests.list!.forEach((g) => { g.running = false; }); // prettier-ignore
  expect(seenRunning(round, host, p.config, p.servers)).toEqual([]);
});

describe('the last backup failed', () => {
  const live = (id: number) =>
    ({ id, name: `g${id}`, node: 'pve1', running: true, check: { backup: true, noBackup: [] } }) as unknown as LiveGuest; // prettier-ignore
  const copy = (id: number, hours: number) => ({ id, count: 3, newest: S - hours * 3600, verified: true, lastGood: null, damaged: 0 }); // prettier-ignore
  const reads = [
    {
      ...{ host: 'pve1', collectedAt: new Date(NOW).toISOString() },
      backups: [{ end: S - 9 * 3600, guest: null, result: 'failed' }],
      stored: [{ storage: 'pbs1', type: 'pbs', guests: [copy(100, 10), copy(101, 34)] }],
    },
  ] as unknown as ServerFacts[];

  it('of whom, the age of the newest ones tells', () => {
    const cover = coverOf([live(100), live(101)], reads, NOW, '22:00');
    expect(cover.map((c) => c.missed)).toEqual([false, true]);
    expect(cover.filter(needsBackup).map((c) => c.guest.id)).toEqual([101]);
  });

  it('and an old read does not make every backup late', () => {
    expect(asOf(reads, NOW + 3_600_000)).toBe(NOW + 3_600_000);
    expect(asOf(reads, NOW + 5 * 86_400_000)).toBe(NOW);
  });
});

it('a port that only gets another name keeps its cable', () => {
  const c = cleanConfig({});
  c.network.nicGroups = [{ count: 2, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
  const at = portSets(c)[0]!;
  // The first two of the four get faster, so the other two are numbered before them.
  const next = withServerPorts(c, at, ['1.0', '1.1'], { speed: '25G' });
  const side = (x: ProjectConfig) => ({ config: x, plan: planNetwork(x) });
  const { added, removed } = cableChange(side(c), side(next), 'en');
  const servers = (list: typeof added) => list.filter((x) => x.row.node > 0);
  expect(servers(added).every((x) => x.row.speed === '25G')).toBe(true);
  expect(servers(added)).toHaveLength(servers(removed).length);
  expect(servers(added)).toHaveLength(6);
});

describe('what was ordered', () => {
  const lines = (c: ProjectConfig) => toOrder(billOfMaterials(c, planNetwork(c)));
  const c = cleanConfig({});
  const ordered = withOrder(c, { sent: sentNow(lines(c)) });

  it('is remembered when the design needs more, and what is missing is named', () => {
    expect(orderState(lines(ordered), ordered.order!).ordered).toBe(true);
    const more = structuredClone(ordered);
    more.network.nicGroups[0]!.count += 1;
    expect(orderState(lines(more), more.order!).ordered).toBe(false);
    expect(orderState(lines(more), more.order!).more.find((l) => l.id === 'nic-1G')?.count).toBe(3); // prettier-ignore
  });

  it('ends no approval, but another part does', () => {
    const approval = { name: 'Ada', company: '', at: new Date(NOW).toISOString(), config: c, guests: [] }; // prettier-ignore
    const p = {
      ...createDefaultProject(),
      config: c,
      guests: [],
      approval,
    } as unknown as ProjectData;
    expect(approvalOf(p)?.changed).toEqual([]);
    expect(approvalOf({ ...p, config: ordered })?.changed).toEqual([]);
    const more = structuredClone(ordered);
    more.network.nicGroups[0]!.count += 1;
    expect(validApproval({ ...p, config: more })).toBeNull();
  });
});

describe('a dead server', () => {
  it('does not promise what lay on its own disks, and leaves off what was off', () => {
    const p = imported();
    const host = p.servers['2']!.host;
    const [lost, off] = p.guests.slice(0, 2) as [Guest, Guest];
    for (const f of Object.values(p.servers)) f.guests.list!.forEach((g) => { g.node = [lost.id, off.id].includes(g.id) ? host : 'pve1'; }); // prettier-ignore
    for (const f of Object.values(p.servers)) f.guests.list!.forEach((g) => { g.running = g.id !== off.id; if (g.check) { g.check.ha = false; g.check.devices = []; } }); // prettier-ignore
    p.config.cluster.haRequired = false;
    p.config.storage.extra = [{ ...newExtraStorage(p.config, 'local-zfs'), id: 'archive', nodes: [2] }]; // prettier-ignore
    p.guests.find((g) => g.id === lost.id)!.storage = 'archive';
    const plan = buildChangePlan(p.config, { name: 'x', startedAt: new Date(NOW).toISOString(), before: p.config, guests: p.guests, repair: { kind: 'server', node: 2 } }, 'en', p.servers, undefined, p.guests); // prettier-ignore
    const steps = [...plan.before, ...plan.change];
    const guests = steps.find((s) => s.id === `change.repair.${host}.guests`)!;
    expect(guests.commands).toMatch(new RegExp(`# .*\\(${lost.id}\\) was on archive`));
    expect(guests.commands).not.toMatch(
      new RegExp(`(mv .*/${lost.id}\\.conf|start ${lost.id}\\b)`),
    );
    expect(guests.commands).toContain(`(${off.id}) was off: leave it off`);
    expect(guests.commands).not.toMatch(new RegExp(`start ${off.id}\\b`));
    // The guests are back before anybody looks after the backups of the others.
    const at = (id: string) => steps.findIndex((s) => s.id === id);
    expect(at('change.before.backup')).toBeGreaterThan(at(guests.id));
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { guestMoves } from '../src/engine/changeNames.ts';
import { guestsOfRound, offBefore } from '../src/engine/updateRound.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { verdictOf } from '../src/lib/verdict.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { articleKey, billOfMaterials, bomCsv, toOrder } from '../src/engine/billOfMaterials.ts';
import { knownDead } from '../src/engine/deadServer.ts';
import { guestCover, onOldDisks } from '../src/engine/guestCover.ts';
import { hearersSum, plannedHearers, readNotifications } from '../src/engine/notifications.ts';
import { pointKey } from '../src/engine/report/openPoints.ts';
import { believed } from '../src/lib/changeNext.ts';
import { stepOfSetting } from '../src/lib/designSteps.ts';
import { countStates, serverStates } from '../src/engine/serverState.ts';
import { orderOfChange } from '../src/lib/orderOfChange.ts';
import { repairNeeds } from '../src/lib/repairNeeds.ts';
import { withModel, withPrice } from '../src/model/order.ts';
import { cableTables, cableTablesText } from '../src/engine/cableTable.ts';
import type { KeptDisk } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import { portSets } from '../src/engine/serverPorts.ts';
import { simulateSwitchFailure } from '../src/engine/switchFailure.ts';
import { exampleDisk, isUnclear, valuesOf } from '../src/lib/blanks.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = Date.parse('2026-12-19T10:05:00Z');
const live = (id: number, name: string) => ({ id, name, type: 'vm', running: true, cores: 2, memoryGb: 4, diskGb: 32, node: 'pve1', tags: '' }); // prettier-ignore

function project(change: (s: Raw, i: number) => void = () => undefined): ProjectData {
  let i = 0;
  const r = importCluster(fakeCluster((s: Raw) => change(s, i++)) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
/** The third server went off after it was read. */
function oneOff(): ProjectData {
  const p = project();
  const [a, b, c] = Object.values(p.servers).sort((x, y) => x.host.localeCompare(y.host));
  for (const f of [a!, b!]) f.live.online = [a!.host, b!.host];
  c!.collectedAt = '2026-12-18T08:00:00Z';
  return p;
}

describe('a server that is off', () => {
  it('keeps a round from starting, and the others from leaving', () => {
    const { config, servers } = oneOff();
    const third = Object.values(servers).map((f) => f.host).sort()[2]!; // prettier-ignore
    expect(offBefore(config, servers)).toEqual([third]);
    expect(offBefore(config, servers, 1)).toEqual([third]);
    // To work on the one that is off takes nothing away.
    expect(offBefore(config, servers, 3)).toEqual([]);
    const well = project();
    expect(offBefore(well.config, well.servers)).toEqual([]);
  });
  it('gets no guests of the others', () => {
    const { config, servers } = oneOff();
    const third = Object.values(servers).map((f) => f.host).sort()[2]!; // prettier-ignore
    const { guests } = guestsOfRound(config, servers);
    expect(guests.length).toBeGreaterThan(0);
    expect(guests.map((g) => g.to)).not.toContain(third);
  });
});

describe('a read that finds no guest', () => {
  it('is no all-clear', () => {
    const p = project();
    const there = p.guests.length;
    p.guests = [...p.guests, ...[1, 2, 3].map((n) => ({ ...p.guests[0]!, id: 900 + n, name: `gone-${n}` }))].map((g) => ({ ...g, seen: true })); // prettier-ignore
    const helps = () => problemsOf(operationOf(p, NOW, 'en')).map((l) => l.help);
    if (there > 3) expect(helps()).not.toContain('guestsGone');
    for (const f of Object.values(p.servers)) f.guests.list = [];
    expect(helps()).toContain('guestsGone');
    const problems = problemsOf(operationOf(p, NOW, 'en'));
    expect(verdictOf({ problems, warnings: 0, due: 0, unknown: 0, doubt: false }).says).toBe('now');
    // One that was deleted is no alarm.
    p.guests = p.guests.slice(0, 1);
    expect(helps()).not.toContain('guestsGone');
  });
});

describe('a storage that a new server gets as well', () => {
  const before = cleanConfig({ storage: { extra: [{ ...newExtraStorage(cleanConfig(), 'local-zfs'), id: 'archive', nodes: [1] }] } }); // prettier-ignore
  it('is set up there, before anybody moves', () => {
    const target = structuredClone(before);
    target.cluster.nodeCount = 4;
    target.storage.extra[0]!.nodes = [1, 4];
    const plan = buildChangePlan(
      target,
      { name: 'Add', startedAt: '2026-12-19T10:00:00Z', before } as never,
      'en',
    );
    const step = plan.change.find((s) => s.key.startsWith('change.extra.archive.on.'))!;
    expect(step.commands).toContain('zpool create');
    expect(step.commands).toMatch(/pvesm set archive --nodes \S+,\S+/);
    expect(plan.unplanned).toEqual([]);
  });
  it('takes only the guests whose disks have room there', () => {
    const stays = ['pve3', 'pve4'].map((host) => ({ host, ramGb: 128, usedGb: 0 }));
    const lines = guestMoves([live(105, 'files') as never, live(106, 'odd') as never], stays, {
      localDisks: false,
      locale: 'en',
      reaches: (g, to) => g.id === 105 && to === 'pve4',
      takesDisks: () => true,
    })!;
    expect(lines[0]).toContain('qm migrate 105 pve4 --online --with-local-disks');
    expect(lines[1]).toMatch(/^# odd \(106\)/);
  });
});

describe('servers that somebody said differ', () => {
  it('stay separate, also when they happen to look alike', () => {
    let c = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 4 } });
    c = withOwnPorts(withOwnPorts(c, 3), 4);
    const four = { count: 4, speed: '1G' as const };
    c.network.nicGroups = [four, ...c.network.nicGroups.slice(1)];
    expect(portSets(c).map((s) => s.nodes)).toEqual([[1, 2], [3], [4]]);
    // One that is said to be like another goes with it.
    expect(portSets(withOwnPorts(c, 4, 3)).map((s) => s.nodes)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});

describe('the port plan', () => {
  const c = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 4 } });
  const own = withOwnPorts(c, 3);
  const rows = cableTables(own, planNetwork(own)).flatMap((t) => t.rows);
  it('says which network a port without a number has, on every server', () => {
    const plain = rows.filter((r) => r.untagged === 'native');
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.filter((r) => !r.net).map((r) => r.key)).toEqual([]);
  });
  it('tells Cat 6 from Cat 6A, and has the cable in the text as well', () => {
    for (const r of rows.filter((x) => x.cable.includes('copper')))
      expect(r.cable).toContain(r.speed === '10G' ? 'Cat 6A' : 'Cat 6');
    const text = cableTablesText(cableTables(own, planNetwork(own)), { columns: Array(10).fill('x'), heading: () => '', native: 'no number', proposed: '', cable: 'cable and module' }); // prettier-ignore
    expect(text).toContain('cable and module');
  });
});

describe('the order as a file', () => {
  it('says which server gets what', () => {
    const c = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 3 } });
    let own = withOwnPorts(c, 3);
    own = { ...own, network: { ...own.network, nodePorts: { 3: { ...own.network.nodePorts!['3']!, nicGroups: [{ count: 8, speed: '1G' }] } } } }; // prettier-ignore
    const lines = billOfMaterials(own, planNetwork(own));
    const line = lines.find((l) => l.perServer && new Set(l.perServer).size > 1)!;
    expect(bomCsv(lines)).toContain(`"${line.perServer!.join(', ')}"`);
  });
});

describe('a server whose Ceph cables are all in the switch that fails', () => {
  it('is named, though the others go on', () => {
    const c = cleanConfig({ cluster: { deployment: 'cluster', nodeCount: 4 }, storage: { primary: 'ceph' }, network: { switch: { redundantSwitches: true } } }); // prettier-ignore
    const plan = planNetwork(c);
    const link = plan.links.find((l) => l.name === plan.assignments.find((a) => a.role === 'cephPublic')?.link)!; // prettier-ignore
    c.network.nodeSwitches = {
      2: Object.fromEntries(link.members.map((m) => [m.ref, '0' as const])),
    };
    const said = (i: number) => simulateSwitchFailure(c, planNetwork(c), i).effects.map((e) => e.text).join(' '); // prettier-ignore
    expect(said(0)).toMatch(/Cut off from Ceph: pve2/);
    expect(said(1)).not.toMatch(/Cut off from Ceph: pve2/);
  });
});

describe('a disk by its name in /dev/disk/by-id', () => {
  const keep = [{ name: 'sdc', serial: 'S3KEPT99', label: 'sdc, S3KEPT99', why: 'archive' }] as KeptDisk[]; // prettier-ignore
  it('is taken when its serial number tells which it is, and never one to keep', () => {
    expect(isUnclear('/dev/disk/by-id/nvme-SAMSUNG_X_S64GNE0T31', keep)).toBe(false);
    expect(valuesOf('CEPH-DISK', '/dev/disk/by-id/nvme-SAMSUNG_X_S64GNE0T31', keep)).toEqual(['disk/by-id/nvme-SAMSUNG_X_S64GNE0T31']); // prettier-ignore
    expect(valuesOf('CEPH-DISK', '/dev/disk/by-id/ata-WD_S3KEPT99', keep)).toBeNull();
    expect(isUnclear('/dev/disk/by-id/wwn-0x5000c500a1b2c3d4', keep)).toBe(true);
    // Its serial number is not known: then nothing proves that it is another one.
    expect(isUnclear('/dev/disk/by-id/ata-WD_ABCDEF99', [{ ...keep[0]!, serial: '' }])).toBe(true);
    expect(exampleDisk(keep)).not.toBe('sdc');
  });
});

describe('while a dead server is replaced', () => {
  /** The folder of the third server is gone: the others name its guests no more. */
  function taken() {
    const p = project();
    p.config.meta.running = true;
    const third = Object.values(p.servers).map((f) => f.host).sort()[2]!; // prettier-ignore
    const guests = Object.values(p.servers).flatMap((f) => f.guests.list ?? []).filter((g) => g.node === third); // prettier-ignore
    const known = knownDead(p.config, p.servers, 3)!;
    const before = structuredClone(p.config);
    p.change = { name: 'Replace', startedAt: '2026-12-19T09:00:00Z', before, guests: p.guests, repair: { kind: 'server', node: 3 }, known } as never; // prettier-ignore
    for (const f of Object.values(p.servers)) {
      if (f.host === third) f.collectedAt = '2026-12-18T08:00:00Z';
      else f.collectedAt = '2026-12-19T10:00:00Z';
      f.guests.list = (f.guests.list ?? []).filter((g) => g.node !== third);
    }
    return { p, ids: [...new Set(guests.map((g) => g.id))].sort() };
  }
  it('its guests still count, and as what they are: without a backup', () => {
    const { p, ids } = taken();
    expect(ids.length).toBeGreaterThan(0);
    expect(onOldDisks(p).map((g) => g.id).sort()).toEqual(ids); // prettier-ignore
    const cover = guestCover(p.config, p.servers, NOW, p)!;
    expect(ids.every((id) => cover.some((c) => c.guest.id === id))).toBe(true);
    // Without the project nobody would miss them.
    expect(guestCover(p.config, p.servers, NOW)!.some((c) => ids.includes(c.guest.id))).toBe(false);
    // One that somebody took out of the project is not missed.
    p.guests = p.guests.filter((g) => g.id !== ids[0]);
    expect(onOldDisks(p).map((g) => g.id)).not.toContain(ids[0]);
  });
  it('the disks it needs stand in every order paper', () => {
    const { p } = taken();
    const needs = repairNeeds(p, 3, 'en');
    const lines = orderOfChange(p.change!, p, 'en', true);
    expect(lines.slice(0, needs.length).map((l) => l.item)).toEqual(needs.map((n) => n.item));
    expect(toOrder(lines).length).toBeGreaterThanOrEqual(needs.length);
  });
});

describe('a tick', () => {
  it('that the servers contradict is not done, but an older fault holds nothing up', () => {
    const ticks = { a: true, b: true, 'change.after.health': true };
    const now = believed(ticks, { a: 'RAM: 256 GB', 'change.after.health': 'Offline: pve3' });
    expect(now).toEqual({ a: false, b: true, 'change.after.health': true });
    expect(believed(ticks, {})).toBe(ticks);
  });
});

describe('who gets the messages', () => {
  const told = (mailto: string) => `smtp: mail\n\tmailto ${mailto}\n\tserver mail.example.com\n\nmatcher: default-matcher\n\ttarget mail\n`; // prettier-ignore
  const sum = (mailto: string) => hearersSum(readNotifications(told(mailto)));
  it('is compared, and no address is kept for it', () => {
    const c = cleanConfig();
    c.notifications = { ...c.notifications, channel: 'smtp', mailto: 'Admin@example.com' };
    expect(plannedHearers(c)).toBe(sum('admin@example.com'));
    expect(plannedHearers(c)).not.toBe(sum('helpdesk@example.com'));
    expect(sum('admin@example.com')).not.toContain('@');
  });
  it('is not guessed where a user of Proxmox VE gets them', () => {
    const text = told('admin@example.com').replace(
      'mailto admin@example.com',
      'mailto-user root@pam',
    );
    expect(hearersSum(readNotifications(text))).toBeNull();
  });
});

describe('a model and a price', () => {
  it('belong to the switch they were said of, not to the next one', () => {
    const c = cleanConfig();
    const first = articleKey(c, 'switches', '24x1Grj45+8x10Grj45');
    const other = articleKey(c, 'switches', '24x1Grj45+8x10Gsfp');
    expect(first).not.toBe(other);
    const said = withPrice(withModel(c, first, 'XT-24T8'), first, 1100);
    expect(said.order!.prices![articleKey(said, 'switches', '24x1Grj45+8x10Gsfp')]).toBeUndefined();
    expect(said.order!.prices![articleKey(said, 'switches', '24x1Grj45+8x10Grj45')]).toBe(1100);
    // Entered before the two were told apart: it still counts.
    expect(articleKey(withPrice(c, 'switches', 900), 'switches', '24x1G')).toBe('switches');
  });
});

describe('an open point of the handover', () => {
  it('is the same with the addresses and with the words that stand for them', () => {
    const full = 'Replication: no interface has 10.10.70.11/24, 10.10.70.12/24, 10.10.70.13/24';
    const short = 'Replication: no interface has one of the planned addresses';
    expect(pointKey('missing', full)).toBe(pointKey('missing', short));
    expect(pointKey('missing', full)).not.toBe(pointKey('missing', full.replace('Replication', 'Migration'))); // prettier-ignore
  });
});

describe('“What changed”', () => {
  it('leads to the page where a part of the design stands', () => {
    expect(stepOfSetting('switchFaces.faces')).toBe('network');
    expect(stepOfSetting('network.jacks')).toBe('network');
    expect(stepOfSetting('storage.extra')).toBe('storage');
    expect(stepOfSetting('racks.own')).toBe('rooms');
  });
});

describe('a server that was switched off here', () => {
  it('is not counted as online until a later read says so', () => {
    const p = project();
    const all = Object.keys(p.servers).length;
    const round = { startedAt: '2026-12-19T09:00:00Z', for: 'maintenance', order: [1], done: {}, skipped: [], part: 'update', since: '2026-12-19T09:30:00Z', guests: [] } as never; // prettier-ignore
    const on = (updateRound: never) => countStates(serverStates({ ...p, updateRound })).on;
    expect(on(round)).toBe(all);
    const off = { ...(round as object), away: '2099-01-01T00:00:00Z' } as never;
    expect(on(off)).toBe(all - 1);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { afterLoss, holdsDisks, newExtraStorage, planStorages, zfsReplication } from '../src/model/extraStorage.ts'; // prettier-ignore
import { boundTo, serverLoss } from '../src/engine/serverLoss.ts';
import { guestsOfRound, startMaintenance } from '../src/engine/updateRound.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildReport, contextOf } from '../src/engine/report/build.ts';
import { handoverRecord } from '../src/engine/handoverPackage.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { openPoints, pointKey } from '../src/engine/report/openPoints.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { fillsBeside } from '../src/engine/storageFill.ts';
import { stepsFor } from '../src/engine/scriptFor.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { billOfMaterials, bomCsv } from '../src/engine/billOfMaterials.ts';
import { orderDocument, orderHead } from '../src/engine/orderDocument.ts';
import { neverOff } from '../src/lib/neverOff.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

function project(change: (s: Raw, i: number) => void = () => undefined): ProjectData {
  let i = 0;
  const r = importCluster(fakeCluster((s: Raw) => change(s, i++)) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
/** A cluster that runs, with its guests on ZFS disks of the servers. */
function onZfs(replicated: boolean | undefined, nodes?: number[]): ProjectData {
  const p = project();
  const s = p.config.storage;
  s.primary = 'zfs-replication';
  s.mainName = { primary: 'zfs-replication', id: 'archive' };
  s.zfs = { ...s.zfs, place: 'own', ...(replicated !== undefined && { replicated }) };
  if (replicated === undefined) {
    delete s.zfs.replicated;
    p.config.meta.unread = [...(p.config.meta.unread ?? []), 'read.replication'];
  }
  if (nodes) s.mainNodes = nodes;
  p.guests = p.guests.map((g) => ({ ...g, storage: 'archive', moreDisks: [] }));
  return p;
}
const paper = (p: ProjectData, level: 'overview' | 'emergency' | 'full') =>
  reportMarkdown(buildReport({ ...p, config: { ...p.config, report: { ...p.config.report, level } } }, { locale: 'en' }).report); // prettier-ignore

describe('copies on another server', () => {
  it('are promised only where they are made', () => {
    const promise = /regularly copies (?:it|its data) to another|from their last copy/;
    expect(paper(onZfs(true), 'overview')).toMatch(promise);
    for (const p of [onZfs(false), onZfs(undefined), onZfs(true, [1])])
      for (const level of ['overview', 'emergency', 'full'] as const)
        expect(paper(p, level), level).not.toMatch(promise);
    expect(paper(onZfs(undefined), 'overview')).toContain('Whether it is copied to another server is not known'); // prettier-ignore
  });
  it('are none where only one server has the storage', () => {
    const { config } = onZfs(true, [1]);
    expect(zfsReplication(config)).toBe('no');
    expect(afterLoss(config, planStorages(config)[0]!)).toBe('gone');
  });
  it('decide who can start elsewhere, and who can move', () => {
    const live = (p: ProjectData) => Object.values(p.servers).flatMap((f) => f.guests.list ?? []).filter((g) => g.running); // prettier-ignore
    const where = (p: ProjectData) => {
      const l = serverLoss(p.config, p.guests, [...new Map(live(p).map((g) => [g.id, g])).values()]); // prettier-ignore
      return { stuck: l.stuck.length, unclear: l.unclear.length, starts: l.again.length + l.byHand.length }; // prettier-ignore
    };
    // One of them has a device of its server, whatever its disks do.
    const copied = where(onZfs(true));
    expect(copied.starts).toBeGreaterThan(0);
    expect(where(onZfs(false))).toMatchObject({ unclear: copied.unclear, starts: 0 });
    expect(where(onZfs(undefined))).toMatchObject({ stuck: copied.stuck, starts: 0 });
    const one = onZfs(false, [1]);
    expect(boundTo(one.config, one.guests[0])).toEqual(['archive']);
    // Its guests are shut down and started again, and nobody tries to move them.
    const { guests } = guestsOfRound(one.config, one.servers, one.guests);
    expect(guests.length).toBeGreaterThan(0);
    expect(guests.every((g) => g.how === 'stop')).toBe(true);
    expect(startMaintenance(one.config, one.servers, 1, new Date(), one.guests).guests).toEqual(guests); // prettier-ignore
  });
  it('a storage of one server is missing on no other', () => {
    const p = onZfs(false, [1]);
    for (const f of Object.values(p.servers)) f.live.storageStatus = [{ id: 'local', type: 'dir', active: true }] as never; // prettier-ignore
    const v = verifyServers(p.config, planNetwork(p.config), p.servers, 'en');
    const missing = v.servers.filter((s) => s.lines.some((l) => l.text.includes('archive') && l.state === 'fail')); // prettier-ignore
    expect(missing.map((s) => s.node.index)).toEqual([1]);
  });
});

describe('a pool that Proxmox VE names without saying how full it is', () => {
  it('is told all the same', () => {
    const p = project();
    const f = Object.values(p.servers)[0]!;
    f.diskUse = [{ kind: 'zfs', name: 'archive', disks: ['sdc'], storages: ['archive'], sizeBytes: 100, usedBytes: 85 }]; // prettier-ignore
    f.live.storageStatus = [{ id: 'archive', type: 'zfspool', active: true }] as never;
    expect(fillsBeside(p.servers).map((x) => [x.name, x.share])).toContainEqual(['archive', 0.85]);
  });
});

describe('a switch that fails', () => {
  const four = (): ProjectConfig => {
    const c = cleanConfig({
      cluster: { deployment: 'cluster', nodeCount: 4, qdevice: 'none', haRequired: true },
      network: { switch: { redundantSwitches: true } },
    });
    return c;
  };
  it('stops the whole cluster when it takes the majority along, server by server', () => {
    const c = four();
    const plan = planNetwork(c);
    const ring = ['corosync0', 'corosync1'].map((r) => plan.links.find((l) => l.name === plan.assignments.find((a) => a.role === r)?.link)!); // prettier-ignore
    const toA = Object.fromEntries(
      ring.flatMap((l) => l.members.map((m) => [m.ref, '0' as const])),
    );
    const says = (nodes: number[]) => {
      const x = structuredClone(c);
      x.network.nodeSwitches = Object.fromEntries(nodes.map((n) => [String(n), toA]));
      return simulateFailure(x, planNetwork(x), { kind: 'switch', index: 0 }, 'en');
    };
    const one = says([3]);
    expect(one.everything).toBeUndefined();
    expect(one.effects.map((e) => e.text).join(' ')).toContain('High availability restarts it');
    const two = says([3, 4]);
    expect(two.everything).toBe(true);
    expect(two.verdict).toBe('outage');
    expect(two.effects[0]!.text).toMatch(/^Only 2 votes remain, quorum needs 3/);
    expect(two.effects.map((e) => e.text).join(' ')).not.toContain('High availability restarts it');
    expect(two.lost.cutOff.map((x) => x.node).toSorted()).toEqual([1, 2, 3, 4]);
  });
});

describe('the record of the handover', () => {
  it('knows a point again that the short paper words without its addresses', () => {
    const p = project();
    for (const f of Object.values(p.servers)) f.dns = '192.0.2.53';
    const of = (level: 'overview' | 'full') =>
      openPoints(contextOf({ ...p, config: { ...p.config, report: { ...p.config.report, level } } }, 'en'), Date.now()).filter((x) => x.kind === 'missing'); // prettier-ignore
    const [short, full] = [of('overview'), of('full')];
    expect(full.some((x) => x.text.includes('the server uses 192.0.2.53'))).toBe(true);
    expect(short.some((x) => x.text.endsWith('DNS server: another one than planned'))).toBe(true);
    expect(short.map((x) => x.key)).toEqual(full.map((x) => x.key));
    // Two addresses in one sentence: the comma after the first is none of it.
    const key = pointKey('missing', 'DNS server: planned 10.10.10.1, the server uses 127.0.0.11');
    expect(key).toBe('missing:DNS server: planned @, the server uses @');
  });
  it('names who accepted a risk, and when it is looked at again', () => {
    const p = project();
    const at = contextOf(p, 'en');
    const f = at.evaluation.findings.find((x) => x.severity !== 'info')!;
    p.handover = { points: { [`warning:${f.ruleId}`]: { who: 'Remo Frei', until: '2027-02-15' } } };
    p.riskAcceptances = { [f.ruleId]: { reason: 'known', fingerprint: f.fingerprint, acceptedAt: '2027-01-01T00:00:00.000Z', by: 'Clara Huber', review: '2028-01-01' } as never }; // prettier-ignore
    const point = openPoints(contextOf(p, 'en'), Date.now()).find((x) => x.kind === 'accepted')!;
    expect([point.who, point.until]).toEqual(['Clara Huber', '2028-01-01']);
  });
  it('keeps every restore test with what was noted', () => {
    const p = project();
    p.restoreTests = {
      done: [
        { guest: 103, name: 'erp-db', day: '2027-01-01', result: 'ok', minutes: 3, note: 'Nobody signed in' }, // prettier-ignore
        { guest: 203, name: 'wiki', day: '2027-01-02', result: 'ok', minutes: 1 },
      ],
    };
    const testResults = Object.fromEntries(Object.keys(p.testResults ?? {}).map((k) => [k, p.testResults![k]!])); // prettier-ignore
    const text = reportMarkdown(handoverRecord({ ...p, testResults }, { locale: 'en' }));
    expect(text).toMatch(/erp-db \([^)]*\): Nobody signed in; wiki/);
  });
});

describe('the order', () => {
  const plain = () => {
    const c = cleanConfig({ storage: { bootDisk: 'zfs-mirror', bootDiskGb: 480 } });
    delete c.storage.bootSsd;
    return c;
  };
  it('asks for the class of the boot disks', () => {
    const line = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c)).find((l) => l.id === 'boot')!; // prettier-ignore
    expect(line(plain()).ask).toMatch(/consumer or enterprise/);
    const c = plain();
    c.storage.bootSsd = 'enterprise';
    expect(line(c).ask).toBeUndefined();
  });
  it('says above the table for whom it is and what is open', () => {
    const c = plain();
    c.report.customer = 'Praxis Nordlicht';
    const lines = billOfMaterials(c, planNetwork(c), 'en', { prices: false, forSales: true });
    const doc = orderDocument(c, lines, 'en', new Date('2027-01-01T00:00:00Z'), ['Two sockets']);
    expect(doc.open.some((x) => x.startsWith('Do not order yet'))).toBe(true);
    const [top, ...rest] = bomCsv(lines, 'en', orderHead(doc)).split('\r\n\r\n');
    expect(top).toContain('Praxis Nordlicht');
    expect(top).toContain('Do not order yet');
    expect(rest.join('')).toMatch(/^group,count/);
  });
});

describe('the files of a change', () => {
  const step = {
    commands: 'scp strataprox-pve4.sh root@pve4:',
    files: [
      {
        download: 'strataprox-pve4.sh',
        code: '#!/bin/bash\n# StrataProx\nset -euo pipefail\necho\n',
      },
      { download: 'answer-pve4.toml', code: '[global]\n' },
      { download: 'interfaces', code: 'auto lo\n' },
    ],
    listing: { download: 'strataprox-ports-pve4.txt' },
  };
  it('say whose they are, in their names and in them', () => {
    const [s] = stepsFor([step], 'Praxis Nordlicht', 'en');
    expect(s!.files.map((f) => f.download)).toEqual(['strataprox-praxis-nordlicht-pve4.sh', 'answer-praxis-nordlicht-pve4.toml', 'interfaces']); // prettier-ignore
    expect(s!.files[0]!.code).toContain('# For: Praxis Nordlicht');
    expect(s!.files[1]!.code).toMatch(/^# For: Praxis Nordlicht\n/);
    expect(s!.files[2]!.code).toBe('# For: Praxis Nordlicht\nauto lo\n');
    expect(s!.commands).toContain('strataprox-praxis-nordlicht-pve4.sh');
    expect(s!.listing!.download).toBe('strataprox-praxis-nordlicht-ports-pve4.txt');
    expect(stepsFor([step], '', 'en')).toEqual([step]);
    // A second time nothing is put in front once more.
    expect(stepsFor([s!], 'Praxis Nordlicht', 'en')).toEqual([s]);
  });
});

describe('what changed', () => {
  const as = (config: ProjectConfig, more: object = {}) => ({ config, ...more }) as ProjectData;
  it('names what was said on the order list', () => {
    const a = cleanConfig();
    const b = structuredClone(a);
    b.order = { models: { servers: 'Dell R660' }, there: { switches: true } };
    const rows = whatChanged(as(a), as(b), MESSAGES.en);
    expect(rows).toContainEqual(expect.objectContaining({ from: '–', to: 'Dell R660' }));
    expect(rows.some((r) => r.label.startsWith('Already there') && r.to === 'Yes')).toBe(true);
    expect(rows.every((r) => r.from !== '' || r.to !== '')).toBe(true);
  });
  it('takes no number out of a prepared change for how many there are', () => {
    const a = cleanConfig();
    const prepared = (n: number) => ({ prepared: [{ id: 'x', config: { cluster: { nodeCount: n } } }] }); // prettier-ignore
    const rows = whatChanged(as(a, prepared(4)), as(a, prepared(5)), MESSAGES.en);
    expect(rows).toHaveLength(1);
    expect([rows[0]!.from, rows[0]!.to]).toEqual(['', '']);
  });
});

describe('the test that a server fails', () => {
  it('is doubted when that server has been running all the time', () => {
    const p = project();
    for (const f of Object.values(p.servers)) {
      f.collectedAt = '2027-01-02T10:00:00.000Z';
      f.disks = [{ ...f.disks[0]!, wear: { used: 1, hours: 9000, written: 1, healthy: true, errors: 0, recent: { written: 1, hours: 1440 } } }]; // prettier-ignore
    }
    const at = '2027-01-02T08:00:00.000Z';
    expect(neverOff('validate.fail-server', at, p.config, p.servers)?.days).toBe(60);
    expect(neverOff('validate.fail-switch-a', at, p.config, p.servers)).toBeNull();
    for (const f of Object.values(p.servers)) f.disks[0]!.wear!.recent!.hours = 1;
    expect(neverOff('validate.fail-server', at, p.config, p.servers)).toBeNull();
  });
});

it('a storage for ISO images holds no disks', () => {
  const c = cleanConfig({ storage: { extra: [{ ...newExtraStorage(cleanConfig(), 'shared-file'), id: 'isos', content: ['iso'] }] } }); // prettier-ignore
  expect(holdsDisks(planStorages(c)[1]!)).toBe(false);
});

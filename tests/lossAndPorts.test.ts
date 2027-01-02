// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/engine/collector.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { dataPools, poolSteps } from '../src/engine/poolRepair.ts';
import { unclearDisks, unusedDisks } from '../src/engine/realStorage.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { guestsOnOne, serverLoss, takeOverCommands } from '../src/engine/serverLoss.ts';
import {
  suggestedGroups,
  switchFaces,
  withGroups,
  withPortSpeed,
} from '../src/engine/switchFaces.ts';
import { parseHash, toHash } from '../src/lib/routes.ts';
import { allInstalled } from '../src/lib/serverState.ts';
import { GuestSchema, type Guest } from '../src/model/guests.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';
import { withOneMore } from '../src/model/switchEdit.ts';
import { fakeServer, SERVERS } from './clusterFixture.ts';

const NOW = new Date('2026-12-29T12:00:00Z');
const project = () => structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(NOW));
const sample = (): ProjectConfig => project().config;
const hit = (c: ProjectConfig, rule: string) =>
  evaluate(c, {}).findings.find((f) => f.ruleId === rule);
const read = (): ServerFacts => structuredClone(factsOf(fakeServer(SERVERS[0]!) as never));

describe('switch ports that do not fit', () => {
  const drawn = () => {
    const c = sample();
    for (const f of switchFaces(c, planNetwork(c)))
      c.switchFaces = withGroups(c.switchFaces, f, suggestedGroups(f.cables));
    return c;
  };

  it('are a finding that names each cable, until the port is fast enough', () => {
    const c = drawn();
    expect(hit(c, 'network.slow-switch-ports')).toBeUndefined();
    const [f] = switchFaces(c, planNetwork(c)).map((x) => ({ ...x, byUser: true }));
    const fast = f!.ports.find((p) => p.cable?.of === 'server' && p.cable.speed !== '1G')!;
    c.switchFaces = withPortSpeed(c.switchFaces, f!, [fast], '1G');
    const found = hit(c, 'network.slow-switch-ports')!;
    expect(found).toMatchObject({ severity: 'warning', status: 'open' });
    expect(found.items.map((i) => i.name).join()).toContain(`port ${fast.label} (1 GbE)`);
    // The document says how fast the port is, and what the cable would need.
    const p = { ...project(), config: { ...c, report: { ...c.report, level: 'full' as const } } };
    const md = reportMarkdown(buildReport(p, { now: NOW }).report);
    expect(md).toMatch(/\| 1 GbE RJ45 \|.*cable for (10|25) GbE, the port is slower/);
  });

  it('are none where nothing is plugged in at all: that switch is named', () => {
    const c = sample();
    expect(hit(c, 'network.switch-alone')).toBeUndefined();
    expect(hit(withOneMore(c), 'network.switch-alone')?.title).toMatch(/^Nothing is plugged into: Switch D/); // prettier-ignore
  });
});

describe('a server that is gone', () => {
  const guest = (id: number, name: string, storage: string): Guest =>
    GuestSchema.parse({
      ...{ id, name, storage, kind: 'cloud', cores: 2, memoryGb: 4, diskGb: 20 },
      ...{ network: '', address: '', gateway: '', onboot: true, ha: false, device: 'none' },
      folders: [],
    });
  const live = (id: number, name: string, more: object = {}): LiveGuest => ({
    ...{ id, name, type: 'vm', node: 'pve1', running: true, cores: 2, memoryGb: 4 },
    ...{ diskGb: 20, tags: [], pool: '' },
    ...more,
  });
  const c = sample();
  c.storage.extra = [
    {
      ...c.storage.extra[0],
      id: 'big',
      kind: 'local-zfs',
      nodes: [1],
      content: ['images', 'rootdir'],
    } as never,
  ];
  const main = 'vm-pool';
  const guests = [guest(101, 'dc', main), guest(102, 'files', 'big'), guest(103, 'erp', main)];
  const there = [
    live(101, 'dc'),
    live(102, 'files'),
    live(103, 'erp', { check: { ha: true } }),
    live(104, 'unknown'),
    live(105, 'off', { running: false }),
  ];

  it('says which guests come back by themselves, by hand or not at all', () => {
    const loss = serverLoss(c, guests, there);
    const names = (l: { name: string }[]) => l.map((g) => g.name);
    expect(names(loss.stuck)).toEqual(['files']);
    expect(loss.stuck[0]!.on).toEqual(['big']);
    expect(names(loss.byHand)).toEqual(['dc']);
    expect(names(loss.again)).toEqual(['erp']);
    expect(names(loss.unclear)).toEqual(['unknown']);
    expect(takeOverCommands('pve1', 'pve2', loss.byHand)).toBe(
      'mv /etc/pve/nodes/pve1/qemu-server/101.conf /etc/pve/nodes/pve2/qemu-server/   # dc\nqm start 101',
    );
    expect(guestsOnOne(c, guests)).toEqual([{ name: 'files', on: ['big'] }]);
  });

  it('is never hidden behind “stored 3 times” in the documents', () => {
    const md = reportMarkdown(
      buildReport({ ...project(), config: c, guests }, { now: NOW }).report,
    );
    expect(md).toContain('Not so for these');
    expect(md).toContain('files (big)');
  });

  it('has an address of its own on the emergency page', () => {
    expect(toHash({ view: 'trouble', node: 2 })).toBe('#/trouble/server-2');
    expect(parseHash('#/trouble/server-2')).toEqual({ view: 'trouble', node: 2 });
    expect(parseHash('#/trouble/104')).toEqual({ view: 'trouble', guest: 104 });
    expect(parseHash('#/trouble/server-x')).toEqual({ view: 'trouble' });
  });
});

describe('disks that were read', () => {
  const facts = read();
  const [first] = facts.disks;
  facts.disks = [
    { ...first!, name: 'sdx', serial: 'S-OLD', used: true, wear: { used: null, hours: 9, written: null, healthy: null, errors: 3, recent: null }, rotational: true }, // prettier-ignore
    { ...first!, name: 'sdy', serial: 'S-FREE', used: false },
    { ...first!, name: 'sdz', serial: 'S-WHAT', used: true },
  ];
  facts.diskUse = [
    { kind: 'zfs', name: 'archive', storages: [], disks: ['sdx'], layout: 'raidz2' },
  ];
  facts.zfs = [
    { name: 'rpool', well: true },
    { name: 'archive', well: false },
  ];

  it('are only called free when nothing is on them', () => {
    expect(unusedDisks({ 1: facts }, 1)).toHaveLength(1);
    expect(unclearDisks({ 1: facts }, 1).map((d) => d.name)).toEqual(['sdz']);
  });

  it('lead to the steps for a broken one in a ZFS pool', () => {
    const [pool, ...others] = dataPools([facts]);
    expect(others).toEqual([]);
    expect(pool).toMatchObject({ name: 'archive', well: false, alone: false });
    expect(pool!.suspects.map((d) => d.serial)).toEqual(['S-OLD']);
    for (const l of ['en', 'de'] as const) {
      const steps = poolSteps(pool!, l)
        .flatMap((s) => s.commands)
        .join('\n');
      expect(steps).toContain('zpool replace archive <OLD-DISK> /dev/disk/by-id/<NEW-DISK>');
      expect(steps).toContain('zpool status -v archive   #');
      expect(steps).toContain('grep S-OLD');
    }
    // Without a second copy there is nothing to copy over.
    expect(JSON.stringify(poolSteps({ ...pool!, alone: true }, 'en'))).not.toContain(
      'zpool replace',
    );
  });

  it('say that Proxmox VE is there, whatever was said when the project began', () => {
    const c = sample();
    const all = { 1: facts, 2: facts, 3: facts };
    expect(allInstalled(c, all)).toBe(true);
    expect(allInstalled(c, { ...all, 3: { ...facts, bare: true } })).toBe(false);
    expect(allInstalled(c, { 1: facts })).toBe(false);
  });
});

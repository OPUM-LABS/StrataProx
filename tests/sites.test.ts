// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { managementOnBoth } from '../src/engine/portPlan.ts';
import { qdeviceGuide } from '../src/engine/qdeviceGuide.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { isTwoSites, serversAt, siteName, siteOf } from '../src/model/derive.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, splitRooms } from './helpers.ts';
import type { DeepPartial } from './helpers.ts';

/** A SAN cluster on two sites: `a` servers in room A, `b` in room B. */
const sitesOnOne = (a: number, b: number, patch: DeepPartial<ProjectConfig> = {}) =>
  cleanConfig({
    ...patch,
    cluster: {
      deployment: 'cluster',
      nodeCount: a + b,
      haRequired: true,
      ...patch.cluster,
    },
    rooms: { ...splitRooms(a, b), ...patch.rooms },
    storage: {
      primary: 'shared-block',
      sharedBlockProtocol: 'fc',
      multipathPaths: 2,
      sanMirror: { mode: 'metro', vendor: 'huawei-hypermetro', witness: true },
      ...patch.storage,
    },
  });
/** With the management on both switches: else a QDevice is out of reach when the one it is on fails. */
const sites = (...a: Parameters<typeof sitesOnOne>) => {
  const c = sitesOnOne(...a);
  return managementOnBoth(c) ?? c;
};
const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);
const siteDown = (c: ProjectConfig, site: 0 | 1) =>
  simulateFailure(c, planNetwork(c), { kind: 'site', site });

describe('two sites (v1.12 item 5)', () => {
  it('loads the sites of older projects as rooms, and puts each server in its room', () => {
    const old = (sites: unknown) => {
      const config = structuredClone(cleanConfig({ cluster: { nodeCount: 5 } })) as Record<
        string,
        unknown
      >;
      delete config.rooms;
      (config.cluster as Record<string, unknown>).sites = sites;
      return ProjectDataSchema.parse({ ...createDefaultProject(), config }).config;
    };
    const one = old({ mode: 'one', inA: 1, names: ['', ''] });
    expect(one.rooms.servers).toEqual([]);
    expect(isTwoSites(one)).toBe(false);
    const two = old({ mode: 'two', inA: 3, names: ['RZ Nord', 'RZ Süd'] });
    expect(two.rooms.servers).toEqual(['a', 'a', 'a', 'b', 'b']);
    expect(two.rooms.switches).toEqual(['a', 'b']);
    expect(two.rooms.names).toEqual(['RZ Nord', 'RZ Süd', '', '']);
    expect('sites' in two.cluster).toBe(false);
    const c = sites(3, 2);
    expect(serversAt(c, 0)).toEqual([1, 2, 3]);
    expect(serversAt(c, 1)).toEqual([4, 5]);
    expect(siteOf(c, 4)).toBe(1);
  });

  it('2+2 with a QDevice at a third site survives either site', () => {
    const c = sites(2, 2, { cluster: { qdevice: 'available' } });
    for (const site of [0, 1] as const) {
      const sim = siteDown(c, site);
      expect(sim.verdict).toBe('restart');
      expect(sim.effects.map((e) => e.text).join(' ')).toContain('3 of 5 votes remain');
    }
    expect(hit(c, 'quorum.site-loss')).toBeUndefined();
  });

  it('2+2 without a QDevice loses quorum at either site, and the rule says so', () => {
    const c = sites(2, 2);
    expect(siteDown(c, 0).verdict).toBe('outage');
    expect(siteDown(c, 1).verdict).toBe('outage');
    const h = hit(c, 'quorum.site-loss')!;
    expect(h.severity).toBe('critical');
    expect(h.title).toBe('Losing either room stops the cluster');
    expect(hit(c, 'quorum.even-no-qdevice')).toBeUndefined();
  });

  it('3+2 survives losing B but not A', () => {
    const c = sites(3, 2);
    expect(siteDown(c, 1).verdict).toBe('restart');
    const a = siteDown(c, 0);
    expect(a.verdict).toBe('outage');
    expect(a.effects.map((e) => e.text).join(' ')).toContain('Only 2 votes remain');
    expect(hit(c, 'quorum.site-loss')!.title).toBe('Losing room A stops the cluster');
  });

  it('a metro pair carries on with its witness; a single array in room A does not', () => {
    const c = sites(2, 2, { cluster: { qdevice: 'available' } });
    expect(siteDown(c, 0).effects.some((e) => /room B carries on alone/.test(e.text))).toBe(true);
    const noWitness = sites(2, 2, {
      cluster: { qdevice: 'available' },
      storage: { sanMirror: { mode: 'metro', vendor: 'other', witness: false } },
    });
    expect(siteDown(noWitness, 1).verdict).toBe('outage');
    const single = sites(2, 2, {
      cluster: { qdevice: 'available' },
      storage: { sanMirror: { mode: 'single', vendor: 'other', witness: true } },
    });
    expect(siteDown(single, 0).verdict).toBe('outage');
    expect(siteDown(single, 1).verdict).toBe('restart');
    expect(hit(single, 'storage.sites-single-array')?.severity).toBe('warning');
  });

  it('warns about Ceph across two sites and stops it when the monitors are lost', () => {
    const c = sites(2, 2, { cluster: { qdevice: 'available' }, storage: { primary: 'ceph' } });
    expect(hit(c, 'storage.sites-ceph')?.severity).toBe('warning');
    expect(siteDown(c, 0).effects.some((e) => /monitors remain: Ceph loses/.test(e.text))).toBe(
      true,
    );
  });

  it('offers both sites as failures and marks one red in the diagram', () => {
    const c = sites(2, 2, { cluster: { qdevice: 'available' } });
    const labels = failureOptions(c, planNetwork(c)).map((o) => o.label);
    expect(labels).toEqual(expect.arrayContaining(['Room A fails', 'Room B fails']));
    const t = buildTopology(c, undefined, 'en', { failure: { kind: 'site', site: 1 } });
    expect(t.nodes.filter((n) => n.failed).map((n) => n.id)).toEqual(['node3', 'node4']);
    expect(t.boxes.find((b) => b.id === 'san-b')!.failed).toBe(true);
    expect(t.boxes.find((b) => b.id === 'san-a')!.failed).toBeUndefined();
    expect(t.rooms.find((r) => r.id === 'room-b')!.failed).toBe(true);
    expect(t.rooms.find((r) => r.id === 'room-a')!.failed).toBeUndefined();
  });

  it('draws each array under its own site, with the site gap between them', () => {
    const t = buildTopology(sites(2, 2), undefined, 'en', { width: 1000 });
    const node = (id: string) => t.nodes.find((n) => n.id === id)!;
    const a = t.boxes.find((b) => b.id === 'san-a')!;
    const b = t.boxes.find((b) => b.id === 'san-b')!;
    expect(a.x).toBe(node('node1').x);
    expect(b.x).toBe(node('node3').x);
    expect(node('node3').x - (node('node2').x + node('node2').w)).toBeGreaterThan(
      node('node2').x - (node('node1').x + node('node1').w),
    );
    const room = t.rooms.find((r) => r.id === 'room-a')!;
    expect(room.label).toBe('Room A · 2 servers');
    // The frame of room A ends between the rooms' servers.
    expect(room.x + room.w).toBeGreaterThan(node('node2').x + node('node2').w);
    expect(room.x + room.w).toBeLessThan(node('node3').x);
  });

  it('checks the latency between the sites and prefers each site’s own array', () => {
    const steps = generateChecklist(sites(2, 2, { cluster: { qdevice: 'available' } }));
    const latency = steps.find((s) => s.id === 'cluster.sites-latency')!;
    expect(latency.commands).toMatch(/^ping -c 100 -i 0\.2 \S+ +# on pve1, to pve3 in room B/);
    expect(steps.find((s) => s.id === 'storage.metro-arrays')!.detail).toContain(
      'pve1, pve2 the array in room A, pve3, pve4 the one in room B',
    );
    expect(steps.find((s) => s.id === 'cluster.qdevice')!.detail).toContain('third room');
    const one = generateChecklist(cleanConfig());
    expect(one.some((s) => s.id === 'cluster.sites-latency')).toBe(false);
  });

  it('names the sites where the plan says which site', () => {
    const raw = structuredClone(cleanConfig()) as { rooms: Record<string, unknown> };
    delete raw.rooms.names;
    expect(ProjectConfigSchema.parse(raw).rooms.names).toEqual(['', '', '', '']);

    const c = sites(3, 2, { storage: { sanMirror: { mode: 'single' } } });
    c.rooms.names = ['RZ Nord', ' ', '', ''];
    expect(siteName(c, 0)).toBe('RZ Nord');
    expect(siteName(c, 1)).toBe('B');
    expect(hit(c, 'quorum.site-loss')!.title).toBe('Losing room RZ Nord stops the cluster');
    expect(hit(c, 'storage.sites-single-array')!.detail).toContain('room RZ Nord in this plan');
    expect(failureOptions(c, planNetwork(c)).map((o) => o.label)).toContain('Room RZ Nord fails');
    const effects = siteDown(c, 0)
      .effects.map((e) => e.text)
      .join(' ');
    expect(effects).toContain('Room RZ Nord is down');
    expect(effects).toContain('stands in room RZ Nord');
    const t = buildTopology(c, undefined, 'en', { width: 1000 });
    expect(t.rooms.find((r) => r.id === 'room-a')!.label).toBe('Room RZ Nord · 3 servers');
    const latency = generateChecklist(c).find((x) => x.id === 'cluster.sites-latency')!;
    expect(latency.commands).toContain('in room B');
  });

  it('accepts only plain text as a site name', () => {
    const c = cleanConfig();
    const bad = structuredClone(c);
    bad.rooms.names = ['RZ; rm -rf', '', '', ''];
    expect(ProjectConfigSchema.safeParse(bad).success).toBe(false);
    bad.rooms.names = ['Gebäude 2 (Süd)', 'x'.repeat(25), '', ''];
    expect(ProjectConfigSchema.safeParse(bad).success).toBe(false);
    bad.rooms.names = ['Gebäude 2 (Süd)', 'DC-South/R1', 'Technik', 'Außenstelle'];
    expect(ProjectConfigSchema.safeParse(bad).success).toBe(true);
  });

  it('flags SAS on two sites, for the main SAN and for extra SANs', () => {
    const c = sites(2, 2, {
      storage: { sharedBlockProtocol: 'sas', sanMirror: { mode: 'single' } },
    });
    const h = hit(c, 'storage.sites-sas')!;
    expect(h.severity).toBe('critical');
    expect(h.detail).toContain('cannot reach the SAN in room A');
    expect(hit(c, 'storage.sites-single-array')).toBeUndefined();

    const fc = sites(2, 2, {
      storage: {
        extra: [
          {
            id: 'san-archive',
            kind: 'shared-block',
            fileProtocol: 'nfs',
            blockProtocol: 'sas',
            sanPortSpeed: '12G',
            multipathPaths: 2,
            content: ['images'],
            room: 'a',
            addresses: [],
          },
        ],
      },
    });
    expect(hit(fc, 'storage.sites-sas')!.detail).toContain('san-archive');
    expect(hit(sites(2, 2), 'storage.sites-sas')).toBeUndefined();
    const one = cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'sas' } });
    expect(hit(one, 'storage.sites-sas')).toBeUndefined();
  });

  it('2 + 1 survives either site with a QDevice, which then holds two votes', () => {
    const plain = sites(2, 1);
    expect(hit(plain, 'quorum.site-loss')!.detail).toContain(
      'one vote less than there are servers',
    );
    const c = sites(2, 1, { cluster: { qdevice: 'available', qdeviceAddress: '192.0.2.9' } });
    expect(hit(c, 'quorum.site-loss')).toBeUndefined();
    expect(hit(c, 'quorum.qdevice-odd')).toBeUndefined();
    for (const site of [0, 1] as const) expect(siteDown(c, site).verdict).not.toBe('outage');
    const guide = qdeviceGuide(c);
    expect(guide.applicability).toBe('recommended');
    expect(guide.votes).toEqual({ nodes: 3, total: 5, quorum: 3 });
    expect(JSON.stringify(guide)).toContain('pvecm qdevice setup 192.0.2.9 --force');
    const setup = generateChecklist(c).find((x) => x.id === 'cluster.qdevice')!;
    expect(setup.commands).toContain('pvecm qdevice setup 192.0.2.9 --force');
  });
});

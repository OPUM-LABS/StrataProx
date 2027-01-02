// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import type { ProjectConfig, SanProtocol } from '../src/model/schema.ts';
import { cleanConfig, splitRooms } from './helpers.ts';

const NOW = '2026-12-18T10:00:00Z';
const san = (sharedBlockProtocol: SanProtocol, metro = false, nodeCount = 4) =>
  cleanConfig({
    cluster: { deployment: 'cluster', nodeCount, haRequired: true, qdevice: 'available' },
    storage: {
      primary: 'shared-block',
      sharedBlockProtocol,
      multipathPaths: 2,
      sanMirror: { mode: metro ? 'metro' : 'single', vendor: 'huawei-hypermetro', witness: true },
    },
  });
const plan = (before: ProjectConfig, target: ProjectConfig) =>
  buildChangePlan(target, { name: 'test', startedAt: NOW, before }).change;
const ids = (before: ProjectConfig, target: ProjectConfig) => plan(before, target).map((s) => s.id);

describe('the enterprise SAN on a running cluster (v1.12 item 6)', () => {
  it('adds a mirror pair: arrays first, then the paths one server at a time, then ALUA', () => {
    const steps = plan(san('iscsi'), san('iscsi', true));
    expect(steps.map((s) => s.id).filter((id) => id.startsWith('change.mirror'))).toEqual([
      'change.mirror.arrays',
      'change.mirror.paths',
      'change.mirror.prefer',
    ]);
    const paths = steps.find((s) => s.id === 'change.mirror.paths')!.commands!;
    expect(paths.match(/^# on pve\d, one server at a time:$/gm)).toHaveLength(4);
    expect(paths).toContain('iscsiadm -m node -p <ARRAY-B-PORTAL-IP> --login');
    expect(paths).toContain('# 4 paths per LUN: 2 to each array');
    expect(steps.find((s) => s.id === 'change.mirror.prefer')!.commands).toContain('prio alua');
    // The guests stay on the same LUN: no storage set up, no guests moved.
    expect(
      steps.some((s) => s.id.startsWith('change.shared.') || s.id.startsWith('change.moves.')),
    ).toBe(false);
  });

  it('adds NVMe paths through discovery entries and checks ANA', () => {
    const steps = plan(san('nvme-tcp'), san('nvme-tcp', true));
    const paths = steps.find((s) => s.id === 'change.mirror.paths')!.commands!;
    expect(paths).toContain('-t tcp -a <ARRAY-B-PORTAL-IP-2> -s 8009');
    expect(steps.some((s) => s.id === 'change.mirror.prefer' && /ANA/.test(s.title))).toBe(true);
  });

  it('removes a pair: I/O to array A, paths to B gone, then the split', () => {
    const steps = plan(san('fc', true), san('fc'));
    expect(steps.map((s) => s.id).filter((id) => id.startsWith('change.mirror'))).toEqual([
      'change.mirror.prefer-a',
      'change.mirror.unpaths',
      'change.mirror.split',
    ]);
    const un = steps.find((s) => s.id === 'change.mirror.unpaths')!.commands!;
    expect(un).toContain('echo 1 > /sys/block/<sdX>/device/delete');
    expect(un).toContain('rm /etc/multipath/conf.d/metro.conf');
  });

  it('sets up a new protocol as a pair with its pairing and ALUA steps', () => {
    const list = ids(san('iscsi'), san('fc', true));
    expect(list).toEqual(
      expect.arrayContaining(['change.shared.metro-arrays', 'change.shared.metro-alua']),
    );
    expect(list.some((id) => id.startsWith('change.mirror.'))).toBe(false);
  });

  it('switches the NVMe transport, or SCSI to NVMe, as a storage move', () => {
    for (const [from, to] of [
      ['nvme-tcp', 'nvme-roce'],
      ['iscsi', 'nvme-fc'],
    ] as const) {
      const list = ids(san(from), san(to));
      expect(list).toContain('change.shared.nvme-connect');
      expect(list).toContain('change.moves.guest');
      expect(list).toContain('change.retire');
    }
  });

  it('splits a cluster onto two sites: latency, servers moved one at a time, preference', () => {
    const before = san('fc', true);
    const target = structuredClone(before);
    target.rooms = { ...target.rooms, ...splitRooms(2, 2) };
    expect(diffProjects(before, target).items).toContainEqual({
      kind: 'sites',
      split: true,
      moves: [
        { host: 'pve3', index: 3, to: 1 },
        { host: 'pve4', index: 4, to: 1 },
      ],
    });
    const steps = plan(before, target);
    const list = steps.map((s) => s.id).filter((id) => id.startsWith('change.sites'));
    expect(list).toEqual([
      // Nothing stood in room B yet: only the first one there can tell how far it is.
      'change.sites.move.pve3',
      'change.sites.latency',
      'change.sites.move.pve4',
      'change.sites.prefer',
    ]);
    const move = steps.find((s) => s.id === 'change.sites.move.pve3')!.commands!;
    expect(move).toContain('ha-manager crm-command node-maintenance enable pve3');
    expect(move).toContain('pvecm status');
    // From one that stays to the one that moved, never to itself.
    const latency = steps.find((s) => s.id === 'change.sites.latency')!.commands!;
    expect(latency).toMatch(/ping .*# on pve1, to pve3 in room B/);
  });

  it('moves only the servers whose site changes', () => {
    const before = san('fc', true);
    before.rooms = { ...before.rooms, ...splitRooms(2, 2) };
    const target = structuredClone(before);
    target.rooms.servers[2] = 'a';
    expect(ids(before, target).filter((id) => id.startsWith('change.sites.move'))).toEqual([
      'change.sites.move.pve3',
    ]);
  });
});

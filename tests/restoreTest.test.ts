// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import {
  candidates,
  isVolume,
  removeCommands,
  restoreCommands,
  roomiest,
  targetStorages,
  testedCount,
  testId,
  volumeOf,
} from '../src/engine/restoreTest.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { RestoreTests } from '../src/model/schema.ts';
import type { LiveGuest } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';

const project = () => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const AT = Date.parse('2026-12-18T01:00:05Z') / 1000;
const kept = (id: number) => ({
  ...{ id, count: 3, newest: AT, verified: null, lastGood: null, damaged: 0 },
});
const done = (guest: number, day: string, result: 'ok' | 'problem' = 'ok') => ({
  ...{ guest, name: 'x', day, result, minutes: null },
});

describe('which guest is tested next', () => {
  const ids = (tests?: RestoreTests, stored?: number[]) => {
    const p = project();
    if (stored)
      p.servers['1']!.stored = [{ storage: 'pbs1', type: 'pbs', guests: stored.map(kept) }];
    return candidates(p.config, p.servers, tests).map((c) => c.guest.id);
  };

  it('is one with a backup: what failed, what was never tested, then the longest ago', () => {
    expect(ids(undefined, [100, 101, 200]).sort()).toEqual([100, 101, 200]);
    expect(ids(undefined, [101])).toEqual([101]);
    expect(ids(undefined, [])).toEqual([]);
    const tests = { done: [done(100, '2026-11-01'), done(200, '2026-10-01')] };
    expect(ids(tests, [100, 101, 200])).toEqual([101, 200, 100]);
    const failed = { done: [done(100, '2026-12-01', 'problem'), done(200, '2026-10-01')] };
    expect(ids(failed, [100, 101, 200])).toEqual([100, 101, 200]);
  });

  it('counts by the last test of each', () => {
    const p = project();
    p.servers['1']!.stored = [{ storage: 'pbs1', type: 'pbs', guests: [100, 101].map(kept) }];
    const tests = { done: [done(100, '2026-10-01', 'problem'), done(100, '2026-11-01')] };
    expect(testedCount(candidates(p.config, p.servers, tests))).toBe(1);
  });
});

describe('the copy', () => {
  it('has a number that nobody has, not even in the plan', () => {
    const p = project();
    // The cluster has a template with the number 9000.
    expect(testId(p.config, p.servers, p.guests)).toBe(9001);
    for (const f of Object.values(p.servers)) f.templates = [];
    expect(testId(p.config, p.servers, p.guests)).toBe(9000);
    const planned = [...p.guests, { ...p.guests[0]!, id: 9000 }];
    p.servers['1']!.templates = [
      { id: 9001, name: 'debian', node: 'pve1', cloudInit: true, disk: 'scsi0', sizeGb: 3 },
    ];
    expect(testId(p.config, p.servers, planned)).toBe(9002);
  });

  it('comes from the newest backup, whose name a backup server derives from its time', () => {
    const guest = { id: 100, type: 'vm' } as LiveGuest;
    const c = { guest, newest: AT, storage: 'pbs1', type: 'pbs' };
    expect(volumeOf(c)).toBe('pbs1:backup/vm/100/2026-12-18T01:00:05Z');
    expect(volumeOf({ ...c, guest: { ...guest, type: 'container' } })).toContain('backup/ct/100/');
    expect(volumeOf({ ...c, type: 'dir' })).toBe('');
    expect(isVolume(volumeOf(c))).toBe(true);
    expect(isVolume('local:backup/vzdump-qemu-100-2026_12_18-01_00_05.vma.zst')).toBe(true);
    for (const bad of [
      '',
      "x:backup/a'; reboot; '",
      'x:backup/$(id)',
      'local:iso/x.iso',
      'a:backup/b c',
    ])
      expect(isVolume(bad)).toBe(false);
  });

  it('goes to the server with the most room, onto a storage of the plan', () => {
    const p = project();
    p.servers['1']!.memGib = 64;
    p.servers['2']!.memGib = 256;
    p.servers['3']!.memGib = 64;
    expect(roomiest(p.config, p.servers, 8)).toMatchObject({ host: 'pve2', fits: true });
    expect(roomiest(p.config, p.servers, 999).fits).toBe(false);
    const g = p.servers['1']!.guests.list!.find((x) => x.id === 100)!;
    expect(targetStorages(p.config, p.guests, g).length).toBeGreaterThan(0);
  });
});

describe('the commands', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  /** Runs them with a stand-in for Proxmox VE that writes down what it is told. */
  const run = (commands: string, config: string) => {
    dir = mkdtempSync(join(tmpdir(), 'spx-restore-'));
    writeFileSync(join(dir, 'config'), config);
    for (const tool of ['qm', 'pct']) {
      writeFileSync(
        join(dir, tool),
        `#!/bin/bash\nif [ "$1" = config ]; then cat "${dir}/config"; else printf '%s|' ${tool} "$@" >> "${dir}/log"; echo >> "${dir}/log"; fi\n`,
      );
      chmodSync(join(dir, tool), 0o755);
    }
    writeFileSync(join(dir, 'log'), '');
    try {
      execFileSync('bash', ['-c', commands], {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      });
    } catch {
      // A grep that finds nothing: nothing else may have happened then.
    }
    return readFileSync(join(dir, 'log'), 'utf8').trim().split('\n').filter(Boolean);
  };
  const vm = { guest: 100, type: 'vm' as const, id: 9000, volume: 'pbs1:backup/vm/100/x', storage: 'ceph' }; // prettier-ignore

  it('pull every cable of a VM and take the hardware of the server away', () => {
    const log = run(
      restoreCommands(vm).isolate,
      `agent: 1
hostpci0: 0000:41:00.0,pcie=1
name: erp
net0: virtio=BC:24:11:00:00:01,bridge=vmbr0,firewall=1,tag=100
net11: virtio=BC:24:11:00:00:02,bridge=vmbr1,link_down=0
scsi0: ceph:vm-9000-disk-0,size=32G
usb0: host=1-2
`,
    );
    expect(log).toEqual([
      'qm|set|9000|--net0|virtio=BC:24:11:00:00:01,bridge=vmbr0,firewall=1,tag=100,link_down=1|',
      'qm|set|9000|--net11|virtio=BC:24:11:00:00:02,bridge=vmbr1,link_down=1|',
      'qm|set|9000|--delete|hostpci0|',
      'qm|set|9000|--delete|usb0|',
      'qm|set|9000|--onboot|0|--name|restore-test-100|',
    ]);
  });

  it('take the folders of the server from a container, but not its own disks', () => {
    const log = run(
      restoreCommands({ ...vm, type: 'container' }).isolate,
      `arch: amd64
dev0: /dev/dri/renderD128
hostname: dns
mp0: /tank/media,mp=/media
mp1: ceph:vm-9000-disk-1,mp=/data,size=8G
net0: name=eth0,bridge=vmbr0,hwaddr=BC:24:11:00:00:03,ip=192.0.2.5/24,type=veth
rootfs: ceph:vm-9000-disk-0,size=8G
`,
    );
    expect(log).toEqual([
      'pct|set|9000|--net0|name=eth0,bridge=vmbr0,hwaddr=BC:24:11:00:00:03,ip=192.0.2.5/24,type=veth,link_down=1|',
      'pct|set|9000|--delete|dev0|',
      'pct|set|9000|--delete|mp0|',
      'pct|set|9000|--onboot|0|--hostname|restore-test-100|',
    ]);
  });

  it('delete only what bears the name of the test', () => {
    expect(run(removeCommands(vm), 'name: restore-test-100\n')).toEqual([
      'qm|stop|9000|',
      'qm|destroy|9000|--purge|1|',
    ]);
    expect(run(removeCommands(vm), 'name: erp\n')).toEqual([]);
  });
});

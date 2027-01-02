// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { zfsAdvice } from '../src/engine/zfsAdvice.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const make = (patch: (c: ProjectConfig) => void = () => {}) => {
  const c = createDefaultConfig(new Date('2026-12-20T12:00:00Z'));
  c.storage.primary = 'zfs-replication';
  c.storage.zfs.place = 'own';
  patch(c);
  return c;
};
const verdicts = (c: ProjectConfig) =>
  Object.fromEntries(zfsAdvice(c).map((a) => [a.part, a.verdict]));

describe('ZFS cache advice (v1.39)', () => {
  it('is there only with guests on ZFS', () => {
    const c = make((x) => {
      x.storage.primary = 'ceph';
      x.storage.bootDisk = 'zfs-mirror';
    });
    expect(zfsAdvice(c)).toEqual([]);
  });

  it('needs no extra devices on SSDs, and names a SLOG for consumer ones', () => {
    expect(verdicts(make())).toEqual({ ram: 'open', slog: 'no', special: 'no', l2arc: 'no' });
    expect(verdicts(make((x) => (x.storage.dataSsd = 'consumer'))).slog).toBe('maybe');
  });

  it('has commands on hard disks, with mirrors where a loss hurts', () => {
    const c = make((x) => (x.storage.zfs.media = 'hdd'));
    const of = (part: string) => zfsAdvice(c).find((a) => a.part === part)!;
    expect(of('special').command).toContain('special mirror');
    expect(of('l2arc').command).toContain('cache /dev');
    expect(evaluate(c).findings.find((f) => f.ruleId === 'storage.zfs-hdd')?.severity).toBe('info');
  });

  it('compares the planned RAM with the rule of thumb', () => {
    const c = make((x) => {
      x.cluster.compute.ramPerNodeGb = 64;
      x.storage.zfs = { ...x.storage.zfs, disksPerNode: 4, diskSizeTb: 7.68, layout: 'mirror' };
    });
    const ram = zfsAdvice(c)[0]!;
    expect(ram).toMatchObject({ verdict: 'more', ram: { plannedGb: 6.4, ruleGb: 16 } });
    c.cluster.compute.ramPerNodeGb = 256;
    expect(zfsAdvice(c)[0]!.verdict).toBe('ok');
  });

  it('sets the limit once, and keeps one that is there', () => {
    const run = (ramGb: number, conf: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'arc-'));
      const file = (name: string, text: string) => writeFileSync(join(dir, name), text);
      file('meminfo', `MemTotal:       ${ramGb * 1024 * 1024} kB\n`);
      file('zfs.conf', conf);
      file('arcstats', 'c_max 4 17179869184\n');
      file('zfs_arc_max', '0');
      file('zfs_arc_min', '0');
      const c = make((x) => (x.cluster.compute.ramPerNodeGb = ramGb));
      const script = generateChecklist(c, planNetwork(c), 'en')
        .find((s) => s.id === 'storage.zfs-ram')!
        .commands!.replaceAll('/etc/modprobe.d/', `${dir}/`)
        .replaceAll('/proc/spl/kstat/zfs/', `${dir}/`)
        .replaceAll('/proc/', `${dir}/`)
        .replaceAll('/sys/module/zfs/parameters/', `${dir}/`)
        .replace('update-initramfs', 'true');
      execFileSync('bash', ['-c', script]);
      const out = readFileSync(join(dir, 'zfs.conf'), 'utf8');
      const live = readFileSync(join(dir, 'zfs_arc_max'), 'utf8').trim();
      rmSync(dir, { recursive: true });
      return { out, live };
    };
    expect(run(64, '')).toEqual({
      out: 'options zfs zfs_arc_max=6871947673\n',
      live: '6871947673',
    });
    expect(run(1024, '').out).toBe(
      'options zfs zfs_arc_min=4294967296\noptions zfs zfs_arc_max=17179869184\n',
    );
    const own = 'options zfs zfs_arc_max=123456789\n';
    expect(run(64, own)).toEqual({ out: own, live: '0' });
  });
});

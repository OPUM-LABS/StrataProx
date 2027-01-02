// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { knownDead } from '../src/engine/deadServer.ts';
import { reachedByOthers } from '../src/engine/serverLoss.ts';
import { noRemote } from '../src/engine/report/context.ts';
import { fillBlanks } from '../src/lib/blanks.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { Change } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';
import { fakeCluster } from './clusterFixture.ts';

/** The third server is dead; `carry` of its disks carry something of Ceph, which had `had` there. */
function step(carry: number, had: number) {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = r.project;
  p.config.storage.primary = 'ceph';
  const own = p.servers['3']!;
  const names = Array.from({ length: carry }, (_, i) => `nvme${i}n1`);
  own.disks = names.map((name, i) => ({
    ...own.disks[0]!,
    name,
    serial: `SERIAL${i}`,
    used: true,
  }));
  own.diskUse = [{ kind: 'ceph', name: 'Ceph', storages: [], disks: names }];
  const known = { ...knownDead(p.config, p.servers, 3)!, own, osds: Array.from({ length: had }, (_, i) => i) }; // prettier-ignore
  const change = { name: 'Replace', startedAt: '2026-12-19T09:00:00Z', before: p.config, guests: p.guests, repair: { kind: 'server', node: 3 }, known } as Change; // prettier-ignore
  const plan = buildChangePlan(p.config, change, 'en', p.servers, undefined, p.guests);
  return plan.change.find((s) => /ceph-volume lvm zap/.test(s.commands ?? ''))!;
}

describe('a disk that is erased for Ceph', () => {
  it('is never one of a list that has more than Ceph had there', () => {
    const plain = step(3, 3);
    expect(plain.disks).toEqual(['nvme0n1', 'nvme1n1', 'nvme2n1']);
    expect(plain.commands).not.toContain('LOOK FIRST');
    const odd = step(4, 3);
    expect(odd.disks).toBeUndefined();
    expect(odd.commands).toContain('LOOK FIRST: 4 disks carry something of Ceph');
  });

  it('is erased only when it says itself that it belongs to this cluster', () => {
    const line = step(4, 3)
      .commands!.split('\n')
      .find((l) => l.includes('lvm zap'))!;
    const bin = mkdtempSync(join(tmpdir(), 'spx-zap-'));
    const log = join(bin, 'log');
    const tool = (name: string, code: string) => {
      writeFileSync(join(bin, name), `#!/bin/bash\n${code}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    tool('lsblk', 'echo OTHER');
    tool('ceph-volume', `case "$2" in list) cat ${bin}/$(basename "$3") 2>/dev/null ;; zap) echo "$3" >> ${log} ;; esac`); // prettier-ignore
    writeFileSync(join(bin, 'nvme0n1'), 'cluster fsid   aaaa-1111\n');
    writeFileSync(join(bin, 'nvme1n1'), 'cluster fsid   bbbb-2222\n');
    const run = (disk: string, fsid: string) => {
      tool('ceph', fsid);
      const code = fillBlanks(line, { 'CEPH-DISK': disk });
      return execFileSync('bash', ['-c', code], {
        env: { PATH: `${bin}:/usr/bin:/bin` },
      }).toString();
    };
    expect(run('nvme1n1', 'echo aaaa-1111')).toContain('Left as it is');
    expect(run('nvme2n1', 'echo aaaa-1111')).toContain('Left as it is');
    // Ceph does not answer: then nothing is proven.
    expect(run('nvme0n1', 'exit 1')).toContain('Left as it is');
    expect(existsSync(log)).toBe(false);
    run('nvme0n1', 'echo aaaa-1111');
    expect(readFileSync(log, 'utf8')).toBe('/dev/nvme0n1\n');
  });
});

describe('what is said of a guest whose server is dead', () => {
  it('never calls a storage reachable that each server has for itself', () => {
    const c = cleanConfig({ storage: { primary: 'ceph' } });
    const main = planStorages(c).find((p) => p.main)!;
    const on = (storage: string) => ({ id: 1, storage, diskGb: 8, disks: [] }) as never;
    expect(reachedByOthers(c, on(main.id))).toBe(true);
    expect(reachedByOthers(c, on('local-zfs'))).toBe(false);
    expect(reachedByOthers(c, undefined)).toBe(false);
  });
});

describe('remote maintenance', () => {
  it('is only called missing when somebody has said so', () => {
    const config = cleanConfig();
    config.network.oob.placement = 'none';
    expect(noRemote({ config, open: new Set() })).toBe(true);
    expect(noRemote({ config, open: new Set(['oob'] as const) })).toBe(false);
  });
});

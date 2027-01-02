// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { healthLines } from '../src/engine/changeChecks.ts';
import { strangeDisks } from '../src/engine/realStorage.ts';
import { objections } from '../src/engine/objections.ts';
import { believed } from '../src/lib/changeNext.ts';
import { mergeProjects } from '../src/lib/mergeProjects.ts';
import { doneSteps } from '../src/lib/pausedChange.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fillBlanks } from '../src/lib/blanks.ts';
import { osdSteps } from '../src/lib/missingOsds.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { ChangeSchema, type ProjectData } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const START = '2026-12-31T12:00:00.000Z';
function cluster(change: (s: Raw, i: number) => void = () => undefined): ProjectData {
  let i = 0;
  const r = importCluster(fakeCluster((s: Raw) => change(s, i++)) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
}

/** Runs lines of a plan with stand-ins for the tools; what they were told to do comes back. */
const dir = mkdtempSync(join(tmpdir(), 'spx-lines-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
function run(lines: string, tools: Record<string, string>): string[] {
  const log = join(dir, 'log');
  writeFileSync(log, '');
  for (const [name, body] of Object.entries(tools)) {
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\necho "${name} $*" >> ${log}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  execFileSync('bash', ['-c', `${lines}\ntrue`], { env: { PATH: `${dir}:/usr/bin:/bin` }, stdio: 'pipe' }); // prettier-ignore
  return readFileSync(log, 'utf8').split('\n').filter(Boolean);
}
const line = (commands: string | undefined, part: string) =>
  (commands ?? '').split('\n').filter((l) => l.includes(part)).join('\n'); // prettier-ignore

describe('commands that destroy something', () => {
  const p = cluster();
  p.config.meta.running = true;
  const four = structuredClone(p.config);
  four.cluster.nodeCount = 4;
  const removal = () => {
    const change = ChangeSchema.parse({ name: 'Less', startedAt: START, before: four, guests: p.guests }); // prettier-ignore
    return buildChangePlan(p.config, change, 'en', p.servers, undefined, p.guests).change;
  };

  it('ask Ceph before each disk, also when all lines are pasted at once', () => {
    const step = removal().find((s) => s.id.startsWith('change.remove.ceph.'))!;
    const all = line(step.commands, 'osd destroy').replaceAll('<ID>', '7');
    const ceph = (safe: boolean) => `[ "$2" = safe-to-destroy ] && { ${safe ? 'true' : 'exit 11'}; }`; // prettier-ignore
    expect(run(all, { ceph: ceph(false), pveceph: '' })).toEqual([]);
    expect(run(all, { ceph: ceph(true), pveceph: '' }).filter((l) => l.startsWith('pveceph')).length).toBeGreaterThan(1); // prettier-ignore
  });

  it('leave a pool alone as long as a disk of a guest is on it', () => {
    const before = structuredClone(p.config);
    before.storage.extra = [{ ...newExtraStorage(before, 'local-zfs'), id: 'tank', nodes: [1] }];
    const change = ChangeSchema.parse({ name: 'Less', startedAt: START, before, guests: p.guests });
    const target = { ...before, storage: { ...before.storage, extra: [] } };
    const step = buildChangePlan(target, change, 'en', p.servers, undefined, p.guests).change.find((s) => s.id === 'change.extra.tank.remove')!; // prettier-ignore
    const destroy = line(step.commands, 'zpool destroy');
    expect(run(destroy, { zfs: 'echo tank; echo tank/vm-105-disk-0', zpool: '' })).toEqual(['zfs list -Hro name tank']); // prettier-ignore
    expect(run(destroy, { zfs: 'echo tank; echo tank/old', zpool: '' })).toContain('zpool destroy tank'); // prettier-ignore
  });
});

describe('the Ceph disks of a new server', () => {
  const p = cluster();
  const osds = p.servers['1']!.cephCluster!.osds;
  const planned = osds.filter((o) => o.host === 'pve2').length;
  const f = p.servers['2']!;
  const model = f.disks[0]!;
  const names = Array.from({ length: planned + 1 }, (_, i) => `nvme${i}n1`);
  f.disks = [...names, 'sda'].map((name, i) => ({ ...model, name, used: true, serial: `SN${i}` }));
  f.diskUse = [
    { kind: 'ceph', name: 'Ceph', storages: [], disks: names },
    { kind: 'system', name: 'rpool', storages: [], disks: ['sda'] },
  ];
  const withOsds = (n: number) => {
    const s = structuredClone(p.servers);
    for (const x of Object.values(s)) {
      const mine = x
        .cephCluster!.osds.filter((o) => o.host === 'pve2')
        .slice(0, n)
        .map((o) => ({ ...o, up: true }));
      x.cephCluster!.osds = [...x.cephCluster!.osds.filter((o) => o.host !== 'pve2'), ...mine];
    }
    return s;
  };
  const stepWith = (n: number) => osdSteps({ config: p.config, servers: withOsds(n), guests: p.guests }, Date.parse(START), 'en')[0]!.step; // prettier-ignore

  it('count only those that are still missing, and offer none with one click', () => {
    expect(stepWith(0).disksPlanned).toBe(planned);
    expect(stepWith(planned - 1).disksPlanned).toBe(1);
    expect(stepWith(planned - 1).disks).toBeUndefined();
  });

  it('are wiped only when this Ceph does not use them', () => {
    const wipe = line(fillBlanks(stepWith(planned - 1).commands!, { 'CEPH-DISK': 'nvme0n1' }), 'lvm zap'); // prettier-ignore
    const volume = (fsid: string, osd: string) =>
      `[ "$2" = list ] && printf '      cluster fsid              ${fsid}\\n      osd fsid                  ${osd}\\n      devices                   /dev/nvme0n1\\n'`;
    const ceph = `case "$*" in fsid) echo aaaa-1 ;; "osd dump") echo "osd.7 up   in  weight 1 exists,up live-77" ;; esac`;
    const zapped = (fsid: string, osd: string) => run(wipe, { 'ceph-volume': volume(fsid, osd), ceph, lsblk: 'echo SNX' }).some((l) => l.includes('zap')); // prettier-ignore
    expect(zapped('aaaa-1', 'old-11')).toBe(true);
    expect(zapped('aaaa-1', 'live-77')).toBe(false);
    expect(zapped('bbbb-2', 'old-11')).toBe(false);
  });

  it('are named with the one of another Ceph while none of them runs yet', () => {
    for (const n of [0, planned]) {
      const found = strangeDisks(p.config, Object.values(withOsds(n)))!;
      expect(found.find((x) => x.host === 'pve2' && x.ceph)?.disks, `${n} run`).toHaveLength(planned + 1); // prettier-ignore
    }
    const change = ChangeSchema.parse({ name: 'Replace', startedAt: START, before: p.config, guests: p.guests, repair: { kind: 'server', node: 2 } }); // prettier-ignore
    const plan = buildChangePlan(p.config, change, 'en', p.servers, undefined, p.guests).change;
    const of = (id: string) => plan.find((s) => s.id === id)!;
    expect(of('change.repair.pve2.disks').commands).toContain('belongs to another Ceph');
    const answer = of('change.add.pve2.prepare').files.find((x) => x.name.endsWith('.toml'));
    if (answer) expect(answer.code).toContain('belongs to another Ceph');
  });
});

describe('a flag the plan sets itself', () => {
  it('is no fault while the change is open, and one that was forgotten afterwards', () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) {
      f.live.cephHealth = 'HEALTH_WARN';
      f.cephCluster!.problems = ['norebalance flag(s) set'];
    }
    const state = (planOpen: boolean) => healthLines(p.config, p.servers, 'en', { daily: true, known: planOpen ? { change: {} as never } : {} }).find((l) => /norebalance/.test(l.text))?.state; // prettier-ignore
    expect([state(true), state(false)]).toEqual(['unknown', 'fail']);
  });
});

describe('a read while somebody finishes a change', () => {
  it('is nobody’s edit: both count, without a word', () => {
    const mem = new Map<string, string>();
    const store = createProjectStore({ getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }); // prettier-ignore
    const p = cluster();
    p.config.meta.running = true;
    delete p.asRuns;
    store.getState().loadProject(p);
    store.getState().startChange('RAM');
    const open = pickProjectData(store.getState());
    const read = structuredClone(open);
    for (const f of Object.values(read.servers)) f.collectedAt = '2027-01-01T13:00:00.000Z';
    store.getState().finishChange('Before');
    const r = mergeProjects(open, pickProjectData(store.getState()), read)!;
    expect(r.project.change).toBeUndefined();
    expect(r.project.history).toHaveLength(1);
    expect(r.project.servers['1']!.collectedAt).toBe('2027-01-01T13:00:00.000Z');
    expect(r.clashes).toEqual([]);
    read.config.meta.updatedAt = '2027-01-02T00:00:00.000Z';
    expect(mergeProjects(open, pickProjectData(store.getState()), read)).toBeNull();
  });
});

describe('a server that is still out', () => {
  it('keeps the next one waiting, also when it answers with its new parts', () => {
    const p = cluster();
    const target = structuredClone(p.config);
    const change = ChangeSchema.parse({ name: 'RAM', startedAt: START, before: p.config, guests: p.guests }); // prettier-ignore
    target.cluster.compute.ramPerNodeGb *= 4;
    const plan = buildChangePlan(target, change, 'en', p.servers, undefined, p.guests);
    const mine = plan.change.find((s) => s.maintenance === 2)!;
    const ticks = { [mine.key]: true };
    const against = (out: number) => objections(plan.change, (k) => k === mine.key, change, target, {}, 'en', p.guests, out); // prettier-ignore
    expect(against(0)).toEqual({});
    expect(against(2)[mine.key]).toContain('pve2 is still out');
    expect(believed(ticks, against(2))[mine.key]).toBe(false);
  });
  it('and only looking is no work that somebody has to take back', () => {
    expect(doneSteps({ 'change.repair.pve1.tank.find': true, 'change.repair.pve1.tank.swap': true })).toEqual(['change.repair.pve1.tank.swap']); // prettier-ignore
  });
});

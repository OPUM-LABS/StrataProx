// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { allPass, backupLines, healthLines, provenSteps } from '../src/engine/changeChecks.ts';
import { changeLog, logLines } from '../src/engine/changeLog.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { isDone } from '../src/engine/deploymentPlan.ts';
import { chaptersOf, buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectConfig, type Repair } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster, SERVERS, fakeServer, type Raw } from './clusterFixture.ts';

const START = '2026-12-22T12:00:00Z';
const NOW = Date.parse('2026-12-22T12:30:00Z');
const seconds = (iso: string) => Date.parse(iso) / 1000;
const LAST_NIGHT = { end: seconds('2026-12-22T01:00:00Z'), guest: null, result: 'ok' };

/** A healthy cluster, read a quarter of an hour after the change began. */
const healthy = (s: Raw) => {
  s.collectedAt = '2026-12-22T12:15:00Z';
  s.checks.corosync = 'nodeid:          2:	connected';
  s.storage.cephStatus.quorum_names = ['pve1', 'pve2'];
  for (const n of s.storage.cephOsdTree.nodes)
    if (n.type === 'osd') Object.assign(n, { status: 'up', reweight: 1 });
  s.operations.backups = [LAST_NIGHT];
};
const read = (change: (s: Raw, i: number) => void = () => {}) =>
  Object.fromEntries(
    fakeCluster((s, i) => {
      healthy(s);
      change(s, i);
    }).map((s, i) => [String(i + 1), factsOf(s as never)]),
  ) as Record<string, ServerFacts>;
const imported = () => {
  const r = importCluster(fakeCluster(healthy) as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  return r.project.config;
};
const base = imported();
const texts = (lines: { state: string; text: string }[], state: string) =>
  lines.filter((l) => l.state === state).map((l) => l.text);

describe('the state of the cluster before a change', () => {
  it('finds a healthy cluster with fresh backups', () => {
    expect(texts(healthLines(base, read(), 'en'), 'fail')).toEqual([]);
    expect(allPass(healthLines(base, read(), 'en'))).toBe(true);
    const lines = backupLines(base, read(), NOW, 'en');
    expect(lines.map((l) => l.state)).toEqual(['pass', 'pass', 'pass', 'pass']);
    expect(lines[1]!.text).toBe('pve1: the last backup ended well (12 hours ago).');
  });

  it('names what is wrong', () => {
    const sick = read((s) => {
      s.cluster.status[0].quorate = 0;
      s.cluster.status[3].online = 0;
      s.cluster.ha = 'quorum OK\nservice vm:100 (pve1, error)\nservice vm:101 (pve2, started)';
      s.checks.corosync = 'nodeid:          2:	disconnected';
      s.checks.storageStatus = [{ storage: 'NAS_iso', type: 'nfs', active: 0 }];
      s.storage.cephStatus.health = {
        status: 'HEALTH_WARN',
        checks: { OSD_DOWN: { summary: { message: '1 osds down' } } },
      };
    });
    const bad = texts(healthLines(base, sick, 'en'), 'fail').join('\n');
    for (const part of [
      'not quorate',
      'Offline: pve3',
      'HEALTH_WARN: 1 osds down',
      'vm:100 (pve1, error)',
      'NAS_iso',
    ])
      // prettier-ignore
      expect(bad).toContain(part);
    expect(bad).not.toContain('vm:101');
    // With a server off its links are down as well: said, and not counted as one more fault.
    expect(texts(healthLines(base, sick, 'en'), 'unknown').join()).toContain(
      'Corosync links are down',
    );
    const missing = read();
    delete missing['2'];
    expect(texts(healthLines(base, missing, 'en'), 'unknown')).toEqual(['Not read: pve2']);
  });

  it('expects the failure when something has failed, and leaves the verdict to a person', () => {
    const repair: Repair = { kind: 'server', node: 3 };
    const reads = read((s) => {
      s.cluster.status[3].online = 0;
      s.checks.corosync = 'nodeid:          3:	disconnected';
      s.storage.cephStatus.health.status = 'HEALTH_WARN';
    });
    delete reads['3'];
    const lines = healthLines(base, reads, 'en', { failed: repair });
    expect(texts(lines, 'fail')).toEqual([]);
    expect(texts(lines, 'unknown')[0]).toMatch(/^Ceph reports the failure/);
  });

  it('does not miss a server that has not joined yet, while the change runs', () => {
    const target = structuredClone(base);
    target.cluster.nodeCount = 4;
    const during = { name: 'x', startedAt: START, before: base };
    const moving = read((s) => {
      s.storage.cephStatus.health.status = 'HEALTH_WARN';
    });
    const lines = healthLines(target, moving, 'en', { during });
    expect(texts(lines, 'fail')).toEqual([]);
    expect(texts(lines, 'unknown')).toEqual([expect.stringMatching(/normal while it moves data/)]);
    // Afterwards it has to be there.
    expect(texts(healthLines(target, read(), 'en'), 'fail')).toEqual(['Offline: pve4']);
  });

  it('judges the backups: failed, old, uncovered, not read, or made by Veeam', () => {
    const of = (change: (s: Raw, i: number) => void, config: ProjectConfig = base) =>
      backupLines(config, read(change), NOW, 'en');
    const mixed = of((s, i) => {
      s.operations.backups = [
        [{ ...LAST_NIGHT, result: 'failed' }],
        [{ ...LAST_NIGHT, end: seconds('2026-12-15T01:00:00Z') }],
        undefined,
      ][i];
    });
    expect(mixed.map((l) => l.state)).toEqual(['pass', 'fail', 'unknown', 'unknown']);
    expect(mixed[2]!.text).toContain('7 days ago');
    const uncovered = of((s) => {
      s.cluster.jobs = 'vzdump: a\n\tschedule 22:30\n\tvmid 100\n\tenabled 1\n\tstorage backup1';
    });
    expect(uncovered[0]).toMatchObject({
      ...{ state: 'fail', text: 'No backup job covers: gpu (101), dns (200)', help: 'uncovered' },
    });
    expect(uncovered[0]!.brief).toBeUndefined();
    // A page counts many of them and names them with a click; an email still names them all.
    const facts = read();
    const [guest] = facts['1']!.guests.list!;
    const many = [1, 2, 3, 4].map((id) => ({ ...guest!, id, name: `g${id}`, check: { ...guest!.check!, backup: false } })); // prettier-ignore
    for (const f of Object.values(facts)) f.guests.list = many;
    const [line] = backupLines(base, facts, NOW, 'en');
    expect(line!.text).toBe('No backup job covers: g1 (1), g2 (2), g3 (3), g4 (4)');
    expect(line!.brief).toEqual({
      text: 'No backup job covers 4 guests',
      names: ['g1 (1)', 'g2 (2)', 'g3 (3)', 'g4 (4)'],
    });
    const veeam = { ...base, backup: { ...base.backup, solution: 'veeam' as const } };
    expect(of(() => {}, veeam).map((l) => l.state)).toEqual(['unknown']);
  });
});

/** The change that `edit` makes, with the servers read as they were before it. */
const changed = (edit: (c: ProjectConfig) => void, repair?: Repair) => {
  const target = structuredClone(base);
  edit(target);
  const change = { name: 'x', startedAt: START, before: base, ...(repair ? { repair } : {}) };
  return { target, change, plan: buildChangePlan(target, change, 'en', read()) };
};
const proven = (
  { target, change, plan }: ReturnType<typeof changed>,
  reads: Record<string, ServerFacts>,
  ticks: Record<string, boolean> = {},
  now = NOW,
) => provenSteps(plan, change, target, reads, (s) => isDone(ticks, s.key), now, 'en');

describe('steps a read shows as done', () => {
  const add = changed((c) => {
    c.cluster.nodeCount = 4;
  });

  it('ticks the checks before the change, from a fresh read only', () => {
    expect(proven(add, read())).toEqual(['change.before.backup', 'change.before.health']);
    expect(proven(add, read(), {}, NOW + 2 * 3_600_000)).toEqual([]);
    const old = read((s) => {
      s.collectedAt = '2026-12-22T11:00:00Z';
    });
    expect(proven(add, old)).toEqual([]);
    const sick = read((s) => {
      s.storage.cephStatus.health.status = 'HEALTH_WARN';
    });
    expect(proven(add, sick)).toEqual(['change.before.backup']);
  });

  it('ticks a new server once it is in the cluster, and its disks once they are in Ceph', () => {
    const four = [...SERVERS, { host: 'pve4', ip: '192.168.10.14', id: 14 }];
    const grown = (osds: boolean) =>
      Object.fromEntries(
        four.map((x, i) => {
          const s = fakeServer(x, four);
          s.storage.cephOsdTree.nodes[0].children = [-2, -3, -4, -5];
          healthy(s);
          if (!osds)
            for (const n of s.storage.cephOsdTree.nodes)
              if (n.type === 'osd' && n.id >= 9) n.status = 'down';
          return [String(i + 1), factsOf(s as never)];
        }),
      );
    // Begun, so what was checked before it no longer counts.
    const ticks = { 'change.update.security.firewall': true };
    expect(proven(add, grown(false), ticks)).toEqual([
      'change.add.pve4.prepare',
      'change.add.pve4',
    ]);
    const all = proven(add, grown(true), ticks);
    expect(all).toContain('change.ceph.pve4');
    expect(all).toContain('change.after.health');
    expect(proven(add, read(), ticks)).toEqual([]);
  });

  it('ticks a server that left only when its guests, disks and membership are gone', () => {
    const before = structuredClone(base);
    before.cluster.nodeCount = 4;
    const target = structuredClone(base);
    const change = { name: 'x', startedAt: START, before };
    const plan = buildChangePlan(target, change, 'en', {});
    const run = (reads: Record<string, ServerFacts>) =>
      provenSteps(plan, change, target, reads, () => false, NOW, 'en').filter((k) => k.startsWith('change.remove')); // prettier-ignore
    expect(run(read())).toEqual([
      'change.remove.pve4.guests',
      'change.remove.ceph.pve4',
      'change.remove.pve4',
    ]);
    const still = read((s) => {
      s.guests.push({ vmid: 300, type: 'qemu', name: 'late', node: 'pve4', status: 'stopped' });
      s.cluster.status.push({ type: 'node', name: 'pve4', ip: '192.168.10.14', online: 1 });
    });
    expect(run(still)).toEqual(['change.remove.ceph.pve4']);
  });

  it('ticks new RAM per server', () => {
    const more = changed((c) => {
      const { compute } = c.cluster;
      compute.ramPerNodeGb = compute.ramPerNodeGb * 2;
    });
    const hosts = more.plan.change.map((s) => s.id);
    expect(hosts).toContain('change.hardware.pve1');
    const reads = read();
    reads['2'] = { ...reads['2']!, memGib: more.target.cluster.compute.ramPerNodeGb * 0.98 };
    expect(proven(more, reads).filter((k) => k.includes('hardware'))).toEqual([
      'change.hardware.pve2',
    ]);
  });
});

describe('real names in the steps', () => {
  const commands = (p: ReturnType<typeof changed>['plan'], id: string) =>
    p.change.find((s) => s.id === id)!.commands!;

  it('moves the guests of a leaving server one by one, to where there is room', () => {
    const before = structuredClone(base);
    before.storage.ceph.replicas = 2;
    const target = structuredClone(before);
    target.cluster.nodeCount = 2;
    const reads = read((s) => {
      s.guests.push(
        { vmid: 301, type: 'qemu', name: 'mail', node: 'pve3', status: 'running', maxmem: 2 ** 34 },
        { vmid: 302, type: 'qemu', name: 'old', node: 'pve3', status: 'stopped', maxmem: 2 ** 30 },
        { vmid: 9001, type: 'qemu', name: 'base', node: 'pve3', status: 'stopped', template: 1 },
      );
      s.cluster.haResources = 'vm: 100';
    });
    const plan = buildChangePlan(target, { name: 'x', startedAt: START, before }, 'en', reads);
    const guests = commands(plan, 'change.remove.pve3.guests');
    // pve1 has 8 GB of guests, pve2 16.
    expect(guests).toContain('qm migrate 301 pve1 --online   # mail');
    expect(guests).toMatch(/pct migrate 200 pve2 --restart {3}# dns, a container/);
    expect(guests).toMatch(/qm migrate 302 pve\d {3}# old, switched off/);
    expect(guests).toMatch(/qm migrate 9001 pve\d {3}# base, a template/);
    expect(guests).not.toContain('<VMID>');
    const ceph = commands(plan, 'change.remove.ceph.pve3');
    expect(ceph).toContain('ceph osd out 6 7 8 ');
    expect(ceph).toContain(
      'for i in 6 7 8; do ceph osd safe-to-destroy $i && pveceph stop --service osd.$i',
    );
    // Read, and pve3 runs no monitor.
    expect(ceph).not.toContain('mon destroy');
    expect(plan.namesFrom).toBe('2026-12-22T12:15:00Z');
  });

  it('keeps the placeholders for servers that were not read', () => {
    const { target, change } = changed((c) => {
      c.cluster.nodeCount = 4;
    });
    const plan = buildChangePlan(target, change);
    expect(plan.namesFrom).toBe('');
    expect(commands(plan, 'change.ceph.pve4')).toContain('/dev/<disk>');
  });

  it('names the failed disk only when it is certain which one', () => {
    const repair: Repair = { kind: 'osd', node: 2 };
    const change = { name: 'x', startedAt: START, before: base, repair };
    const down = (ids: number[]) =>
      buildChangePlan(
        base,
        change,
        'en',
        read((s) => {
          for (const n of s.storage.cephOsdTree.nodes) if (ids.includes(n.id)) n.status = 'down';
        }),
      )
        .change.map((x) => x.commands)
        .join('\n');
    expect(down([4])).toContain('pveceph osd destroy 4 --cleanup');
    expect(down([3, 4])).toContain('pveceph osd destroy <ID> --cleanup');
    expect(down([])).toContain('ceph osd out <ID>');
  });

  it('names the new Ceph disks when exactly as many fit', () => {
    const { target, change } = changed((c) => {
      c.cluster.nodeCount = 4;
    });
    const facts = read()['1']!;
    const { osdSizeTb, media, osdsPerNode } = target.storage.ceph;
    const disk = (name: string) => ({
      ...{ name, sizeBytes: osdSizeTb * 1e12, rotational: media === 'hdd', transport: 'nvme' },
      ...{ model: 'X9', serial: `S-${name}`, used: false },
    });
    const free = Array.from({ length: osdsPerNode }, (_, i) => disk(`nvme${i}n1`));
    const of = (disks: ServerFacts['disks']) =>
      commands(
        buildChangePlan(target, change, 'en', { '4': { ...facts, host: 'pve4', disks } }),
        'change.ceph.pve4',
      );
    expect(of(free)).toMatch(/pveceph osd create \/dev\/nvme0n1.* X9, S-nvme0n1: compare/);
    // One more that fits: which one is meant is not certain.
    expect(of([...free, disk('nvme9n1')])).toContain('/dev/<disk>');
    expect(of(free.map((d) => ({ ...d, used: true })))).toContain('/dev/<disk>');
  });

  it('starts the guests of a dead server elsewhere, but not one that needs its card', () => {
    const { plan } = changed(() => {}, { kind: 'server', node: 2 });
    const guests = commands(plan, 'change.repair.pve2.guests');
    expect(guests).toContain('mv /etc/pve/nodes/pve2/qemu-server/101.conf');
    expect(guests).toMatch(/# gpu \(101\) used hardware of the dead server/);
    expect(guests).not.toContain('qm start 101');
  });
});

describe('the history of changes', () => {
  function memory() {
    const data: Record<string, string> = {};
    return {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      removeItem: (k: string) => void delete data[k],
    };
  }

  it('keeps what a change did, with a note, and puts it into the technical documents', () => {
    const store = createProjectStore(memory(), () => new Date('2026-12-22T15:00:00Z'));
    const s = () => store.getState();
    s().loadProject({ ...pickProjectData(s()), config: structuredClone(base) });
    s().startChange('Add pve4');
    s().updateCluster({ nodeCount: 4 });
    const before = s().finishChange('before', 2)!;
    expect(before.history).toBeUndefined();
    expect(s().history).toHaveLength(1);
    expect(s().history![0]).toMatchObject({ added: ['pve4'], removed: [], open: 2, areas: [] });
    s().setHistoryNote(0, 'Ticket 42');
    expect(ProjectDataSchema.safeParse(JSON.parse(JSON.stringify(s()))).success).toBe(true);
    s().updateReport({ level: 'design' });
    const text = reportMarkdown(buildReport(pickProjectData(s()), { locale: 'en' }).report);
    expect(text).toMatch(
      /\| \*\*Add pve4\*\* \| Added: pve4\. 2 steps were not ticked\. Ticket 42/,
    );
    expect(chaptersOf('overview')).not.toContain('history');
    // Without any there is no such chapter.
    const none = buildReport({ ...pickProjectData(s()), history: [] }, { locale: 'en' });
    expect(none.available).not.toContain('history');
    s().resetProject();
    expect(s().history).toBeUndefined();
  });

  it('says what was replaced, upgraded and changed', () => {
    const before = structuredClone(base);
    before.meta.pveVersion = 8;
    const target = structuredClone(base);
    target.security.admins = ['carol'];
    const entry = changeLog(
      target,
      { name: 'x', startedAt: START, before, repair: { kind: 'osd', node: 2 } },
      START,
      0,
    );
    expect(logLines(entry, 'en')).toEqual([
      'Ceph disk replaced on pve2',
      'Proxmox VE 8 → 9',
      'Changed: settings',
    ]);
  });
});

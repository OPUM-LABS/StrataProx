// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bareFacts } from '../src/engine/bareServers.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { chosenPath } from '../src/lib/deployGuide.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { projectStore } from '../src/store/projectStore.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import {
  coverCommand,
  coverWay,
  OWN_JOB,
  uncoveredGuests,
  withCovered,
} from '../src/engine/coverGuests.ts';
import type { DaySummary } from '../src/engine/readHistory.ts';
import { roundScript } from '../src/engine/roundScript.ts';
import type { CheckLine } from '../src/engine/verifyServers.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { dayBefore, mattersThen, withFresh } from '../src/lib/sinceThen.ts';
import { fakeCluster } from './clusterFixture.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { roundSandbox } from './roundSandbox.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { boughtCables } from '../src/engine/orderCables.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { BackupJob, ProjectData } from '../src/model/schema.ts';
import { createDefaultProject } from '../src/model/defaults.ts';

/** What the testers of the eighth round found, the points that were left (2026-12-29). */

const base = (): ProjectData => {
  const p = createDefaultProject();
  p.config.network.switch.redundantSwitches = true;
  p.config.switchFaces = {
    faces: {
      '0': {
        groups: [
          { count: 48, speed: '1G', name: '' },
          { count: 4, speed: '10G', name: 'sfp' },
        ],
      },
      '1': {
        groups: [
          { count: 48, speed: '1G', name: '' },
          { count: 4, speed: '10G', name: 'sfp' },
        ],
      },
    },
  };
  p.config.racks = { use: 'existing' };
  p.config.power.ups = 'one';
  return p;
};
const changed = (edit: (c: ProjectData['config']) => void, locale: 'en' | 'de' = 'en') => {
  const [before, after] = [base(), base()];
  edit(after.config);
  return whatChanged(before, after, MESSAGES[locale]);
};
const line = (list: ReturnType<typeof changed>) =>
  list.map((c) => `${c.label}: ${c.from} → ${c.to}`);

describe('what changed, device by device', () => {
  it('gives the speeds of the ports of a switch', () => {
    const list = changed((c) => {
      c.switchFaces!.faces['1']!.speeds = { 1: '2.5G', 2: '2.5G' };
    });
    expect(line(list)).toContain('Switch B: ports: 48 × 1 GbE RJ45, 4 × 10 GbE SFP+ → 46 × 1 GbE RJ45, 2 × 2.5 GbE RJ45, 4 × 10 GbE SFP+'); // prettier-ignore
    expect(list.every((c) => c.field)).toBe(true);
  });

  it('says which ports when their numbers stay the same', () => {
    const before = base();
    before.config.switchFaces!.faces['0']!.speeds = { 1: '2.5G' };
    const after = base();
    after.config.switchFaces!.faces['0']!.speeds = { 9: '2.5G' };
    const row = whatChanged(before, after, MESSAGES.en).find((c) => c.label === 'Switch A: ports')!;
    expect(row.from).toContain('2.5 GbE: 1');
    expect(row.to).toContain('2.5 GbE: 9');
  });

  it('names a device that was plugged in, and many as one line', () => {
    const own = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `port.${i + 1}`, on: '0' as const, name: `ap-${i + 1}`, note: '' })); // prettier-ignore
    const one = line(changed((c) => void (c.switchFaces!.own = own(1))));
    expect(one.some((l) => /^ap-1: {2}→ Switch A, port \d+$/.test(l))).toBe(true);
    const many = line(changed((c) => void (c.switchFaces!.own = own(20))));
    expect(many).toContain('Your own devices:  → 20 changed');
  });

  it('gives the place in the rack, the UPS, the name and the room', () => {
    const list = line(
      changed((c) => {
        c.racks = { use: 'existing', place: { 'server-1': { rack: 0, at: 30 } } };
        c.power.rooms = { a: { units: [{ va: 5000, address: '192.0.2.9' }] } };
        c.network.naming.devices = { 'switch-0': 'core-1' };
      }),
    ).join('\n');
    expect(list).toMatch(/pve\d*.*: Rack 1, units? [\d–]+ → Rack 1, units? 30/);
    expect(list).toMatch(/UPS: 15 min → 5.?000 VA, 15 min, 192\.0\.2\.9/);
    expect(list).toContain('Switch A: Switch A → core-1');
    const rooms = line(changed((c) => void (c.rooms.switches = ['a', 'b'])));
    expect(rooms).toContain('Switch B: room: Room A → Room B');
  });

  it('says how many UPSs and switches there are, and leaves nothing out', () => {
    expect(line(changed((c) => void (c.power.ups = 'two')))).toContain('UPS: 1 → 2');
    expect(line(changed((c) => void (c.network.switch.more = 1))).join()).toContain('Switch A, Switch B, Switch C → Switch A, Switch B, Switch C, Switch D'); // prettier-ignore
    // Nothing that looks different: the setting itself is still named.
    const quiet = changed((c) => void (c.racks = { use: 'new' }));
    expect(quiet.map((c) => c.label)).toContain('Racks');
    expect(line(changed((c) => void (c.power.ups = 'two'), 'de'))).toContain('USV: 1 → 2');
  });
});

describe('the order list', () => {
  const nas = (speeds: Record<string, '1G' | '2.5G'> | undefined, chosen?: '10G') => {
    const p = base();
    const { config } = p;
    config.storage.primary = 'shared-file';
    config.network.nicGroups = [{ count: 4, speed: '10G' }];
    config.switchFaces = {
      faces: Object.fromEntries(
        ['0', '1'].map((id) => [id, { groups: [{ count: 24, speed: '10G', name: '' }], ...(speeds && { speeds }) }]), // prettier-ignore
      ),
    };
    const key = cableRuns(config, planNetwork(config)).find((r) => r.device === 'nas')!.key!;
    if (chosen) config.order = { cables: { [key]: { speed: chosen } } } as never;
    for (const face of Object.values(config.switchFaces.faces)) face.place = { [`${key}/1`]: 24, [`${key}/2`]: 24 }; // prettier-ignore
    return boughtCables(config, planNetwork(config)).filter((r) => r.device === 'nas');
  };

  it('buys the cable for the port a device is in, unless somebody chose the speed', () => {
    expect(nas(undefined).every((r) => r.speed === '10G' && !r.port)).toBe(true);
    const slow = nas({ 24: '1G' });
    expect(slow.map((r) => [r.speed, r.cable.kind, r.port])).toEqual([['1G', 'copper', true]]);
    expect(slow[0]!.count).toBe(nas(undefined)[0]!.count);
    expect(nas({ 24: '1G' }, '10G').every((r) => r.speed === '10G')).toBe(true);
  });
});

describe('guests without a backup job', SCRIPT_TEST, () => {
  const cluster = (jobs: BackupJob[] | undefined): ProjectData => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { project } = r;
    if (jobs) project.config.backup.jobs = jobs;
    else delete project.config.backup.jobs;
    for (const f of Object.values(project.servers))
      f.guests.list = (f.guests.list ?? []).map((g) => ({ ...g, check: { ...g.check!, backup: false } })); // prettier-ignore
    return project;
  };
  const job = (patch: Partial<BackupJob> = {}): BackupJob => ({
    ...{ id: 'backup-night', schedule: '21:00', storage: 'pbs', all: false, guests: [105, 106] },
    ...{ pool: '', node: '', retention: null, ...patch },
  });
  const run = (
    p: ProjectData,
    ids: number[],
    prepare: (box: ReturnType<typeof roundSandbox>) => void,
  ) => {
    // prettier-ignore
    const box = roundSandbox();
    try {
      mkdirSync(box.at('jobs'), { recursive: true });
      prepare(box);
      const made = roundScript(p, { kind: 'backups', step: 'cover', server: 1, guests: ids }, 'en')!; // prettier-ignore
      const r = spawnSync('bash', ['-s'], { input: made.script, encoding: 'utf8', env: { PATH: `${box.bin}:/usr/bin:/bin:/usr/sbin:/sbin`, ...box.env } }); // prettier-ignore
      const read = (id: string) => (existsSync(box.at('jobs', id)) ? readFileSync(box.at('jobs', id), 'utf8') : null); // prettier-ignore
      return { status: r.status, out: r.stdout, job: read('backup-night'), own: read(OWN_JOB) };
    } finally {
      box.remove();
    }
  };
  const some = (p: ProjectData) => uncoveredGuests(p).slice(0, 2).map((g) => g.id); // prettier-ignore

  it('get into the job that names its guests, with those it has by now', () => {
    const p = cluster([job({ id: 'all', all: true, guests: [] }), job()]);
    const ids = some(p);
    expect(ids).toHaveLength(2);
    // Somebody has added 300 since the last read.
    const r = run(p, ids, (b) => writeFileSync(b.at('jobs', 'backup-night'), '105,106,300'));
    expect([r.status, r.job]).toEqual([0, [...new Set([105, 106, 300, ...ids])].sort((a, b) => a - b).join(',')]); // prettier-ignore
    expect(r.out).toContain('is in the job.');
    // Gone meanwhile: nothing is made up.
    const gone = run(p, ids, () => undefined);
    expect([gone.status, gone.job]).toEqual([3, null]);
    const stuck = run(p, ids, (b) => {
      writeFileSync(b.at('jobs', 'backup-night'), '105,106');
      writeFileSync(b.at('stuck'), '');
    });
    expect([stuck.status, stuck.job]).toEqual([1, '105,106']);
  });

  it('get a job of their own where the others leave them out, and only one', () => {
    const p = cluster([job({ all: true, guests: [105] })]);
    const ids = some(p);
    expect(run(p, ids, () => undefined).own).toBe(ids.join(','));
    expect(run(p, ids, (b) => writeFileSync(b.at('jobs', OWN_JOB), '300')).own).toBe([...ids, 300].join(',')); // prettier-ignore
    expect(coverCommand(coverWay(p)!, ids)).toContain(`--id ${OWN_JOB} --schedule '21:00' --storage pbs --vmid ${ids.join(',')}`); // prettier-ignore
  });

  it('writes nothing by hand either when the list cannot be read', () => {
    const text = coverCommand(coverWay(cluster([job()]))!, [100]);
    expect(text).toMatch(
      /^old=\$\(.+\) && pvesh set \/cluster\/backup\/backup-night --vmid "\$old,100"$/,
    );
  });

  it('are in the design as well, and nobody else gets in', () => {
    const p = cluster([job()]);
    const way = coverWay(p)!;
    const [first] = withCovered(p.config, way, [100]).backup.jobs!;
    expect(first!.guests).toEqual([100, 105, 106]);
    const step = { kind: 'backups', step: 'cover', server: 1 } as const;
    expect(roundScript(p, { ...step, guests: [99999] }, 'en')).toBeNull();
    expect(roundScript(p, step, 'en')).toBeNull();
  });
});

describe('what is new since the day before', () => {
  const line = (text: string, key?: string): CheckLine => ({ state: 'fail', text, ...(key && { key }) }); // prettier-ignore

  it('comes first, and what only counts on is not new', () => {
    const then = new Set(['stored:late', 'pve1: old']);
    const lines = withFresh([line('erp: 3 days', 'stored:late'), line('pve1: old'), line('pve2: pool')], then); // prettier-ignore
    expect(lines.map((l) => [l.text, !!l.fresh])).toEqual([['pve2: pool', true], ['erp: 3 days', false], ['pve1: old', false]]); // prettier-ignore
    expect(withFresh(lines, null).filter((l) => l.fresh)).toHaveLength(1);
  });

  it('is compared with the last kept day before the read, by the same rules', () => {
    const days = ['2026-12-25', '2026-12-27', '2026-12-28'].map((day) => ({ day }) as DaySummary);
    expect(dayBefore(days, '2026-12-28T12:00:00Z')).toBe('2026-12-27');
    expect(dayBefore(days.slice(2), '2026-12-28T12:00:00Z')).toBeNull();
    expect(dayBefore(days, '')).toBeNull();
    const text = JSON.stringify({ strataprox: 'collector-bundle', version: 1, servers: fakeCluster() }); // prettier-ignore
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const now = structuredClone(r.project);
    const at = Date.parse(Object.values(now.servers)[0]!.collectedAt);
    const known = mattersThen(now, text, '2026-12-27', [], 'en');
    expect(known).not.toBeNull();
    expect(withFresh(problemsOf(operationOf(now, at, 'en')), known).some((l) => l.fresh)).toBe(false); // prettier-ignore
    for (const f of Object.values(now.servers)) f.zfs = [{ name: 'tank', well: false }] as never;
    const fresh = withFresh(problemsOf(operationOf(now, at, 'en')), known).filter((l) => l.fresh);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((l) => l.help === 'zfs')).toBe(true);
    expect(mattersThen(now, '{}', '2026-12-27', [], 'en')).toBeNull();
  });
});

describe('what the read servers answer already', () => {
  const steps = (edit: (f: ServerFacts) => void = () => undefined) => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { config, servers } = r.project;
    delete config.meta.running;
    config.backup.features.gpuPassthrough = false;
    for (const [n, f] of Object.entries(servers)) {
      const bare = bareFacts({ ...f, virtualization: true, devices: f.devices ?? ({ pci: [], usb: [] } as never), disks: DISKS }); // prettier-ignore
      edit(bare);
      servers[n] = bare;
    }
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en', servers);
    return {
      left: plan.prepare.map((s) => s.id).filter((id) => /hba|virtualization/.test(id)),
      done: plan.alreadyDone.map((d) => d.id).filter((id) => id.startsWith('prep.')),
    };
  };
  const DISKS = [{ name: 'sda', model: 'SSD', serial: 'EX-1', sizeBytes: 480e9, rotational: false, transport: 'sata' }] as never; // prettier-ignore

  it('leaves out HBA mode and virtualization when every machine shows them', () => {
    expect(steps()).toEqual({ left: [], done: ['prep.virtualization', 'prep.hba'] });
  });
  it('asks where a machine did not tell, or shows something else', () => {
    expect(steps((f) => void delete f.raid).left).toEqual(['prep.hba']);
    expect(steps((f) => void (f.raid = [{ name: 'RAID', state: 'empty', disks: [] }])).left).toEqual(['prep.hba']); // prettier-ignore
    expect(steps((f) => void (f.raid = [{ name: 'RAID', state: 'bundled', disks: ['sdb'] }])).left).toContain('prep.hba'); // prettier-ignore
    expect(steps((f) => void (f.virtualization = false)).left).toEqual(['prep.virtualization']);
  });
  it('knows that the ISO that read them installs them, unless somebody said otherwise', () => {
    const { takeBareServers, updateInstall } = projectStore.getState();
    const take = (installs: boolean) => {
      const r = importCluster(fakeCluster() as never, createDefaultProject());
      if (!r.ok) throw new Error(r.error);
      takeBareServers([{ node: 1, facts: bareFacts(r.project.servers['1']!) }], installs);
      const { install, meta } = projectStore.getState().config;
      return chosenPath(install, meta.mode);
    };
    expect(take(false)).toBeNull();
    expect(take(true)).toBe('iso');
    updateInstall({ method: 'manual', chosen: true });
    expect(take(true)).toBe('have');
  });
});

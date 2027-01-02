// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { parseCollected } from '../src/engine/collector.ts';
import {
  diskState,
  measuredDisks,
  unaskedDisks,
  plausible,
  readWear,
  sinceBoot,
  wearState,
  writesPerDay,
  yearsLeft,
} from '../src/engine/measuredWear.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { named } from './findingItems.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const nvme = (used: number, hours: number, more: object = {}) => ({
  smart_status: { passed: true },
  power_on_time: { hours },
  nvme_smart_health_information_log: { critical_warning: 0, percentage_used: used, ...more },
});
const ata = (name: string, id: number, value: number) => ({
  ata_smart_attributes: { table: [{ id, name, value, raw: { value: 1 } }] },
});

describe('wear an SSD reports', () => {
  it('reads NVMe, the ATA statistics and the life attributes', () => {
    expect(readWear(nvme(12, 8766, { data_units_written: 2_000_000 }))).toEqual({
      used: 12,
      hours: 8766,
      written: 1.024e12,
      healthy: true,
      errors: null,
      recent: null,
    });
    const entry = (offset: number, value: number, valid = true) => ({
      offset,
      value,
      flags: { valid },
    });
    const statistics = (valid: boolean) => ({
      ...ata('Wear_Leveling_Count', 177, 90),
      logical_block_size: 4096,
      ata_device_statistics: {
        pages: [
          { number: 1, table: [entry(24, 1000)] },
          { number: 7, table: [entry(8, 25, valid)] },
        ],
      },
    });
    expect(readWear(statistics(true))).toMatchObject({ used: 25, written: 4_096_000 });
    expect(readWear(statistics(false))?.used).toBe(10);
    expect(readWear(ata('Media_Wearout_Indicator', 233, 70))?.used).toBe(30);
    expect(readWear(ata('Percent_Lifetime_Remain', 202, 200))?.used).toBe(0);
  });

  it('does not guess where the value means something else or nothing is told', () => {
    // WD and SanDisk: 1 on a new SSD.
    expect(readWear(ata('Media_Wearout_Indicator', 230, 1))).toBeNull();
    expect(readWear(ata('Percent_Lifetime_Used', 202, 3))).toBeNull();
    for (const v of [null, {}, { logical_block_size: 512 }]) expect(readWear(v)).toBeNull();
  });

  it('tells a failing SSD from a warm one', () => {
    const state = (critical_warning: number) =>
      wearState(
        readWear({ ...nvme(1, 10, { critical_warning }), smart_status: { passed: false } }),
      );
    expect(state(2)).toBe('ok');
    expect(state(1)).toBe('failing');
    expect(wearState(readWear({ smart_status: { passed: false } }))).toBe('failing');
  });

  it('does not call an SSD with read errors good', () => {
    const errors = readWear(nvme(26, 11614, { media_errors: 8 }));
    expect(errors?.errors).toBe(8);
    expect(wearState(errors)).toBe('errors');
    expect(wearState(readWear(nvme(26, 11614, { media_errors: 0 })))).toBe('ok');
    // Wearing out soon matters more.
    expect(wearState(readWear(nvme(60, 8766, { media_errors: 8 })))).toBe('soon');
    const sata = { id: 187, name: 'Reported_Uncorrect', value: 100, raw: { value: 2 } };
    expect(wearState(readWear({ ata_smart_attributes: { table: [sata] } }))).toBe('errors');
  });

  it('goes by the writes since the last restart when they are known', () => {
    // 47 % after 118.5 TB in 268 days, then 126 GB per day.
    const at = (sectors: number, days: number) =>
      readWear(
        nvme(47, 6437, { data_units_written: 231466461 }),
        sinceBoot(sectors, days * 86400),
      )!;
    const now = at(3538e9 / 512, 28);
    expect(writesPerDay(now).now! / 1e9).toBeCloseTo(126.4, 0);
    expect(writesPerDay(now).average! / 1e9).toBeCloseTo(441.9, 0);
    expect(yearsLeft(now)).toBeCloseTo(2.9, 1);
    expect(wearState(now)).toBe('watch');
    // A restart yesterday says too little, and more writes than before shorten the time.
    expect(wearState(at(1, 1))).toBe('soon');
    expect(wearState(at((40 * 3538e9) / 512, 28))).toBe('soon');
    expect(wearState(at(0, 28))).toBe('ok');
    expect(sinceBoot(null, 5)).toBeNull();
    expect(sinceBoot(5, null)).toBeNull();
  });

  it('does not trust zeros of a disk in use', () => {
    const zeros = readWear(nvme(0, 1, { data_units_written: 0 }));
    expect(wearState(plausible(zeros, true))).toBe('unknown');
    expect(wearState(plausible(zeros, false))).toBe('ok');
    const real = readWear(nvme(0, 1, { data_units_written: 5 }));
    expect(plausible(real, true)).toEqual(real);
  });

  it('looks ahead only when there is enough to go by', () => {
    const at = (used: number, hours: number | null) => ({
      used,
      hours,
      written: null,
      healthy: true,
      errors: null,
      recent: null,
    });
    expect(yearsLeft(at(50, 8766))).toBe(1);
    expect(yearsLeft(at(4, 8766))).toBeNull();
    expect(yearsLeft(at(50, null))).toBeNull();
    expect(yearsLeft(at(130, 8766))).toBe(0);
    expect([60, 30, 20, 80].map((u) => wearState(at(u, 8766)))).toEqual([
      'soon',
      'watch',
      'ok',
      'worn',
    ]);
  });
});

describe('the health of a hard disk', () => {
  const attribute = (id: number, value: number) => ({
    id,
    name: `A${id}`,
    value: 100,
    raw: { value },
  });
  const spinning = (bad: Record<number, number>, more: object = {}) => ({
    ...{ smart_status: { passed: true }, power_on_time: { hours: 40000 } },
    temperature: { current: 38 },
    ata_smart_attributes: { table: Object.entries(bad).map(([id, v]) => attribute(Number(id), v)) },
    ...more,
  });
  const disk = (data: unknown, more: object = {}) => ({
    ...{
      name: 'sdb',
      sizeBytes: 12e12,
      rotational: true,
      transport: 'sata',
      model: '',
      serial: '',
    },
    ...{ used: true, wear: readWear(data, null, true), ...more },
  });
  const state = (data: unknown, more: object = {}) => diskState(disk(data, more));

  it('goes by its bad sectors', () => {
    expect(readWear(spinning({ 5: 3, 197: 0, 198: 8 }), null, true)).toMatchObject({ moved: 3, pending: 8, temperature: 38, used: null }); // prettier-ignore
    expect(state(spinning({ 5: 0, 197: 0 }))).toBe('ok');
    expect(state(spinning({ 5: 12, 197: 0 }))).toBe('watch');
    expect(state(spinning({ 5: 12, 197: 1 }))).toBe('errors');
    expect(state(spinning({ 5: 0 }, { smart_status: { passed: false } }))).toBe('failing');
    // An SSD replaces blocks all its life.
    expect(readWear(spinning({ 5: 12 }))).not.toHaveProperty('moved');
  });

  it('reads disks with SAS, and tells one that sleeps from one that says nothing', () => {
    const sas = (grown: number, lost: number) => ({
      ...{ smart_status: { passed: true }, scsi_grown_defect_list: grown },
      scsi_error_counter_log: {
        read: { total_uncorrected_errors: lost },
        write: { total_uncorrected_errors: 0 },
      },
    });
    expect([state(sas(0, 0)), state(sas(4, 0)), state(sas(0, 2))]).toEqual([
      'ok',
      'watch',
      'errors',
    ]);
    expect(state(null)).toBe('unknown');
    expect(state(null, { wear: undefined, asleep: true })).toBe('asleep');
  });

  it('is a finding with the numbers, and says when nobody asked', () => {
    const files = (data: unknown) =>
      fakeCluster((s) => {
        s.storage.disks.blockdevices.forEach((d: Raw) => (d.rota = true));
        s.storage.smart = [{ name: 'sda', data }];
      });
    const from = (data: unknown) => {
      const r = importCluster(files(data), newProject());
      if (!r.ok) throw new Error(r.error);
      return r.project;
    };
    const hit = (data: unknown) => {
      const p = from(data);
      return evaluate(p.config, {}, undefined, 'en', p.servers).findings.find((f) => f.ruleId === 'live.ssd-wear'); // prettier-ignore
    };
    expect(hit(spinning({ 5: 0, 197: 0 }))).toBeUndefined();
    const few = hit(spinning({ 5: 2 }));
    expect([few?.severity, named(few)]).toEqual(['info', expect.stringContaining('pve1 sda (2 bad sectors replaced)')]); // prettier-ignore
    const bad = hit(spinning({ 5: 2, 197: 1 }));
    expect([bad?.severity, bad?.detail]).toEqual(['warning', expect.stringContaining('spare')]);
    expect(few?.fingerprint).not.toBe(hit(spinning({ 5: 3 }))?.fingerprint);
    const servers = Object.values(from(spinning({ 5: 0 })).servers);
    expect(unaskedDisks([{ ...servers[0]!, disks: [disk(null)] }])).toBe(false);
    expect(unaskedDisks([{ ...servers[0]!, disks: [disk(null, { wear: undefined })] }])).toBe(true);
  });
});

describe('the script', SCRIPT_TEST, () => {
  it(
    'asks every disk without waking one up, and keeps going when one does not answer',
    SCRIPT_TEST,
    () => {
      const text = runCollectorSandbox();
      const raw = JSON.parse(text) as Raw;
      expect(raw.storage.smart.map((d: Raw) => d.name)).toEqual([
        'nvme0n1',
        'nvme1n1',
        'nvme2n1',
        'nvme3n1',
        'sda',
        'sdb',
        'sdc',
      ]);
      expect(raw.storage.smart.at(-1).data).toEqual({ asleep: true });
      expect(raw.storage.smart[0].data.serial_number).toBeUndefined();
      const read = parseCollected(text);
      const wear = (name: string) => read.ok && read.value.disks.find((d) => d.name === name)?.wear;
      const recent = { written: 1.024e12, hours: 240.00006944444445 };
      expect(wear('nvme0n1')).toEqual({
        used: 40,
        hours: 17532,
        written: 5.12e14,
        healthy: true,
        errors: null,
        recent,
      });
      expect(wear('sda')).toEqual({
        used: 3,
        hours: 8766,
        written: 1.024e12,
        healthy: true,
        errors: null,
        recent,
      });
      expect(wear('sdb')).toBeNull();
      const one = (name: string) => raw.storage.smart.find((d: Raw) => d.name === name);
      expect(one('sdb').sectorsSinceBoot).toBeNull();
      expect(raw.system.uptime).toBe('864000.25');
    },
  );
});

describe('the check', () => {
  const project = (smart?: (i: number) => unknown) => {
    const r = importCluster(
      fakeCluster((s, i) => {
        if (smart) s.storage.smart = smart(i);
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const run = (p: ReturnType<typeof project>, locale: 'en' | 'de' = 'en') => {
    const { findings, passed } = evaluate(p.config, {}, undefined, locale, p.servers);
    return {
      hit: findings.find((f) => f.ruleId === 'live.ssd-wear'),
      passed: passed.some((r) => r.id === 'live.ssd-wear'),
    };
  };
  const on = (name: string, data: unknown) => [{ name, data }];

  it('says nothing about files without wear', () => {
    const p = project();
    expect(measuredDisks(Object.values(p.servers))).toBeUndefined();
    expect(run(p)).toEqual({ hit: undefined, passed: false });
    expect(run(project(() => on('sda', null)))).toEqual({ hit: undefined, passed: false });
  });

  it('passes good SSDs and names the bad ones, the worst first', () => {
    expect(run(project(() => on('sda', nvme(3, 20000))))).toEqual({ hit: undefined, passed: true });
    const p = project((i) =>
      on('sda', [nvme(30, 8766), nvme(85, 40000), nvme(1, 1, { critical_warning: 4 })][i]),
    );
    const { hit } = run(p);
    expect(hit?.severity).toBe('warning');
    expect(named(hit)).toMatch(
      /^pve3 sda \(reports a problem, 1 % of its life used\), pve2 sda \(85 % of its life used, about 0\.8 years left if it goes on like this\), pve1 sda \(30 % of its life used, about 2\.3 years left/,
    );
    expect(named(run(p, 'de').hit)).toContain('noch etwa 2,3 Jahre');
    expect(run(project(() => on('sda', nvme(30, 8766)))).hit?.severity).toBe('info');
    const errors = (n: number) =>
      run(project(() => on('sda', nvme(2, 20000, { media_errors: n })))).hit;
    expect(errors(8)?.severity).toBe('warning');
    expect(named(errors(8))).toContain('pve1 sda (2 % of its life used, 8 read errors)');
    expect(errors(8)?.detail).not.toContain('Order a replacement');
    // It is kept with the project.
    const stored = ProjectDataSchema.parse(JSON.parse(JSON.stringify(p)));
    expect(measuredDisks(Object.values(stored.servers))).toHaveLength(3);
  });
});

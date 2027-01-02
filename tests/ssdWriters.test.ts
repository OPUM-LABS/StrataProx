// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { parseCollected } from '../src/engine/collector.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { mainWriters, readWriters, writerShares } from '../src/engine/ssdWriters.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster } from './clusterFixture.ts';
import { named } from './findingItems.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const GB = 1e9;
const recent = { written: 1000 * GB, hours: 240 };
const t = MESSAGES.en.storage.step.ssdWear.writers;

describe('what writes to an SSD', SCRIPT_TEST, () => {
  it('reads services, VMs and containers on a server', SCRIPT_TEST, () => {
    const r = parseCollected(runCollectorSandbox());
    if (!r.ok) throw new Error(r.error);
    const disk = r.value.disks.find((d) => d.name === 'sda');
    expect(disk?.writers).toEqual([
      { kind: 'backup', name: '', written: 450 * GB },
      { kind: 'log', name: '', written: 100 * GB },
      { kind: 'vm', name: '100', written: 60 * GB },
      { kind: 'container', name: '200', written: 50 * GB },
      // cron, 9 GB of services that are gone and 30 GB of a VM that was restarted
      { kind: 'other', name: '', written: 40 * GB },
    ]);
    // A hard disk is not among them.
    expect(JSON.stringify(r.value.disks.filter((d) => d.name !== 'sda'))).not.toContain('writers');
  });

  it('keeps names readable and those who logged in together', () => {
    const read = (groups: object) => readWriters(groups, recent);
    expect(
      read({
        'system.slice': 300 * GB,
        'system.slice/system-ceph\\x2dosd.slice': 200 * GB,
        [`system.slice/docker-${'a1'.repeat(32)}.scope`]: 100 * GB,
        'user.slice': 50 * GB,
        'user.slice/user-0.slice': 50 * GB,
      }),
    ).toEqual([
      { kind: 'service', name: 'system-ceph-osd', written: 200 * GB },
      { kind: 'service', name: 'docker', written: 100 * GB },
      { kind: 'user', name: '', written: 50 * GB },
    ]);
    expect(read({})).toEqual([]);
    for (const none of [undefined, null, []]) expect(readWriters(none, recent)).toBeUndefined();
    expect(readWriters({ lxc: 1 }, null)).toBeUndefined();
  });

  it('names VMs the kernel only counts together', () => {
    const groups = { 'qemu.slice': 500 * GB, lxc: 100 * GB, 'lxc/200': 100 * GB };
    const container = { kind: 'container', name: '200', written: 100 * GB };
    const vm = (id: string, gb: number) => ({ id, written: gb * GB });
    // They add up to what was written here.
    expect(readWriters(groups, recent, [vm('100', 400), vm('101', 80)])).toEqual([
      { kind: 'vm', name: '100', written: 400 * GB },
      container,
      { kind: 'vm', name: '101', written: 80 * GB },
      { kind: 'other', name: '', written: 20 * GB },
    ]);
    // They do not: another SSD, a restarted VM, or an unknown number.
    const together = [{ kind: 'vms', name: '', written: 500 * GB }, container];
    for (const vms of [[vm('100', 900)], [vm('100', 30)], []])
      expect(readWriters(groups, recent, vms)).toEqual(together);
  });

  const project = (hours = 240, used = 47) => {
    const r = importCluster(
      fakeCluster((s, i) => {
        if (i !== 2) return;
        s.system.uptime = String(hours * 3600);
        s.storage.smart = [
          {
            name: 'sda',
            sectorsSinceBoot: (1000 * GB) / 512,
            data: {
              power_on_time: { hours: 8766 },
              nvme_smart_health_information_log: {
                critical_warning: 0,
                percentage_used: used,
                data_units_written: 60_000_000,
              },
            },
          },
        ];
        s.storage.writers = {
          sda: {
            'system.slice': 450 * GB,
            'system.slice/pvescheduler.service': 450 * GB,
            lxc: 250 * GB,
            'lxc/200': 250 * GB,
          },
        };
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const shares = (p = project()) => {
    const servers = Object.values(p.servers);
    const s = servers.find((x) => x.disks.some((d) => d.writers))!;
    return writerShares(
      s.disks.find((d) => d.writers)!,
      s.host,
      servers,
      t,
    );
  };

  it('names guests and says what belongs to nobody', () => {
    expect(shares().map((w) => [w.label, Math.round(w.percent), w.bytesPerDay / GB])).toEqual([
      ['scheduled backups and replication', 45, 45],
      ['container dns (200)', 25, 25],
      ['cannot be assigned', 30, 30],
    ]);
    expect(mainWriters(shares()).map((w) => w.kind)).toEqual(['backup', 'container']);
    // Right after a restart it says nothing yet.
    expect(shares(project(5))).toEqual([]);
    // It is kept with the project.
    const p = project();
    expect(shares(ProjectDataSchema.parse(JSON.parse(JSON.stringify(p))))).toEqual(shares(p));
  });

  it('names the main ones at an SSD that wears out, not at a good one', () => {
    const hit = (p: ReturnType<typeof project>) =>
      evaluate(p.config, {}, undefined, 'en', p.servers).findings.find(
        (f) => f.ruleId === 'live.ssd-wear',
      );
    expect(named(hit(project()))).toContain(
      'mostly written by scheduled backups and replication 45 %, container dns (200) 25 %',
    );
    expect(hit(project(240, 6))).toBeUndefined();
  });
});

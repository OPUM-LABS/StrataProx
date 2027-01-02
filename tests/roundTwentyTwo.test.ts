// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { fillBlanks, isUnclear, valuesOf } from '../src/lib/blanks.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ChangeSchema, type ProjectData } from '../src/model/schema.ts';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { followsMissing } from '../src/engine/changeChecks.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { orderDocument } from '../src/engine/orderDocument.ts';
import { withServersJack, withSwitchJack } from '../src/model/jacks.ts';
import { withModelOfSwitch, withPortCables, withSwitchOwned } from '../src/model/order.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { switchId } from '../src/model/switches.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { changeOrder } from '../src/engine/changePlan.ts';
import { scriptFor } from '../src/engine/scriptFor.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { scored } from '../src/engine/rulesEngine.ts';
import { fakeCluster } from './clusterFixture.ts';

const READ = '2026-12-31T10:00:00.000Z';

function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  delete p.asRuns;
  p.config.meta.running = true;
  for (const f of Object.values(p.servers)) f.collectedAt = READ;
  return p;
}

describe('a disk that must not be erased', () => {
  const keep = [{ name: 'sdc', serial: 'WD-EX001', label: 'sdc, 4 TB, WD-EX001' }];
  it('does not get in under a name nobody can check', () => {
    for (const name of [
      'wwn-0x5000c500a1b2c3d4',
      '/dev/disk/by-id/wwn-0x5000c5',
      'disk/by-path/pci-0000',
      'sdc',
      '/dev/sdc1',
      'ata-WD-EX001',
      'nvme0n1 wwn-0x5',
    ])
      // prettier-ignore
      expect(valuesOf('CEPH-DISK', name, keep), name).toBeNull();
    expect(valuesOf('CEPH-DISK', 'nvme0n1, /dev/nvme1n1 sdb', keep)).toEqual(['nvme0n1', 'nvme1n1', 'sdb']); // prettier-ignore
    expect(isUnclear('wwn-0x5', keep)).toBe(true);
    // Without a disk to keep any name will do.
    expect(valuesOf('CEPH-DISK', 'disk/by-id/wwn-0x5', [])).toEqual(['disk/by-id/wwn-0x5']);
    expect(fillBlanks('ceph-volume lvm zap /dev/<CEPH-DISK> --destroy', { 'CEPH-DISK': 'wwn-0x5' }, keep)).toContain('<CEPH-DISK>'); // prettier-ignore
  });
});

describe('a server that leaves', () => {
  const removal = (edit: (p: ProjectData) => void) => {
    const p = cluster();
    // With Ceph on three servers none of them may leave.
    p.config.storage.primary = 'shared-file';
    edit(p);
    const change = ChangeSchema.parse({ name: 'Remove pve3', startedAt: READ, before: p.config });
    const target = structuredClone(p.config);
    target.cluster.nodeCount = 2;
    const plan = buildChangePlan(target, change, 'en', p.servers, undefined, p.guests);
    return plan.change;
  };
  it('takes nothing with it that nobody was told of', () => {
    const steps = removal((p) => {
      p.servers['3']!.diskUse = [{ kind: 'zfs', name: 'scratch', storages: [], disks: ['sdx'] }];
    });
    const local = steps.findIndex((s) => s.id === 'change.remove.pve3.local');
    expect(local).toBeGreaterThan(-1);
    expect(steps[local]!.detail).toContain('scratch');
    // Before anything of it is switched off or destroyed.
    expect(local).toBeLessThan(steps.findIndex((s) => s.id === 'change.remove.pve3'));
    const ceph = steps.findIndex((s) => s.id.startsWith('change.remove.ceph'));
    if (ceph >= 0) expect(local).toBeLessThan(ceph);
  });
});

describe('what to order, with one switch that is there', () => {
  const base = () => {
    const c = structuredClone(createDefaultProject().config);
    c.cluster.nodeCount = 3;
    c.network.switch.redundantSwitches = true;
    c.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 2, speed: '10G' },
    ] as never;
    return withServersJack(c, 'sfp');
  };
  const lines = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c), 'en', { prices: false });

  it('never gives the model of the one that is there to the one to buy', () => {
    let c = withSwitchOwned(base(), 0, true);
    c = withModelOfSwitch(c, 0, 'OLDSWITCH-1');
    for (const jack of ['rj45', 'sfp'] as const) {
      const d = withSwitchJack(c, ['b'] as never, jack);
      const buy = toOrder(lines(d)).filter((l) => /^switch/.test(l.id));
      expect(buy).toHaveLength(1);
      expect(buy[0]!.model).toBeUndefined();
      expect(buy[0]!.reason).toContain('OLDSWITCH-1');
      expect(lines(d).find((l) => l.there && l.switch === 0)?.model).toBe('OLDSWITCH-1');
    }
  });

  it('drops the modules once both ends have slots', () => {
    const c = withSwitchJack(base(), [switchId(0), switchId(1)], 'rj45');
    const mod = withPortCables(c, ['1.0', '1.1'], { kind: 'copper', module: true });
    const next = withSwitchJack(mod, [switchId(0), switchId(1)], 'sfp');
    expect(JSON.stringify(next.network.cables ?? {})).not.toContain('module');
  });

  it('asks for the size of a further NAS', () => {
    const c = base();
    c.storage.extra = [{ ...newExtraStorage(c, 'shared-file'), id: 'nas' }] as never;
    const nas = lines(c).find((l) => l.id === 'nas-nas');
    expect(nas?.item).toContain('size open');
    expect(nas?.open).toBeDefined();
  });

  it('says on the paper when the plan has something critical, and what is still to be decided', () => {
    const c = base();
    const doc = orderDocument(c, lines(c), 'en', new Date(READ), ['6 cables do not fit']);
    expect(doc.open[0]).toContain('6 cables do not fit');
  });
});

describe('a server that is off', () => {
  it('leaves Ceph with one fault, and hides no other', () => {
    expect(followsMissing('HEALTH_WARN', ['2 osds down', '1 host (2 osds) down', '1/3 mons down, quorum a,b', 'Degraded data redundancy: 5/15'])).toBe(true); // prettier-ignore
    expect(followsMissing('HEALTH_WARN', ['2 osds down', '1 nearfull osd(s)'])).toBe(false);
    expect(followsMissing('HEALTH_WARN', [])).toBe(false);
    expect(followsMissing('HEALTH_ERR', ['2 osds down'])).toBe(false);
  });
});

describe('what was left of the round', () => {
  it('orders a new server like those that run', () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) {
      f.hardware = { ...f.hardware, vendor: 'Example Inc.', product: 'R1' };
      f.cpu = { model: 'Maker(R) Fast(R) 6426Y', sockets: 2, coresPerSocket: 16, threads: 64 };
    }
    const target = structuredClone(p.config);
    target.cluster.nodeCount += 1;
    const order = changeOrder(p.config, target, 'en', true, p.servers);
    expect(order.find((l) => /^server/.test(l.id))?.model).toBe('Example R1');
    // Where they differ, nobody can say which one is meant.
    Object.values(p.servers)[0]!.hardware.product = 'R2';
    expect(changeOrder(p.config, target, 'en', true, p.servers).find((l) => /^server/.test(l.id))?.model).toBeUndefined(); // prettier-ignore
  });

  it('writes on a script whose it is, and leaves it a script', () => {
    const c = createDefaultProject().config;
    const made = renderSetupScript(c, planNetwork(c), allNodes(c)[0]!, 'en');
    const own = scriptFor(made, "O'Neil & Söhne AG", 'en');
    expect(own.filename).toMatch(/^strataprox-o-?neil.*-pve1\.sh$/);
    expect(own.code).toContain(`bash ${own.filename} --apply`);
    expect(own.code).toContain("# For: O'Neil & Söhne AG");
    expect(execFileSync('bash', ['-c', `${/^printf '%s\\n' .*$/m.exec(own.code)![0]}`], { encoding: 'utf8' })).toBe("For: O'Neil & Söhne AG\n"); // prettier-ignore
    execFileSync('bash', ['-n'], { input: own.code });
    expect(scriptFor(made, ' ', 'en')).toBe(made);
  });

  it('does not take points for a monitor that is missing just now', () => {
    expect(scored({ ruleId: 'live.ceph-monitors' })).toBe(false);
    expect(scored({ ruleId: 'live.ceph-copies' })).toBe(true);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, SanProtocol } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const NOW = new Date('2026-12-18T10:00:00Z');
const nvme = (
  sharedBlockProtocol: SanProtocol,
  nicGroups?: ProjectConfig['network']['nicGroups'],
) =>
  cleanConfig({
    storage: { primary: 'shared-block', sharedBlockProtocol, multipathPaths: 2 },
    ...(nicGroups ? { network: { nicGroups } } : {}),
  });
const steps = (c: ProjectConfig) => generateChecklist(c).filter((s) => s.phase === 'storage');

describe('NVMe over Fabrics guides (v1.12 item 3)', () => {
  it('reads from host NQN to shared LVM for each transport, with no SCSI steps', () => {
    const ids = (p: SanProtocol) => steps(nvme(p)).map((s) => s.id);
    expect(ids('nvme-tcp')).toEqual([
      'storage.nvme-host',
      'storage.nvme-connect',
      'storage.nvme-multipath',
      'storage.nvme-lvm',
    ]);
    expect(ids('nvme-roce')).toContain('storage.nvme-roce');
    expect(ids('nvme-fc')).toContain('storage.nvme-fc');
    for (const p of ['nvme-tcp', 'nvme-roce', 'nvme-fc'] as const)
      for (const scsi of ['storage.iscsi', 'storage.fc', 'storage.multipath', 'storage.shared-lvm'])
        expect(ids(p)).not.toContain(scsi);
  });

  it('connects one discovery entry per path, over TCP or RDMA, and keeps them at boot', () => {
    const connect = (p: SanProtocol) =>
      steps(nvme(p)).find((s) => s.id === 'storage.nvme-connect')!.commands!;
    const tcp = connect('nvme-tcp');
    expect(tcp.match(/^-t tcp -a <PORTAL-IP-\d> -s 8009$/gm)).toHaveLength(2);
    expect(tcp).toContain('systemctl enable nvmf-autoconnect.service');
    expect(connect('nvme-roce')).toContain('-t rdma -a <PORTAL-IP-1>');
    expect(connect('nvme-fc')).toContain('nvmefc-boot-connections.service');
  });

  it('checks native multipath and builds shared LVM on the stable namespace name', () => {
    const s = steps(nvme('nvme-tcp'));
    expect(s.find((x) => x.id === 'storage.nvme-multipath')!.commands).toContain(
      '/sys/module/nvme_core/parameters/multipath',
    );
    const lvm = s.find((x) => x.id === 'storage.nvme-lvm')!.commands!;
    expect(lvm).toContain('pvcreate /dev/disk/by-id/nvme-eui.<EUI>');
    expect(lvm).toContain('--shared 1');
  });

  it('sets up an NVMe SAN in a change, and retires one with nvme disconnect', () => {
    const before = structuredClone(SAMPLES.find((s) => s.id === 'san-4-node')!.build(NOW).config);
    const target = structuredClone(before);
    target.storage.sharedBlockProtocol = 'nvme-tcp';
    const plan = buildChangePlan(target, {
      name: 'test',
      startedAt: NOW.toISOString(),
      before,
    }).change;
    const ids = plan.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining(['change.shared.nvme-host', 'change.shared.nvme-connect']),
    );
    expect(ids).not.toContain('change.shared.multipath');
    const back = buildChangePlan(before, {
      name: 'test',
      startedAt: NOW.toISOString(),
      before: target,
    }).change.find((s) => s.id === 'change.retire')!.commands!;
    expect(back).toContain('nvme disconnect -n <SUBSYSTEM-NQN>');
    expect(back).not.toContain('multipath -ll');
  });
});

describe('NVMe network rules', () => {
  const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);

  it('warns about NVMe/TCP and RoCE below 25G, not about iSCSI or FC', () => {
    const slow = [
      { count: 2, speed: '1G' as const },
      { count: 2, speed: '10G' as const, rdma: true },
    ];
    expect(hit(nvme('nvme-tcp', slow), 'storage.nvme-speed')?.severity).toBe('warning');
    expect(hit(nvme('nvme-roce', slow), 'storage.nvme-speed')?.severity).toBe('warning');
    expect(hit(nvme('iscsi', slow), 'storage.nvme-speed')).toBeUndefined();
    expect(hit(nvme('nvme-fc', slow), 'storage.nvme-speed')).toBeUndefined();
    const fast = [
      { count: 2, speed: '1G' as const },
      { count: 2, speed: '25G' as const, rdma: true },
    ];
    expect(hit(nvme('nvme-tcp', fast), 'storage.nvme-speed')).toBeUndefined();
  });

  it('warns when RoCE shares its link with VM traffic, not on a link of its own', () => {
    const shared = [
      { count: 2, speed: '1G' as const },
      { count: 2, speed: '25G' as const, rdma: true },
    ];
    expect(hit(nvme('nvme-roce', shared), 'storage.roce-shared-link')?.severity).toBe('warning');
    const own = [
      { count: 2, speed: '1G' as const },
      { count: 2, speed: '25G' as const },
      { count: 2, speed: '100G' as const, rdma: true },
    ];
    const c = nvme('nvme-roce', own);
    c.storage.dedicatedStorageNetwork = true;
    expect(hit(c, 'storage.roce-shared-link')).toBeUndefined();
    expect(hit(nvme('nvme-tcp', shared), 'storage.roce-shared-link')).toBeUndefined();
  });
});

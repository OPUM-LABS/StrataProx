// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { portStrip, portWidth } from '../src/engine/portStrip.ts';
import { TRAFFIC_COLOR } from '../src/engine/trafficColors.ts';
import { TRAFFIC } from '../src/engine/topology.ts';
import { cleanConfig, nodes } from './helpers.ts';

describe('port strip', () => {
  it('has one row per server, each with every NIC port', () => {
    const rows = portStrip(cleanConfig());
    expect(rows.map((r) => r.hostname)).toEqual(['pve1', 'pve2', 'pve3']);
    const nics = planNetwork(cleanConfig()).nics.length;
    for (const r of rows) expect(r.ports).toHaveLength(nics);
    expect(portStrip(cleanConfig(nodes(5)))).toHaveLength(5);
  });

  it('sizes a block by speed', () => {
    expect(portWidth(1)).toBe(10);
    expect(portWidth(10)).toBeLessThan(portWidth(25));
    expect(portWidth(100)).toBe(50);
    const [row] = portStrip(cleanConfig());
    const byGbps = [...row!.ports].sort((a, b) => a.gbps - b.gbps);
    expect(byGbps[0]!.gbps).toBeLessThan(byGbps.at(-1)!.gbps);
    expect(byGbps[0]!.width).toBeLessThan(byGbps.at(-1)!.width);
    for (const p of row!.ports) expect(p.width).toBe(portWidth(p.gbps));
  });

  it('colours a port by what its link carries, and every port of a bond alike', () => {
    const [row] = portStrip(cleanConfig());
    for (const p of row!.ports) expect(p.traffic.length > 0 || p.link === null).toBe(true);
    const all = row!.ports.flatMap((p) => p.traffic);
    expect(all).toContain('vm');
    expect(all).toContain('corosync');
    const bond = row!.ports.filter((p) => p.link === 'bond0');
    expect(new Set(bond.map((p) => p.traffic.join()))).toHaveProperty('size', 1);
  });

  it('follows a change of NIC speed at once', () => {
    const before = portStrip(cleanConfig())[0]!.ports.map((p) => p.width);
    const faster = cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 2, speed: '100G' },
        ],
      },
    });
    const after = portStrip(faster)[0]!.ports.map((p) => p.width);
    expect(after).not.toEqual(before);
    expect(Math.max(...after)).toBe(50);
  });
});

describe('traffic colours', () => {
  it('match the theme tokens in index.css', () => {
    const css = readFileSync('src/styles/index.css', 'utf8');
    for (const t of TRAFFIC) expect(css).toContain(`--color-traffic-${t}: ${TRAFFIC_COLOR[t]};`);
  });
});

describe('SAN host ports', () => {
  const san = (sharedBlockProtocol: 'iscsi' | 'fc' | 'sas', sanPortSpeed = '32G' as const) =>
    cleanConfig({
      storage: { primary: 'shared-block', sharedBlockProtocol, sanPortSpeed, multipathPaths: 2 },
    });

  it('adds one HBA block per path for Fibre Channel and SAS, none for iSCSI', () => {
    const hbas = (c: ReturnType<typeof san>) =>
      portStrip(c)[0]!.ports.filter((p) => p.kind === 'hba');
    expect(hbas(san('iscsi'))).toEqual([]);
    expect(hbas(san('fc')).map((p) => [p.name, p.speedLabel, p.traffic])).toEqual([
      ['fc0', '32G FC', ['storage']],
      ['fc1', '32G FC', ['storage']],
    ]);
    expect(hbas(san('fc'))[0]!.width).toBe(portWidth(32));
  });

  it('falls back to the protocol default when the speed does not fit it', () => {
    const sas = portStrip(san('sas'))[0]!.ports.filter((p) => p.kind === 'hba');
    expect(sas.map((p) => p.speedLabel)).toEqual(['12G SAS', '12G SAS']);
  });
});

describe('NVMe over Fabrics', () => {
  const nvme = (sharedBlockProtocol: 'nvme-tcp' | 'nvme-roce' | 'nvme-fc') =>
    cleanConfig({
      storage: {
        primary: 'shared-block',
        sharedBlockProtocol,
        sanPortSpeed: '64G',
        multipathPaths: 2,
      },
    });

  it('runs NVMe/TCP and NVMe/RoCE on the Ethernet storage network, NVMe/FC on HBAs', () => {
    for (const p of ['nvme-tcp', 'nvme-roce'] as const) {
      const plan = planNetwork(nvme(p));
      expect(plan.assignments.some((a) => a.role === 'storage')).toBe(true);
      expect(portStrip(nvme(p))[0]!.ports.some((x) => x.kind === 'hba')).toBe(false);
    }
    const fc = portStrip(nvme('nvme-fc'))[0]!.ports.filter((x) => x.kind === 'hba');
    expect(fc.map((x) => [x.name, x.speedLabel])).toEqual([
      ['fc0', '64G FC'],
      ['fc1', '64G FC'],
    ]);
    expect(planNetwork(nvme('nvme-fc')).assignments.some((a) => a.role === 'storage')).toBe(false);
  });

  it('lists FC-NVMe HBAs for NVMe/FC', () => {
    const f = nvme('nvme-fc');
    expect(billOfMaterials(f, planNetwork(f)).find((l) => l.id === 'nvme-fc')?.item).toContain(
      'FC-NVMe',
    );
  });

  it('gives no dm-multipath or /dev/mapper steps for NVMe (native multipath)', () => {
    const c = nvme('nvme-tcp');
    const ids = generateChecklist(c, planNetwork(c)).map((s) => s.id);
    expect(ids).not.toContain('storage.multipath');
    expect(ids).not.toContain('storage.shared-lvm');
  });
});

describe('storage sharing a VM bond', () => {
  it('shows the storage traffic on the shared bond', () => {
    const c = cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 2, speed: '10G' },
        ],
      },
      storage: { primary: 'shared-block', sharedBlockProtocol: 'nvme-tcp' },
    });
    const bond = portStrip(c)[0]!.ports.filter((p) => p.link === 'bond0');
    expect(bond).toHaveLength(2);
    for (const p of bond) expect(p.traffic).toEqual(expect.arrayContaining(['vm', 'storage']));
  });
});

describe('RDMA', () => {
  const roce = (rdma: boolean) =>
    cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 2, speed: '25G', rdma },
        ],
      },
      storage: { primary: 'shared-block', sharedBlockProtocol: 'nvme-roce' },
    });

  it('marks the ports of an RDMA row in the strip and lists them apart', () => {
    const c = roce(true);
    const fast = portStrip(c)[0]!.ports.filter((p) => p.speed === '25G');
    for (const p of fast) expect([p.rdma, p.speedLabel]).toEqual([true, '25 GbE RDMA']);
    const ids = billOfMaterials(c, planNetwork(c)).map((l) => l.id);
    expect(ids).toEqual(expect.arrayContaining(['nic-1G', 'nic-25G-rdma']));
    expect(ids).not.toContain('nic-25G');
  });

  it('requires RDMA NICs on the storage link for NVMe/RoCE, and only then', () => {
    const hit = (c: ReturnType<typeof roce>) =>
      evaluate(c).findings.find((f) => f.ruleId === 'storage.roce-rdma');
    expect(hit(roce(false))?.severity).toBe('critical');
    expect(hit(roce(true))).toBeUndefined();
    expect(
      hit(cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'nvme-tcp' } })),
    ).toBeUndefined();
  });
});

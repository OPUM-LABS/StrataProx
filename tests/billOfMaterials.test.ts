// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials, bomCsv, type BomLine } from '../src/engine/billOfMaterials.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { oobCables, oobPlan } from '../src/engine/oobPlan.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const count = (lines: BomLine[], id: string) => lines.find((l) => l.id === id)?.count ?? 0;
const bom = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c));

describe('bill of materials', () => {
  it('notes the second NIC of a backup server on both switches', () => {
    const c = sample('ceph-3-node');
    c.network.switch.redundantSwitches = true;
    Object.assign(c.backup, { solution: 'pbs', pbsPlacement: 'dedicated', dualUplink: true });
    const pbs = bom(c).find((l) => l.id === 'pbs')!;
    expect(pbs.reason).toContain('dedicated host with its own disks; two NICs, one per switch; with 2 × '); // prettier-ignore
    c.backup.dualUplink = false;
    expect(bom(c).find((l) => l.id === 'pbs')!.reason).toMatch(/^dedicated host with its own disks; with 1 × [^;]+; at least 4 cores/); // prettier-ignore
  });

  it('orders one cable for every port that is cabled, for every sample', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const plan = planNetwork(c);
      const lines = billOfMaterials(c, plan);
      const rows = switchPortPlan(c, plan).switches.flatMap((sw) => sw.rows);
      const runs = cableRuns(c, plan);
      const of = (use: string) =>
        runs.filter((x) => x.use === use).reduce((n, x) => n + x.count, 0);
      expect(of('server'), s.id).toBe(rows.length);
      expect(of('mesh'), s.id).toBe(plan.mesh?.cabling.length ?? 0);
      expect(of('oob'), s.id).toBe(oobCables(oobPlan(c)));
      // The list has all of them, each kind and length once.
      const cables = lines.filter((l) => l.id.startsWith('cable-'));
      expect(
        cables.reduce((n, l) => n + l.count, 0),
        s.id,
      ).toBe(runs.reduce((n, x) => n + x.count, 0));
      for (const l of lines) expect(l.count, `${s.id} ${l.id}`).toBeGreaterThan(0);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
    }
  });

  it('counts servers, ports, boot disks and OSDs of the Ceph cluster', () => {
    const lines = bom(sample('ceph-3-node'));
    expect(count(lines, 'servers')).toBe(3);
    expect(count(lines, 'nic-1G')).toBe(6);
    expect(count(lines, 'nic-25G')).toBe(12);
    expect(count(lines, 'boot')).toBe(6);
    expect(count(lines, 'osd-nvme-3.84')).toBe(12);
    expect(count(lines, 'switches')).toBe(2);
    expect(count(lines, 'cpu-32')).toBe(3);
    expect(count(lines, 'ram-384')).toBe(3);
    // Twelve to the switches, two between them.
    expect(count(lines, 'cable-dac-25G-3')).toBe(14);
    expect(count(lines, 'qdevice')).toBe(0);
  });

  it('lists the mesh cables, the witness and the other machines where the plan has them', () => {
    const mesh = bom(sample('mesh-3-node')).find((l) => l.id === 'cable-dac-25G-3')!;
    expect(mesh.reason).toContain('full mesh');
    expect(mesh.count).toBe(3);
    const homelab = bom(sample('homelab-2-node'));
    expect(count(homelab, 'qdevice')).toBe(1);
    expect(count(homelab, 'osd-ssd-1.92')).toBe(0);
    const san = bom(sample('san-4-node'));
    expect(count(san, 'san')).toBe(1);
    expect(count(san, 'veeam')).toBe(1);
  });

  it('follows the boot disk and single-switch choices', () => {
    const c = sample('ceph-3-node');
    c.storage.bootDisk = 'single';
    c.network.switch.redundantSwitches = false;
    const lines = bom(c);
    expect(count(lines, 'boot')).toBe(3);
    expect(count(lines, 'switches')).toBe(1);
    expect(lines.some((l) => l.reason.includes('between the two switches'))).toBe(false);
  });

  it('exports as CSV, in the Markdown overview and in the ZIP', () => {
    const c = sample('ceph-3-node');
    const csv = bomCsv(billOfMaterials(c, planNetwork(c), 'de'), 'de').split('\r\n');
    expect(csv[0]).toBe('Gruppe,Anzahl,pro Server,Position,Modell,Grund,Artikelnummer,Stückpreis');
    expect(csv).toContain('Server,3,,Proxmox-VE-Server,,"Cluster mit 3 Servern; zwei Netzteile; Fernwartung (iDRAC, iLO oder IPMI) mit Bildschirm und virtueller CD",,'); // prettier-ignore
    const project = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build();
    expect(exportMarkdown(project)).toContain(
      '| 12× | NVMe SSD, 3.84 TB (Ceph OSD), enterprise class with power-loss protection | 4 per server; connected directly (HBA), not through a RAID controller |',
    );
    expect(exportFiles(project).some((f) => f.path.endsWith('/bill-of-materials.csv'))).toBe(true);
  });
});

describe('SAN host ports in the parts list', () => {
  it('lists FC ports with their speed, and SAS ports with cables', () => {
    const fc = bom(
      cleanConfig({
        storage: { primary: 'shared-block', sharedBlockProtocol: 'fc', sanPortSpeed: '64G' },
      }),
    );
    expect(fc.find((l) => l.id === 'fc')?.item).toContain('64G');
    const sas = bom(
      cleanConfig({
        storage: { primary: 'shared-block', sharedBlockProtocol: 'sas', sanPortSpeed: '24G' },
      }),
    );
    expect(sas.map((l) => l.id)).toEqual(expect.arrayContaining(['sas', 'sas-cable']));
    expect(sas.find((l) => l.id === 'sas')?.count).toBe(3 * 2);
  });
});

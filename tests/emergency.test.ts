// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { reportHtml } from '../src/engine/report/html.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData, ReportLevel } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';
import { nodes, cleanConfig } from './helpers.ts';

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster(), createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const planned = (config = cleanConfig()): ProjectData => ({ ...createDefaultProject(), config });
const report = (p: ProjectData, level: ReportLevel, locale: 'en' | 'de' = 'en') => {
  const q = structuredClone(p);
  q.config.report.level = level;
  return buildReport(q, { locale, now: new Date('2026-12-22T12:00:00Z') }).report;
};
const sheet = (p: ProjectData, locale: 'en' | 'de' = 'en') =>
  reportMarkdown(report(p, 'emergency', locale));
/** The text of one chapter. */
const part = (md: string, title: string) => md.split(`\n## ${title}\n`)[1]!.split('\n## ')[0]!;

describe('the emergency sheet', () => {
  it('is short and complete for every sample, in every format and both languages', () => {
    for (const s of SAMPLES)
      for (const locale of ['en', 'de'] as const) {
        const r = report(s.build(), 'emergency', locale);
        expect(r.chapters.map((c) => c.id)).toEqual([
          'emFirst',
          'emContacts',
          'emAddresses',
          'emCases',
          'emOff',
          'emOn',
        ]);
        for (const text of [reportMarkdown(r), reportHtml(r)]) {
          expect(text).not.toMatch(/undefined|NaN|\[object/);
          // A page more would not be read; the Ceph disk and restoring without the app took the last of it.
          // With the switches and the router since round 32.
          expect(text.split(/\s+/).length).toBeLessThan(1690);
        }
        expect(reportDocx(r).length).toBeGreaterThan(1000);
      }
  });

  it('is no part of the other documents', () => {
    for (const level of ['overview', 'design', 'full'] as const)
      expect(report(imported(), level).chapters.some((c) => c.id.startsWith('em'))).toBe(false);
  });

  it('shuts down in the order of the Proxmox VE documentation', () => {
    const off = part(sheet(planned(cleanConfig(nodes(5)))), 'Switching everything off');
    const order = ['Shut down all guests', 'qm list', 'osd set noout', 'without a Ceph monitor'];
    const at = order.map((x) => off.indexOf(x));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at.every((x) => x > 0)).toBe(true);
    // The plan puts the monitors on the first three servers.
    expect(off).toContain('(pve4, pve5)');
    const on = part(sheet(planned(cleanConfig(nodes(5)))), 'Switching everything on');
    expect(on.indexOf('with a Ceph monitor')).toBeLessThan(on.indexOf('pvecm status'));
    expect(on.indexOf('`ceph -s`')).toBeLessThan(on.indexOf('osd unset noout'));
  });

  it('says nothing about parts that are not there', () => {
    const c = cleanConfig({
      storage: { primary: 'zfs-replication' },
      backup: { solution: 'none' },
    });
    c.cluster.haRequired = false;
    const md = sheet(planned(c));
    expect(md).not.toMatch(/ceph/i);
    expect(md).not.toContain('ha-manager');
    expect(md).not.toMatch(/Restore a backup|backup jobs/);
    expect(md).toContain('from their last copy');
    const single = sheet(SAMPLES.find((s) => s.id === 'standalone')!.build());
    expect(single).not.toMatch(/pvecm|majority|another server/);
    expect(single).toContain('### The server');
  });

  it('warns before a guest is started a second time', () => {
    const md = part(sheet(imported()), 'What to do when …');
    expect(md.indexOf('First unplug it')).toBeGreaterThan(0);
    expect(md.indexOf('First unplug it')).toBeLessThan(md.indexOf('mv /etc/pve/nodes'));
    // It only discourages from forcing a majority, without telling how.
    expect(md).not.toContain('pvecm expected');
  });

  it('knows which guests start by themselves', () => {
    const p = imported();
    const guests = Object.values(p.servers!).flatMap((f) => f.guests.list ?? []);
    for (const g of guests) Object.assign(g.check!, { ha: g.name === 'web', onboot: g.name === 'dns' }); // prettier-ignore
    const on = part(sheet(p), 'Switching everything on');
    expect(on).toContain('These come up by themselves: dns.');
    expect(on).toContain('Start these by hand: gpu.');
    expect(on).toContain('Under high availability: web.');
  });

  it('has the addresses and serial numbers as read, and leaves the rest to fill in', () => {
    const where = part(sheet(imported()), 'Where to sign in');
    expect(where).toContain('https://192.168.10.11:8006');
    expect(where).toContain('https://192.168.10.60:8007');
    expect(where).toMatch(/pve1.*\| S11 \|/);
    // Suggested addresses are none.
    const c = cleanConfig();
    c.backup.pbsAddress = '';
    expect(part(sheet(planned(c)), 'Where to sign in')).not.toContain(':8007');
  });

  it('is in the ZIP', () => {
    const file = exportFiles(imported()).find((f) => f.path.endsWith('/emergency.md'));
    expect(file?.data).toContain('**Emergency sheet**');
  });
});

describe('the inventory', () => {
  const chapter = (p: ProjectData, level: ReportLevel = 'design') =>
    report(p, level).chapters.find((c) => c.id === 'inventory');

  it('is in the technical documents once the servers were read, never in the overview', () => {
    expect(chapter(imported())).toBeDefined();
    expect(chapter(imported(), 'full')).toBeDefined();
    expect(chapter(imported(), 'overview')).toBeUndefined();
    expect(chapter(planned())).toBeUndefined();
  });

  it('lists servers, disks with their wear, ports and cards', () => {
    const p = imported();
    const f = p.servers!['1']!;
    f.hardware.bios = '2.1.5';
    Object.assign(f.disks[0]!, {
      serial: 'S64HNE0T',
      wear: { used: 12, hours: 9000, written: 1e13, healthy: true, errors: 0, recent: null },
    });
    f.devices = {
      pci: ['0', '1'].map((n) => ({
        address: `0000:01:00.${n}`,
        id: '10de:2204',
        subsystem: '',
        kind: n === '0' ? ('gpu' as const) : ('media' as const),
        name: n === '0' ? 'NVIDIA GeForce RTX 3090' : 'NVIDIA Audio',
        driver: '',
        group: 1,
        render: '',
      })),
      usb: [],
    };
    const md = part(reportMarkdown(report(p, 'design')), 'Inventory');
    expect(md).toMatch(/\*\*pve1\*\* \| Dell Inc\. R660 \| S11 \| 2× Xeon \| 256 GB \| 2\.1\.5/);
    expect(md).toMatch(/S64HNE0T \| 3\.84 TB \| NVMe SSD \| Ceph \| 12 %/);
    expect(md).toContain('NVIDIA GeForce RTX 3090');
    // The sound of the graphics card is no card of its own.
    expect(md).not.toContain('NVIDIA Audio');
  });

  it('names servers that were not read, and keeps the hardware of an older installation', () => {
    const p = imported();
    delete p.servers!['3'];
    p.servers!['2']!.outdated = true;
    const md = part(reportMarkdown(report(p, 'design')), 'Inventory');
    expect(md).toContain('Not read: pve3.');
    expect(md).toContain('**pve2**');
  });
});

describe('the plan’s own Markdown', () => {
  it('names what nobody confirmed of a running cluster too', () => {
    const files = exportFiles(imported());
    const document = files.find((f) => f.path.endsWith('/documentation.md'))!.data;
    expect(document).toMatch(/placement[^|]* \| Not confirmed/i);
    const plan = exportFiles(SAMPLES[0]!.build()).find((f) => f.path.endsWith('/README.md'))!;
    expect(plan.data).not.toContain('Not confirmed');
  });
});

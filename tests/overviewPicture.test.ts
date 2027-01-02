// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { PICTURE_WIDTH, wrap } from '../src/engine/report/overviewPicture.ts';
import { LOCALES, type Locale } from '../src/i18n/types.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes, splitRooms, type DeepPartial } from './helpers.ts';

const reportOf = (config: ProjectConfig, locale: Locale = 'en') =>
  buildReport({ config, riskAcceptances: {}, checklistState: {}, servers: {} }, { locale }).report;
const picture = (patch: DeepPartial<ProjectConfig> = {}, locale: Locale = 'en') =>
  reportOf(cleanConfig({ ...patch, report: { level: 'overview' } }), locale).diagram;
/** The words of the picture, in the order they are drawn. */
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]);

describe('the picture of the overview', () => {
  it('shows the parts in plain words, without the terms of the technical drawing', () => {
    const all = words(picture()).join('\n');
    for (const part of ['Network', '3 servers', 'pve1', 'pve3', 'Shared storage', 'Backups'])
      expect(all).toContain(part);
    expect(all).toContain('stored 3 times');
    expect(all).not.toMatch(/VLAN|bond|Corosync|Ceph|MTU|vmbr|LACP|\d+G\b|\d+\.\d+\.\d+/i);
  });

  it('is only in the overview; the other documents keep the topology', () => {
    const config = cleanConfig({ report: { level: 'overview' } });
    const overview = reportOf(config);
    const design = reportOf({ ...config, report: { ...config.report, level: 'design' } });
    expect(overview.diagramFile).toBe('overview.svg');
    expect(design.diagramFile).toBe('topology.svg');
    expect(design.diagram).not.toBe(overview.diagram);
    expect(reportMarkdown(overview)).toContain('](overview.svg)');
    expect(reportMarkdown(design)).toContain('](topology.svg)');
  });

  it('says of the switches what the failure table says', () => {
    const one = cleanConfig({
      report: { level: 'overview' },
      network: { switch: { redundantSwitches: false } },
    });
    expect(words(reportOf(one).diagram)).toContain('One switch connects everything');
    // Single ports only: every traffic reaches one switch.
    const single = cleanConfig({
      report: { level: 'overview' },
      network: { nicGroups: [{ count: 1, speed: '10G' }] },
    });
    for (const config of [cleanConfig({ report: { level: 'overview' } }), single]) {
      const report = reportOf(config);
      const covered = words(report.diagram).includes('Two switches: if one fails, the other takes over'); // prettier-ignore
      const row = reportMarkdown(report)
        .split('\n')
        .find((l) => /^\| \*\*.*switch/i.test(l))!;
      expect(row.includes('Keeps running')).toBe(covered);
    }
    expect(words(reportOf(single).diagram).join()).toContain('not everything carries on');
  });

  it('draws a frame per room only when servers stand in both', () => {
    const two = words(picture({ ...nodes(4), rooms: splitRooms(2, 2) }));
    expect(two).toContain('Room A: 2 servers');
    expect(two).toContain('Room B: 2 servers');
    // Only the backup in room B is no second room of servers.
    const backup = words(picture({ rooms: { backup: 'b' } }));
    expect(backup).toContain('3 servers');
    expect(backup.join()).not.toContain('Room');
    const named = {
      ...splitRooms(2, 2),
      names: ['Basement', '', '', ''] as [string, string, string, string],
    };
    expect(words(picture({ ...nodes(4), rooms: named }))).toContain('Basement: 2 servers');
  });

  it('counts the servers when they do not fit', () => {
    const many = words(picture(nodes(16)));
    expect(many).toContain('16 servers');
    expect(many).not.toContain('pve1');
  });

  it('says when there is no backup, and where it is', () => {
    expect(words(picture({ backup: { solution: 'none' } }))).toContain('No backups');
    const vm = words(picture({ backup: { pbsPlacement: 'vm' } }));
    expect(vm).toContain('On the same servers');
    expect(vm).toContain('Second copy');
    // Another site is the second place already.
    const remote = words(picture({ backup: { pbsPlacement: 'remote' } }));
    expect(remote).toContain('In another place');
    expect(remote).not.toContain('Second copy');
  });

  it('marks what nobody confirmed of a running cluster', () => {
    const config = cleanConfig({ report: { level: 'overview' }, meta: { running: true } });
    const svg = reportOf(config).diagram;
    expect(words(svg)).toContain('Whether a second switch takes over is not confirmed');
    expect(words(svg)).toContain('Place not confirmed');
    expect(svg).toContain('stroke-dasharray');
    expect(picture()).not.toContain('stroke-dasharray');
  });

  it('cuts no text and keeps every box inside, for all samples in all languages', () => {
    for (const sample of SAMPLES)
      for (const locale of LOCALES) {
        const { config } = sample.build();
        const svg = reportOf({ ...config, report: { ...config.report, level: 'overview' } }, locale).diagram; // prettier-ignore
        expect(words(svg).filter((w) => w!.includes('…'))).toEqual([]);
        const height = Number(/<svg[^>]* height="(\d+)"/.exec(svg)![1]);
        for (const [, x, y, w, h] of svg.matchAll(
          /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g,
        )) {
          expect(Number(x) + Number(w)).toBeLessThanOrEqual(PICTURE_WIDTH);
          expect(Number(y) + Number(h)).toBeLessThanOrEqual(height);
        }
      }
  });

  it('escapes names, and breaks lines at spaces', () => {
    const svg = picture({ meta: { name: 'A <b> & "c"' } });
    expect(svg).toContain('A &lt;b&gt; &amp;');
    expect(svg).not.toContain('<b>');
    expect(wrap('one two three', 7)).toEqual(['one two', 'three']);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, strandsOf } from '../src/engine/topology.ts';
import { exportTopologySvg, topologySvg } from '../src/engine/topologySvg.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;

/** Well-formed enough for any XML parser: every tag closed in order, no stray markup. */
function assertWellFormed(xml: string) {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
  const stack: string[] = [];
  for (const m of body.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, close, name, , self] = m;
    if (self) continue;
    if (close) expect(stack.pop(), `closing </${name}>`).toBe(name);
    else stack.push(name!);
  }
  expect(stack).toEqual([]);
  // Text between tags never holds a raw "<" or an unescaped "&".
  for (const t of body.split(/<[^>]*>/)) {
    expect(t).not.toMatch(/</);
    expect(t).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
  }
}

describe('topology as SVG', () => {
  it('is a standalone, well-formed SVG for every sample and 1–8 servers', () => {
    const configs = SAMPLES.map((s) => s.build().config);
    for (const n of [1, 2, 5, 8]) {
      const c = sample('ceph-3-node');
      c.cluster.nodeCount = n;
      c.cluster.deployment = n > 1 ? 'cluster' : 'standalone';
      configs.push(c);
    }
    for (const c of configs) {
      const svg = exportTopologySvg(c, planNetwork(c), 'de');
      expect(
        svg.startsWith(
          '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"',
        ),
      ).toBe(true);
      assertWellFormed(svg);
      // Nothing that needs the app: no classes, scripts, links or external fonts.
      expect(svg).not.toMatch(/class=|<script|href=|@import|url\(/);
      // Always one page: wider than tall at A4 width.
      const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/)!;
      expect(Number(h)).toBeLessThan(Number(w));
    }
  });

  it('draws what the live diagram shows, with the caption and legend as text', () => {
    const c = sample('ceph-3-node');
    const plan = planNetwork(c);
    const topo = buildTopology(c, plan, 'en', { width: 760 });
    const svg = topologySvg(topo, 'Lab: Topology');
    expect(svg).toContain('<title>Lab: Topology</title>');
    for (const n of topo.nodes) expect(svg).toContain(`>${n.title}</text>`);
    for (const l of topo.legend) expect(svg).toContain(`>${l.label}</text>`);
    expect(svg).toContain(`>${topo.caption}</text>`);
    // The cables, the strip on the front of every switch and server, and the small pictures.
    const parts = [...topo.boxes, ...topo.nodes];
    expect(svg.match(/<path /g)).toHaveLength(
      topo.edges.reduce((n, e) => n + strandsOf(e, 1).length, 0) +
        parts.filter((b) => b.front).length +
        parts.filter((b) => b.glyph).length,
    );
  });

  it('draws a simulated failure in red', () => {
    const c = sample('ceph-3-node');
    const topo = buildTopology(c, planNetwork(c), 'en', {
      failure: { kind: 'server', node: 2 },
    });
    expect(topologySvg(topo, 'x')).toContain(
      'stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"',
    );
  });

  it('goes into the ZIP as topology.svg', () => {
    const project = SAMPLES.find((s) => s.id === 'mesh-3-node')!.build();
    const file = exportFiles(project).find((f) => f.path.endsWith('/topology.svg'));
    expect(file?.data).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
  });
});

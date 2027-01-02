// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { repairNeeds } from '../src/lib/repairNeeds.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';

describe('what to have at hand before a dead server is replaced', () => {
  it('is worked out before a change is open, for every server and in both languages', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const p = structuredClone(r.project);
    p.config.meta.running = true;
    for (let node = 1; node <= p.config.cluster.nodeCount; node++)
      for (const locale of ['en', 'de'] as const)
        expect(Array.isArray(repairNeeds(p, node, locale)), `server ${node}`).toBe(true);
  });
});

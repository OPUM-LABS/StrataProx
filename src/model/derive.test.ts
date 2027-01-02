// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from './defaults.ts';
import { derive } from './derive.ts';

function cfg(nodes: number, qdevice: 'none' | 'available' = 'none') {
  const c = createDefaultConfig();
  c.cluster = {
    ...c.cluster,
    deployment: nodes === 1 ? 'standalone' : 'cluster',
    nodeCount: nodes,
    qdevice,
  };
  return c;
}

describe('derive – quorum math', () => {
  it.each([
    // nodes, qdevice, votes, quorum, tolerated, haCapable
    [1, 'none', 1, 1, 0, false],
    [2, 'none', 2, 2, 0, false],
    [2, 'available', 3, 2, 1, true],
    [3, 'none', 3, 2, 1, true],
    [4, 'none', 4, 3, 1, true],
    [4, 'available', 5, 3, 2, true],
    [5, 'none', 5, 3, 2, true],
    // Odd count: the QDevice holds N−1 votes (lms), so one server alone stays quorate.
    [3, 'available', 5, 3, 2, true],
    [5, 'available', 9, 5, 4, true],
  ] as const)(
    '%i nodes, qdevice=%s → %i votes, quorum %i, tolerates %i',
    (n, q, votes, quorum, tol, ha) => {
      const d = derive(cfg(n, q));
      expect(d.expectedVotes).toBe(votes);
      expect(d.quorum).toBe(quorum);
      expect(d.toleratedNodeFailures).toBe(tol);
      expect(d.haCapable).toBe(ha);
    },
  );

  it('ignores a QDevice on a standalone node', () => {
    expect(derive(cfg(1, 'available')).hasQDevice).toBe(false);
  });
});

describe('derive – NICs', () => {
  it('flattens and sorts NIC groups', () => {
    const c = createDefaultConfig();
    c.network.nicGroups = [
      { count: 2, speed: '25G' },
      { count: 1, speed: '1G' },
      { count: 1, speed: '2.5G' },
    ];
    const d = derive(c);
    expect(d.nicSpeedsGbps).toEqual([1, 2.5, 25, 25]);
    expect(d.totalNics).toBe(4);
    expect(d.slowestNicGbps).toBe(1);
    expect(d.fastestNicGbps).toBe(25);
    expect(d.fastNicCount).toBe(2);
    expect(d.hasRedundantNics).toBe(true);
  });

  it('flags a single NIC as non-redundant', () => {
    const c = createDefaultConfig();
    c.network.nicGroups = [{ count: 1, speed: '10G' }];
    expect(derive(c).hasRedundantNics).toBe(false);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { followsNone, ownServers } from '../src/lib/connectedServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const connected = (id: string, address: string, name: string | null = null) => ({
  id,
  address,
  last: name === null ? null : { at: '2026-12-20T01:30:00Z', name, servers: 3, failed: 0 },
});
/** The cluster “prod” of the fixture: pve1 to pve3, 192.168.10.11 to .13. */
const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const isOwn = (server: ReturnType<typeof connected>, project = imported()) =>
  ownServers([server], project).own.length === 1;

describe('the connected servers of a project', () => {
  it('leaves out the cluster of another project', () => {
    const lab = connected('a', '198.51.100.11', 'lab');
    const mine = connected('b', '192.168.10.12', 'prod');
    const { own, others } = ownServers([lab, mine], imported());
    expect(own).toEqual([mine]);
    expect(others).toEqual([lab]);
  });

  it('knows its servers by address and by name, read or not', () => {
    expect(isOwn(connected('a', '192.168.10.11'))).toBe(true);
    expect(isOwn(connected('a', '192.168.10.11:2222'))).toBe(true);
    expect(isOwn(connected('a', '192.168.20.12'))).toBe(true);
    expect(isOwn(connected('a', 'PVE2.example.com'))).toBe(true);
    expect(isOwn(connected('a', 'alias.example.com', 'prod'))).toBe(true);
    expect(isOwn(connected('a', '192.168.10.19'))).toBe(false);
    expect(isOwn(connected('a', 'nas.example.com'))).toBe(false);
  });

  it('is not misled by another cluster with the same addresses', () => {
    expect(isOwn(connected('a', '192.168.10.11', 'lab'))).toBe(false);
  });

  it('keeps the one the project follows, whatever its address', () => {
    const p = { ...imported(), follows: 'a' };
    expect(isOwn(connected('a', '198.51.100.11', 'lab'), p)).toBe(true);
  });

  it('goes by the design before the servers were read', () => {
    const p = createDefaultProject();
    p.config.cluster.clusterName = 'prod';
    const { gateway } = p.config.network.addressing;
    const planned = ownServers(
      Array.from({ length: 254 }, (_, i) =>
        connected(String(i), `${gateway.split('.').slice(0, 3).join('.')}.${i + 1}`),
      ),
      p,
    ).own.map((s) => s.address);
    expect(planned).toHaveLength(p.config.cluster.nodeCount);
    // The gateway is no server.
    expect(planned).not.toContain(gateway);
    expect(isOwn(connected('a', planned[0]!, 'prod'), p)).toBe(true);
    expect(isOwn(connected('a', planned[0]!, 'lab'), p)).toBe(false);
  });

  it('follows a new connection only when it follows none that is there', () => {
    const list = [connected('a', '192.168.10.11')];
    expect(followsNone(undefined, list)).toBe(true);
    expect(followsNone('gone', list)).toBe(true);
    expect(followsNone('a', list)).toBe(false);
  });
});

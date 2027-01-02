// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { SAMPLES } from '../../model/samples.ts';
import { createDefaultProject } from '../../model/defaults.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { railSummaries, stepOutcomes } from './outcomes.ts';

const en = MESSAGES.en;
const texts = (config: ProjectConfig) =>
  Object.fromEntries(
    Object.entries(stepOutcomes(config, planNetwork(config), en)).map(([k, v]) => [
      k,
      v.map((o) => `${o.tone}:${o.text}`),
    ]),
  );
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build().config;

describe('wizard outcomes', () => {
  it('describes a 3-node Ceph cluster', () => {
    const config = sample('ceph-3-node');
    const out = texts(config);
    expect(out.servers).toEqual(['good:Survives 1 server failure', 'neutral:Quorum 2 of 3 votes']);
    expect(out.ha).toEqual(['good:VMs with HA restart on another server within ~2 min']);
    expect(out.ports).toContain('good:Corosync gets its own port');
    // The space stands in the bar on the card of the storage.
    expect(out.primary).toEqual(['neutral:3 copies of every block']);
    const rail = railSummaries(config, planNetwork(config), en);
    expect(rail.servers).toBe('3 servers · survives 1');
    expect(rail.cluster).toBe('HA · 32 cores · 384 GB RAM per server');
  });

  it('warns about what is missing', () => {
    const config = structuredClone(createDefaultProject().config);
    config.cluster.deployment = 'cluster';
    config.cluster.nodeCount = 2;
    config.cluster.qdevice = 'none';
    config.network.switch.redundantSwitches = false;
    config.storage.bootDisk = 'single';
    config.backup.solution = 'none';
    const out = texts(config);
    expect(out.servers).toContain('warn:Needs a QDevice');
    expect(out.servers).toContain('warn:A server failure stops the cluster');
    expect(out.switches).toContain('warn:One switch: all servers depend on it');
    expect(out.boot).toEqual(['warn:A boot disk failure stops the server']);
    expect(out.backup).toEqual(['warn:No way back after deletion or ransomware']);
    expect(railSummaries(config, planNetwork(config), en).backup).toBe('No backup');
  });

  it('shows the room for guests without a planned load', () => {
    const config = structuredClone(createDefaultProject().config);
    expect(texts(config).guestRoom).toEqual([
      'neutral:Enter RAM and cores to see the room for guests',
    ]);
    expect(texts(config).load).toEqual([]);
    // 3 servers with ZFS boot disks and 4 Ceph OSDs each: 4 + 16 + 16 + 2 GB are the host's.
    Object.assign(config.cluster, { deployment: 'cluster', nodeCount: 3, haRequired: true });
    config.storage.primary = 'ceph';
    config.storage.bootDisk = 'zfs-mirror';
    config.storage.ceph.osdsPerNode = 4;
    Object.assign(config.cluster.compute, {
      ramPerNodeGb: 256,
      socketsPerNode: 2,
      coresPerSocket: 16,
    });
    expect(texts(config).guestRoom).toEqual([
      'good:Room for guests: 436 GB RAM, even with 1 server down',
      'good:Up to 256 vCPUs (4 per core), even with 1 server down',
      expect.stringContaining('38 GB'),
    ]);
    expect(texts(config).load).toEqual([]);
    config.cluster.haRequired = false;
    expect(texts(config).guestRoom!.slice(0, 2)).toEqual([
      'good:Room for guests: 654 GB RAM',
      'good:Up to 384 vCPUs (4 per core)',
    ]);
  });

  it('has outcome texts in both languages for every sample', () => {
    for (const s of SAMPLES) {
      const config = s.build().config;
      const plan = planNetwork(config);
      for (const t of [MESSAGES.en, MESSAGES.de]) {
        const rail = railSummaries(config, plan, t);
        expect(Object.values(rail).every((line) => line.length > 0)).toBe(true);
      }
    }
  });
});

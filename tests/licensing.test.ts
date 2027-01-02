// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { computeSizing } from '../src/engine/computeSizing.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { coresPerServer } from '../src/model/derive.ts';
import { formatEuro, licensing } from '../src/model/licensing.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const plan = (backup = {}, sockets = 2) =>
  cleanConfig({
    cluster: { nodeCount: 3, compute: { socketsPerNode: sockets, coresPerSocket: 64 } },
    backup: {
      solution: 'pbs',
      repository: 'enterprise',
      subscription: 'basic',
      pbsSubscription: 'community',
      ...backup,
    },
  });

describe('licensing (v1.14)', () => {
  it('counts Proxmox VE per socket and PBS per server', () => {
    const l = licensing(plan());
    expect(l.sockets).toBe(6);
    expect(l.pve.perYear).toBe(6 * 370);
    expect(l.pbs!.perYear).toBe(560);
    expect(l.perYear).toBe(2780);
    // Cores do not change the price.
    const more = plan();
    more.cluster.compute.coresPerSocket = 128;
    expect(licensing(more).perYear).toBe(2780);
  });

  it('costs nothing without a subscription, and leaves out a PBS that is not planned', () => {
    const free = licensing(plan({ repository: 'no-subscription', pbsSubscription: 'none' }));
    expect(free.pve.choice).toBe('none');
    expect(free.perYear).toBe(0);
    const veeam = licensing(plan({ solution: 'veeam' }));
    expect(veeam.pbs).toBeNull();
    expect(veeam.perYear).toBe(2220);
  });

  it('counts one server on a standalone host', () => {
    const c = plan();
    c.cluster.deployment = 'standalone';
    expect(licensing(c).sockets).toBe(2);
  });

  it('lists the subscriptions in the parts list and the summary', () => {
    const c = plan();
    const lines = billOfMaterials(c, planNetwork(c));
    expect(lines.find((l) => l.id === 'pve-subscription')).toMatchObject({
      count: 6,
      item: 'Proxmox VE Basic subscription, 1 year',
      reason:
        'one per CPU socket: 3 servers × 2; €370 each per year, list price without VAT; €2,220 in all',
    });
    expect(lines.find((l) => l.id === 'pbs-subscription')?.count).toBe(1);
    const facts = summaryFacts(c, planNetwork(c)).flatMap((g) => g.facts);
    expect(facts.find(([k]) => k === 'Subscriptions')![1]).toBe(
      'Proxmox VE Basic (6 CPUs), PBS Community · €2,780 per year (list price, net)',
    );
    const free = plan({ repository: 'no-subscription', pbsSubscription: 'none' });
    expect(billOfMaterials(free, planNetwork(free)).some((l) => /subscription/.test(l.id))).toBe(
      false,
    );
  });

  it('keeps the PBS of an older project on the repository it had', () => {
    const load = (repository: string) => {
      const raw = structuredClone(createDefaultProject()) as unknown as {
        config: { backup: Record<string, unknown>; cluster: { compute: Record<string, unknown> } };
      };
      raw.config.backup.repository = repository;
      delete raw.config.backup.subscription;
      delete raw.config.backup.pbsSubscription;
      delete raw.config.cluster.compute.socketsPerNode;
      return ProjectDataSchema.parse(raw).config;
    };
    const old = load('enterprise');
    expect(old.backup).toMatchObject({ subscription: 'community', pbsSubscription: 'community' });
    expect(old.cluster.compute.socketsPerNode).toBe(1);
    expect(load('no-subscription').backup.pbsSubscription).toBe('none');
  });

  it('turns the cores per server of an older project into cores per CPU', () => {
    const load = (compute: object) => {
      const raw = structuredClone(createDefaultProject());
      const rest = { ramPerNodeGb: 256, plannedVcpu: 0, plannedRamGb: 0 };
      raw.config.cluster.compute = { ...rest, ...compute } as never;
      return ProjectDataSchema.parse(raw).config;
    };
    expect(load({ coresPerNode: 32 }).cluster.compute).toMatchObject({
      coresPerSocket: 32,
      socketsPerNode: 1,
    });
    const two = load({ coresPerNode: 64, socketsPerNode: 2 });
    expect(two.cluster.compute.coresPerSocket).toBe(32);
    expect(coresPerServer(two)).toBe(64);
    expect(two.cluster.compute).not.toHaveProperty('coresPerNode');
  });

  it('counts the cores of every CPU in the vCPU ratio', () => {
    const c = plan();
    Object.assign(c.cluster.compute, { coresPerSocket: 16, plannedVcpu: 192 });
    expect(computeSizing(c).vcpuRatio).toBe(2); // 192 vCPUs on 3 servers × 2 × 16 cores
  });

  it('writes prices in the language of the plan', () => {
    expect(formatEuro(1110, 'en')).toBe('€1,110');
    expect(formatEuro(1110, 'de')).toMatch(/^1\.110\s€$/);
  });
});

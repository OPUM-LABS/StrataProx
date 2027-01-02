// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import {
  buildDeploymentPlan,
  isDone,
  nodeStepKey,
  planProgress,
  stageProgress,
} from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { roleIp } from '../src/engine/networkRenderer.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const NOW = new Date('2026-12-17T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;

function build(config: ProjectConfig, locale: 'en' | 'de' = 'en') {
  const plan = planNetwork(config);
  return { plan, deployment: buildDeploymentPlan(config, plan, locale) };
}

describe('deployment plan', () => {
  for (const s of SAMPLES) {
    it(`${s.id}: places every checklist step exactly once (per-node steps once per server)`, () => {
      const config = s.build(NOW).config;
      const { plan, deployment } = build(config);
      const ids = generateChecklist(config, plan).map((x) => x.id);
      const shared = [
        ...deployment.prepare,
        ...deployment.cluster,
        ...deployment.verify,
        ...deployment.operate,
      ].map((x) => x.id);
      const perNode = deployment.perNode.map((steps) => steps.map((x) => x.id));
      expect(deployment.perNode).toHaveLength(deployment.nodes.length);
      for (const ns of perNode) expect(ns).toEqual(perNode[0]);
      expect([...shared, ...(perNode[0] ?? [])].sort()).toEqual([...ids].sort());
      // Keys are unique, so ticks never collide.
      const keys = [
        deployment.prepare,
        ...deployment.perNode,
        deployment.cluster,
        deployment.verify,
        deployment.operate,
      ]
        .flat()
        .map((x) => x.key);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it(`${s.id}: builds in German too`, () => {
      const { deployment } = build(s.build(NOW).config, 'de');
      expect(deployment.prepare.length).toBeGreaterThan(0);
    });
  }

  it('gives each server its own interfaces file, install line and keys', () => {
    const config = sample('ceph-3-node');
    const { plan, deployment } = build(config);
    deployment.nodes.forEach((n, i) => {
      const steps = deployment.perNode[i]!;
      const deploy = steps.find((x) => x.id === 'network.deploy')!;
      expect(deploy.key).toBe(nodeStepKey('network.deploy', n.index));
      const file = deploy.files.find((f) => f.name === '/etc/network/interfaces')!;
      expect(file.download).toBe(`interfaces.${n.hostname}`);
      expect(file.code).toContain(roleIp(plan, 'management', n)!);
      const install = steps.find((x) => x.id === 'install.nodes')!;
      expect(install.title).toContain(n.hostname);
      expect(install.commands).toContain(n.fqdn);
      // Only its own values: nobody types the address of another server.
      for (const other of deployment.nodes.filter((o) => o !== n))
        expect(install.commands).not.toContain(other.fqdn);
    });
  });

  it('pings another server, not itself, in the jumbo-frame check', () => {
    const config = sample('ceph-3-node');
    const { plan, deployment } = build(config);
    deployment.nodes.forEach((n, i) => {
      const mtu = deployment.perNode[i]!.find((x) => x.id === 'network.mtu');
      if (!mtu) return;
      const own = plan.assignments
        .map((a) => roleIp(plan, a.role, n))
        .filter((ip): ip is string => ip !== null);
      for (const ip of own) expect(mtu.commands).not.toContain(` ${ip}`);
    });
  });

  it('puts FRR files on each server (PVE 8) but the SDN fabric in the cluster stage (PVE 9)', () => {
    const pve9 = sample('mesh-3-node');
    pve9.meta.pveVersion = 9;
    const nine = build(pve9).deployment;
    expect(nine.perNode[0]!.some((x) => x.id === 'network.mesh')).toBe(false);
    const fabric = nine.cluster.find((x) => x.id === 'network.mesh')!;
    expect(fabric.files).toHaveLength(1);
    // After cluster formation, before storage.
    const ids = nine.cluster.map((x) => x.id);
    expect(ids.indexOf('network.mesh')).toBeGreaterThan(ids.indexOf('cluster.create'));
    expect(ids.indexOf('network.mesh')).toBeLessThan(ids.indexOf('storage.ceph-install'));

    const pve8 = sample('mesh-3-node');
    pve8.meta.pveVersion = 8;
    const eight = build(pve8).deployment;
    const mesh = eight.perNode[1]!.find((x) => x.id === 'network.mesh')!;
    expect(mesh.files.map((f) => f.download)).toEqual([
      `frr.conf.${eight.nodes[1]!.hostname}`,
      `frr-daemons.${eight.nodes[1]!.hostname}.sh`,
    ]);
  });

  it('embeds the port plan and the QDevice guide where they are needed', () => {
    const { deployment } = build(sample('ceph-3-node'));
    expect(deployment.prepare.find((x) => x.id === 'prep.switches')?.embed).toBe('network-matrix');
    const two = sample('homelab-2-node');
    two.cluster.qdevice = 'available';
    const cl = build(two).deployment.cluster;
    expect(cl.find((x) => x.id === 'cluster.qdevice')?.embed).toBe('qdevice-guide');
  });

  it('counts ticks per server and keeps old, node-less ticks', () => {
    const { deployment } = build(sample('ceph-3-node'));
    const state = {
      [nodeStepKey('network.deploy', 1)]: true,
      'repos.upgrade': true, // ticked before ticks were per server
      [nodeStepKey('repos.upgrade', 2)]: false,
    };
    expect(isDone(state, nodeStepKey('repos.upgrade', 1))).toBe(true);
    expect(isDone(state, nodeStepKey('repos.upgrade', 2))).toBe(false);
    expect(isDone(state, nodeStepKey('network.deploy', 2))).toBe(false);
    const node = stageProgress(deployment, 'node', state);
    expect(node.done).toBe(1 + 2); // deploy on pve1, upgrade on pve1 and pve3
    expect(planProgress(deployment, state).done).toBe(node.done);
  });
});

describe('deployment plan per-server wording and files', () => {
  it('speaks about this server, not every node', () => {
    for (const locale of ['en', 'de'] as const) {
      const { deployment } = build(sample('ceph-3-node'), locale);
      for (const steps of deployment.perNode) {
        const text = steps.map((s) => `${s.title} ${s.detail}`).join('\n');
        expect(text).not.toMatch(/every node|each node|jedem Knoten|jeden Knoten|jedes Knotens/);
      }
    }
  });

  it('shows the PVE 9 repository files as files', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    config.backup.repository = 'no-subscription';
    const repos = build(config).deployment.perNode[0]!.find((s) => s.id === 'repos.configure')!;
    expect(repos.files.map((f) => f.name)).toEqual([
      '/etc/apt/sources.list.d/proxmox.sources',
      '/etc/apt/sources.list.d/ceph.sources',
    ]);
    expect(repos.files[0]!.code).toContain('Components: pve-no-subscription');
    expect(repos.commands).not.toContain('Types: deb');
  });
});

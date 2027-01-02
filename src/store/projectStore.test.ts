// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StateStorage } from 'zustand/middleware';
import { describe, expect, it } from 'vitest';
import type { FailureScenario } from '../engine/failures.ts';
import { createDefaultProject } from '../model/defaults.ts';
import { useFailure } from './failureStore.ts';
import {
  BACKUP_KEY,
  STORAGE_KEY,
  createProjectStore,
  normalizeCluster,
  pickProjectData,
} from './projectStore.ts';

function memoryStorage(
  initial: Record<string, string> = {},
): StateStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

const clock = () => new Date('2026-06-01T12:00:00Z');

describe('normalizeCluster', () => {
  const base = createDefaultProject().config.cluster;

  it('switching to standalone forces one node', () => {
    expect(normalizeCluster(base, { deployment: 'standalone' }).nodeCount).toBe(1);
  });
  it('switching back to cluster picks three nodes', () => {
    const standalone = normalizeCluster(base, { deployment: 'standalone' });
    expect(normalizeCluster(standalone, { deployment: 'cluster' }).nodeCount).toBe(3);
  });
  it('setting the node count updates the deployment type', () => {
    expect(normalizeCluster(base, { nodeCount: 1 }).deployment).toBe('standalone');
    const standalone = normalizeCluster(base, { deployment: 'standalone' });
    expect(normalizeCluster(standalone, { nodeCount: 4 }).deployment).toBe('cluster');
  });
  it('clamps the node count', () => {
    expect(normalizeCluster(base, { nodeCount: 100 }).nodeCount).toBe(32);
  });
});

describe('project store', () => {
  it('updates sections and bumps updatedAt', () => {
    const store = createProjectStore(memoryStorage(), clock);
    store.getState().updateStorage({ primary: 'zfs-replication' });
    store.getState().updateSwitch({ lacp8023ad: false });
    store.getState().updateVlan('storage', { id: 33 });
    const { config } = store.getState();
    expect(config.storage.primary).toBe('zfs-replication');
    expect(config.network.switch).toEqual({
      vlan8021q: true,
      lacp8023ad: false,
      redundantSwitches: true,
      portsPerSwitch: 0,
    });
    expect(config.network.addressing.vlans.storage).toEqual({ id: 33, subnet: '10.10.32.0/24' });
    expect(config.meta.updatedAt).toBe('2026-06-01T12:00:00.000Z');
  });

  it('never removes the last NIC group', () => {
    const store = createProjectStore(memoryStorage(), clock);
    store.getState().removeNicGroup(0);
    store.getState().removeNicGroup(0);
    expect(store.getState().config.network.nicGroups).toHaveLength(1);
  });

  it('moves port assignments and per-node names up when a NIC group is removed', () => {
    const store = createProjectStore(memoryStorage(), clock);
    const s = store.getState();
    s.updateNicGroup(0, { count: 2 });
    s.addNicGroup({ count: 2, speed: '10G' });
    s.addNicGroup({ count: 1, speed: '25G' });
    s.setNodeNicName(1, 2, 0, 'ens1f0');
    s.setPortLayout([
      { ports: ['0.0', '1.0'], roles: ['management'] },
      { ports: ['1.1', '2.0'], roles: ['frontend'] },
      { ports: ['1.0'], roles: [] },
    ]);
    store.getState().removeNicGroup(1);
    const { network } = store.getState().config;
    expect(network.portLayout).toEqual([
      { ports: ['0.0'], roles: ['management'] },
      { ports: ['1.0'], roles: ['frontend'] },
    ]);
    expect(network.nodeNicNames?.['1']).toEqual([[], ['ens1f0']]);
    store.getState().setPortLayout(undefined);
    expect('portLayout' in store.getState().config.network).toBe(false);
  });

  it('accepts and revokes risks', () => {
    const store = createProjectStore(memoryStorage(), clock);
    store
      .getState()
      .acceptRisk('ceph.min-nodes', { reason: '  Lab only  ', fingerprint: 'nodes=2' });
    expect(store.getState().riskAcceptances['ceph.min-nodes']).toEqual({
      reason: 'Lab only',
      fingerprint: 'nodes=2',
      acceptedAt: '2026-06-01T12:00:00.000Z',
    });
    store.getState().revokeRisk('ceph.min-nodes');
    expect(store.getState().riskAcceptances).toEqual({});
  });

  it('starts cleanly on a first visit with nothing stored', () => {
    const store = createProjectStore(memoryStorage(), clock);
    expect(store.getState().restoreError).toBeNull();
    expect(store.getState().config.cluster.nodeCount).toBe(3);
  });

  it('persists to storage and restores into a new store', () => {
    const storage = memoryStorage();
    const first = createProjectStore(storage, clock);
    first.getState().updateCluster({ nodeCount: 5 });
    first.getState().setChecklistStep('install.iso', true);

    const second = createProjectStore(storage, clock);
    expect(second.getState().config.cluster.nodeCount).toBe(5);
    expect(second.getState().checklistState).toEqual({ 'install.iso': true });
    expect(second.getState().restoreError).toBeNull();
  });

  it('only persists project data, not actions or UI flags', () => {
    const storage = memoryStorage();
    createProjectStore(storage, clock).getState().updateCluster({ nodeCount: 4 });
    const saved = JSON.parse(storage.data[STORAGE_KEY]!);
    expect(Object.keys(saved.state).sort()).toEqual([
      'checklistState',
      'config',
      'guests',
      'riskAcceptances',
      'servers',
    ]);
  });

  it('falls back to defaults and backs up corrupt stored data', () => {
    const corrupt = JSON.stringify({ state: { config: { cluster: 'broken' } }, version: 1 });
    const storage = memoryStorage({ [STORAGE_KEY]: corrupt });
    const store = createProjectStore(storage, clock);
    expect(store.getState().config.cluster.nodeCount).toBe(3);
    // Only the technical reason is stored; the UI words the message in its language.
    expect(store.getState().restoreError).toMatch(/cluster/);
    expect(JSON.parse(storage.data[BACKUP_KEY]!)).toEqual({ config: { cluster: 'broken' } });
  });

  it('refuses data from a newer schema version without crashing', () => {
    const future = JSON.stringify({ state: pickProjectData(createDefaultProject()), version: 99 });
    const storage = memoryStorage({ [STORAGE_KEY]: future });
    const store = createProjectStore(storage, clock);
    expect(store.getState().restoreError).toMatch(/newer StrataProx/);
    expect(storage.data[BACKUP_KEY]).toBeDefined();
  });

  it('loadProject replaces everything', () => {
    const store = createProjectStore(memoryStorage(), clock);
    const imported = createDefaultProject(clock());
    imported.config.meta.name = 'Imported';
    imported.checklistState = { a: true };
    store.getState().loadProject(imported);
    expect(pickProjectData(store.getState())).toEqual(imported);
  });

  it('resetProject leaves nothing of the old project, an open change included', () => {
    const store = createProjectStore(memoryStorage(), clock);
    store.getState().startChange('Add a server');
    store.getState().setFollows('0123456789abcdef');
    store.getState().setChecklistStep('change.a', true);
    expect(store.getState().change).toBeDefined();
    store.getState().resetProject();
    const fresh = createDefaultProject(clock());
    const left = pickProjectData(store.getState());
    expect(left.change).toBeUndefined();
    expect(left.follows).toBeUndefined();
    expect(left.checklistState).toEqual({});
    expect(left.servers).toEqual(fresh.servers);
  });

  it('a new or loaded project starts without a simulated failure', () => {
    const store = createProjectStore(memoryStorage(), clock);
    const scenario = { kind: 'node', node: 1 } as unknown as FailureScenario;
    useFailure.getState().setScenario(scenario);
    store.getState().resetProject();
    expect(useFailure.getState().scenario).toBeNull();
    useFailure.getState().setScenario(scenario);
    store.getState().loadProject(createDefaultProject(clock()));
    expect(useFailure.getState().scenario).toBeNull();
  });
});

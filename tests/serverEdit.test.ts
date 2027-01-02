// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { derive } from '../src/model/derive.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerFacts } from '../src/model/serverFacts.ts';
import { serverParts, withoutServers } from '../src/model/serverEdit.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** Four servers, each with something of its own under its number. */
function design(): ProjectConfig {
  const c = createDefaultConfig();
  c.cluster.nodeCount = 4;
  c.network.naming.own = { '3': 'gamma' };
  c.network.nodeNicNames = { '2': [['eno2']], '4': [['eno4']] };
  c.cluster.compute.nodes = { '4': { coresPerSocket: 8, socketsPerNode: 1, ramPerNodeGb: 64 } };
  c.rooms.servers = ['a', 'a', 'b', 'b'];
  c.order = { models: { 'server-2': 'Second', 'server-3': 'Third' } };
  c.power.watts = { 'server-4': 400 };
  c.storage.zfs.nodes = { '2': { disks: 4, sizeTb: 1.92, media: 'ssd' } };
  return c;
}
const hosts = (c: ProjectConfig) => allNodes(c).map((n) => n.hostname);
const addresses = (c: ProjectConfig) => {
  const plan = planNetwork(c);
  return allNodes(c).map((n) => roleIp(plan, 'management', n));
};

describe('what was set for one server', () => {
  it('is listed, and nothing for a server like the others', () => {
    const c = design();
    expect(serverParts(c, 1)).toEqual([]);
    expect(serverParts(c, 2)).toEqual(['model', 'disks', 'ports']);
    expect(serverParts(c, 3)).toEqual(['name', 'model', 'room']);
    expect(serverParts(c, 4)).toEqual(['hardware', 'ports', 'room', 'watts']);
    expect(serverParts(createDefaultConfig(), 3)).toEqual([]);
  });
});

describe('without a server', () => {
  it('in the middle, the others keep their names, addresses and settings', () => {
    const c = design();
    const next = withoutServers(c, [2]);
    expect(ProjectConfigSchema.parse(next)).toEqual(next);
    expect(hosts(next)).toEqual(['pve1', 'gamma', 'pve4']);
    const [a, , g, d] = addresses(c);
    expect(addresses(next)).toEqual([a, g, d]);
    expect(next.network.nodeNicNames).toEqual({ '3': [['eno4']] });
    expect(next.cluster.compute.nodes!['3']!.ramPerNodeGb).toBe(64);
    expect(next.rooms.servers).toEqual(['a', 'b', 'b']);
    expect(next.order!.models).toEqual({ 'server-2': 'Third' });
    expect(next.power.watts).toEqual({ 'server-3': 400 });
    expect(next.storage.zfs.nodes).toEqual({});
  });

  it('nothing of it comes back with the next one', () => {
    const next = withoutServers(design(), [4]);
    expect(JSON.stringify(next)).not.toContain('eno4');
    const more = { ...next, cluster: { ...next.cluster, nodeCount: 4 } };
    expect(serverParts(more, 4)).toEqual([]);
  });

  it('several at once, down to one; never the last one', () => {
    const c = design();
    const one = withoutServers(c, [1, 2, 4]);
    expect(hosts(one)).toEqual(['gamma']);
    expect(one.cluster.deployment).toBe('standalone');
    expect(withoutServers(c, [1, 2, 3, 4])).toBe(c);
    expect(withoutServers(c, [9])).toBe(c);
  });
});

describe('taking a server away on the page', () => {
  const opened = () => {
    const store = createProjectStore();
    const project = createDefaultProject();
    const facts = (host: string): ServerFacts => ({
      ...{ collectedAt: '2026-12-27T10:00:00Z', host, fqdn: host, pveVersion: '9.1.2' },
      hardware: { vendor: '', product: '', serial: '', board: '', bios: '' },
      ...{ cpu: null, memGib: null, uefi: true, virtualization: true, iommu: true },
      ...{ nics: [], disks: [], management: null, dns: null, bootDisk: null, cluster: null },
      ...{ ceph: false, storages: [], repository: null, live: structuredClone(EMPTY_LIVE) },
      guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
    });
    store.getState().loadProject({
      ...project,
      config: { ...design(), meta: project.config.meta },
      servers: { '2': facts('pve2'), '3': facts('gamma') },
      checklistState: { 'setup.x@2': true, 'setup.x@3': true, 'setup.x@4': false },
    });
    let ms = 0;
    const history = createDesignHistory(
      store,
      () => 'servers',
      () => new Date((ms += 1000)),
    );
    return { s: store.getState, history };
  };

  it('takes along what was read and ticked, and undo brings all of it back', () => {
    const { s, history } = opened();
    const before = structuredClone({ c: s().config, r: s().servers, t: s().checklistState });
    s().removeServers([2]);
    expect(hosts(s().config)).toEqual(['pve1', 'gamma', 'pve4']);
    expect(Object.values(s().servers).map((f) => f.host)).toEqual(['gamma']);
    expect(Object.keys(s().servers)).toEqual(['2']);
    expect(s().checklistState).toEqual({ 'setup.x@2': true, 'setup.x@3': false });
    expect(history.undo()).toBe('servers');
    const { meta } = before.c;
    expect({ ...s().config, meta }).toEqual(before.c);
    expect(s().servers).toEqual(before.r);
    expect(s().checklistState).toEqual(before.t);
    history.redo();
    expect(hosts(s().config)).toEqual(['pve1', 'gamma', 'pve4']);
  });

  it('a read in between ends the way back for it, not for the rest', () => {
    const { s, history } = opened();
    s().updateNetwork({ lldp: true });
    s().removeServers([2]);
    s().forgetServer(2);
    expect(history.undo()).toBeNull();
  });

  it('never happens like that on a cluster that runs', () => {
    const { s } = opened();
    const project = createDefaultProject();
    const config = { ...design(), meta: { ...project.config.meta, running: true } };
    s().loadProject({ ...project, config });
    s().removeServers([2]);
    expect(s().config.cluster.nodeCount).toBe(4);
    s().startRemoval('Remove pve2', 2);
    expect(s().change).toMatchObject({ name: 'Remove pve2', moved: 2 });
  });
});

describe('a QDevice with an odd number of servers', () => {
  it('leaves no server to fail once it is gone, as the page says', () => {
    for (const nodeCount of [3, 5, 7]) {
      const c = createDefaultConfig();
      Object.assign(c.cluster, { nodeCount, qdevice: 'available' });
      const d = derive(c);
      expect(d.qdeviceVotes).toBe(nodeCount - 1);
      // All servers without its votes: just enough, and one less is too few.
      expect(d.quorum).toBe(nodeCount);
      c.cluster.qdevice = 'none';
      expect(derive(c).toleratedNodeFailures).toBe(Math.floor((nodeCount - 1) / 2));
    }
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planDevices, withDeviceAddresses } from '../src/engine/addressPlan.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { deviceCables } from '../src/engine/cables.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { clusterFit } from '../src/engine/clusterFit.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { renderClusterFw } from '../src/engine/firewall.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { rackDevices } from '../src/engine/rackPlan.ts';
import { simulateSwitchFailure } from '../src/engine/switchFailure.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { roomInUse } from '../src/model/derive.ts';
import { withDeviceRoom } from '../src/model/roomEdit.ts';
import {
  ProjectConfigSchema,
  type ManagerConfig,
  type ProjectConfig,
} from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const design = (manager?: ManagerConfig): ProjectConfig => {
  const c = createDefaultConfig();
  if (manager) c.manager = manager;
  return c;
};
const HERE: ManagerConfig = { place: 'own', address: '10.10.10.8' };
const steps = (c: ProjectConfig) =>
  generateChecklist(c, planNetwork(c)).filter((s) => s.id.startsWith('monitoring.manager'));

describe('the Datacenter Manager', () => {
  it('is nowhere as long as nobody wants one', () => {
    const c = design();
    expect(c.manager).toBeUndefined();
    expect(steps(c)).toEqual([]);
    expect(renderClusterFw(c, planNetwork(c))).not.toContain('manager]');
    expect(buildTopology(c, planNetwork(c)).boxes.map((b) => b.id)).not.toContain('pdm');
    expect(ProjectConfigSchema.parse(JSON.parse(JSON.stringify(c))).manager).toBeUndefined();
  });

  it('is a machine with a cable, a place, an address and a line on the order list', () => {
    const c = design({ place: 'own', address: '' });
    const plan = planNetwork(c);
    expect(deviceCables(c, plan)).toContainEqual(expect.objectContaining({ key: 'pdm', count: 1, speed: '1G' })); // prettier-ignore
    expect(rackDevices(c).find((d) => d.key === 'pdm')).toMatchObject({ kind: 'other', room: 'a' });
    expect(billOfMaterials(c, plan).map((l) => l.id)).toContain('pdm');
    const device = planDevices(c, plan).find((d) => d.key === 'pdm')!;
    expect(device.network?.role).toBe('management');
    expect(device.suggestion).toBeTruthy();
    const set = withDeviceAddresses(c, [{ ref: device.ref, address: device.suggestion! }]);
    expect(set.manager!.address).toBe(device.suggestion);
    const topo = buildTopology(c, plan);
    expect(topo.boxes.find((b) => b.id === 'pdm')?.dashed).toBeFalsy();
    expect(topo.edges.some((l) => l.id === 'pdm-link')).toBe(true);
  });

  it('is only drawn when it is a VM or stands somewhere else', () => {
    for (const place of ['vm', 'elsewhere'] as const) {
      const c = design({ place, address: '10.10.10.8' });
      const plan = planNetwork(c);
      expect(deviceCables(c, plan).map((d) => d.key)).not.toContain('pdm');
      expect(rackDevices(c).map((d) => d.key)).not.toContain('pdm');
      expect(billOfMaterials(c, plan).map((l) => l.id)).not.toContain('pdm');
      const topo = buildTopology(c, plan);
      expect(topo.boxes.find((b) => b.id === 'pdm')?.dashed).toBe(true);
      expect(topo.edges.some((l) => l.id === 'pdm-link')).toBe(false);
    }
  });

  it('is installed where it is new, and the cluster is added to it everywhere', () => {
    const ids = (place: ManagerConfig['place']) => steps(design({ place, address: '' })).map((s) => s.id); // prettier-ignore
    expect(ids('own')).toEqual(['monitoring.manager-install', 'monitoring.manager-connect']);
    expect(ids('vm')).toEqual(ids('own'));
    expect(ids('elsewhere')).toEqual(['monitoring.manager-connect']);
    expect(steps(design(HERE))[1]!.detail).toContain('https://10.10.10.8:8443');
  });

  it('may reach the servers once it has an address', () => {
    const fw = (c: ProjectConfig) => renderClusterFw(c, planNetwork(c));
    expect(fw(design(HERE))).toMatch(/\[IPSET manager\][^[]*10\.10\.10\.8/);
    expect(fw(design(HERE))).toContain('-source +manager -p tcp -dport 8006');
    expect(fw(design({ place: 'own', address: '' }))).not.toContain('+manager');
  });

  it('moves to another room, and its loss stops nothing', () => {
    const c = withDeviceRoom(design(HERE), 'pdm', 'b');
    expect(c.manager!.room).toBe('b');
    expect(roomInUse(c, 'b')).toBe(true);
    const one = design(HERE);
    const said = simulateSwitchFailure(one, planNetwork(one), [0]).effects.filter((e) => e.text.includes('Datacenter Manager')); // prettier-ignore
    expect(said.map((e) => e.severity)).toEqual(['info']);
  });

  it('is a step of a change on a running cluster, and so is its end', () => {
    const change = (before: ProjectConfig, target: ProjectConfig) =>
      buildChangePlan(target, { name: 't', startedAt: '2026-12-28T10:00:00Z', before }).change;
    const added = change(design(), design(HERE)).map((s) => s.id);
    expect(added.some((id) => id.includes('monitoring.manager-connect'))).toBe(true);
    const gone = change(design(HERE), design());
    expect(gone.map((s) => s.id)).toContain('change.setting.managerOff');
    expect(gone.find((s) => s.id === 'change.setting.managerOff')!.commands).toContain('pveum user token remove'); // prettier-ignore
  });

  it('is one device when two clusters of a customer use the same', () => {
    const other = design(HERE);
    const mine = design({ place: 'elsewhere', address: HERE.address });
    const doubled = clusterFit([{ id: 'a', name: 'A', config: other, guestIds: [] }, { id: 'b', name: 'B', config: mine, guestIds: [] }], 'lan').find((f) => f.kind === 'address'); // prettier-ignore
    expect(doubled!.items.map((i) => i.what)).not.toContain(HERE.address);
  });

  it('is noticed by its token when a cluster is read', () => {
    const read = (id: string) => {
      const servers = fakeCluster();
      servers[0]!.cluster.access = { users: [], groups: [], roles: [], acl: [], pools: [], tokens: [{ id, privsep: false }], realms: [] }; // prettier-ignore
      const r = importCluster(servers as never, createDefaultProject());
      if (!r.ok) throw new Error('not read');
      return r.project.config.manager;
    };
    expect(read('root@pam!pdm-admin')).toEqual({ place: 'elsewhere', address: '' });
    expect(read('root@pam!backup')).toBeUndefined();
  });
});

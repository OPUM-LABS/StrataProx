// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  addressCsv,
  addressList,
  deviceConflicts,
  deviceField,
  outsideDevices,
  planDevices,
  subnetProblems,
  withDeviceAddresses,
} from '../src/engine/addressPlan.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const devices = (c: ProjectConfig) => planDevices(c, planNetwork(c));
const commands = (c: ProjectConfig) =>
  generateChecklist(c, planNetwork(c))
    .map((s) => s.commands ?? '')
    .join('\n');
const acceptAll = (c: ProjectConfig) =>
  withDeviceAddresses(
    c,
    devices(c).flatMap((d) => (d.suggestion ? [{ ref: d.ref, address: d.suggestion }] : [])),
  );
const ruleIds = (c: ProjectConfig) => evaluate(c, {}).findings.map((f) => f.ruleId);

/** Two servers with a witness, a NAS, an extra NVMe/TCP SAN and a PBS. */
function mixed(): ProjectConfig {
  const c = cleanConfig(nodes(2, { qdevice: 'available' }));
  c.storage.primary = 'shared-file';
  c.storage.extra = [{ ...newExtraStorage(c, 'shared-block'), blockProtocol: 'nvme-tcp' }];
  return c;
}

describe('IP plan', () => {
  it('suggests a different free address for every device, outside the server range', () => {
    const c = mixed();
    const list = devices(c);
    expect(list.map((d) => d.key)).toEqual(['qdevice', 'pbs', 'main', 'extra-0-0', 'extra-0-1']);
    const ips = list.map((d) => d.suggestion);
    expect(ips[0]).toBe('10.10.10.5');
    expect(new Set(ips).size).toBe(5);
    expect(ips.every((ip) => ip && Number(ip.split('.')[3]) < 11)).toBe(true);
    expect(list.every((d) => d.address === '')).toBe(true);
  });

  it('keeps placeholders in the commands until an address is accepted', () => {
    const c = mixed();
    expect(commands(c)).toContain('--server <NAS-IP>');
    expect(commands(c)).toContain('--server <PBS-IP>');
    expect(commands(c)).toContain('<QDEVICE-IP>');
    const done = acceptAll(c);
    const text = commands(done);
    expect(text).not.toMatch(/<(NAS-IP|PBS-IP|QDEVICE-IP|PORTAL-IP|SAN2-PORTAL)/);
    const [witness, pbs, nas, p1, p2] = devices(done).map((d) => d.address);
    expect(text).toContain(`pvecm qdevice setup ${witness}`);
    expect(text).toContain(`--server ${pbs} --datastore store1`);
    expect(text).toContain(`pvesm add nfs nas-vm --server ${nas} `);
    expect(text).toContain(`-a ${p1} -s 8009`);
    expect(text).toContain(`-a ${p2} -s 8009`);
    expect(c.backup.pbsAddress).toBe(''); // the input is not changed
  });

  it('follows the devices: a mirrored iSCSI SAN has a portal per array, FC has none', () => {
    const c = cleanConfig(nodes(2));
    c.backup.solution = 'none';
    c.storage.primary = 'shared-block';
    c.storage.sanMirror.mode = 'metro';
    expect(devices(c).map((d) => d.label)).toEqual([
      'SAN san-lvm (array A), portal',
      'SAN san-lvm (array B), portal',
    ]);
    c.storage.sharedBlockProtocol = 'fc';
    expect(devices(c)).toEqual([]);
  });

  it('suggests nothing for a backup server at another site', () => {
    const c = cleanConfig();
    c.backup.pbsPlacement = 'remote';
    expect(devices(c)).toMatchObject([{ key: 'pbs', network: null, suggestion: null }]);
    c.backup.pbsAddress = '192.0.2.7';
    expect(outsideDevices(c, planNetwork(c))).toEqual([]);
    expect(addressList(c, planNetwork(c)).at(-1)).toMatchObject({
      address: '192.0.2.7',
      network: null,
    });
  });

  it('lists every address once, and marks suggestions', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const rows = addressList(c, planNetwork(c));
      expect(new Set(rows.map((r) => r.address)).size).toBe(rows.length);
      expect(subnetProblems(c, planNetwork(c))).toEqual([]);
      expect(deviceConflicts(c, planNetwork(c))).toEqual([]);
    }
    const c = mixed();
    const csv = addressCsv(c, planNetwork(c), 'en');
    expect(csv).toContain('10.10.10.5,QDevice (witness),,Management,');
    expect(csv).toMatch(/10\.10\.10\.5,.*,suggested\r\n/);
    expect(csv).toMatch(/10\.10\.99\.11,pve1,BMC,Remote maintenance/);
    expect(addressCsv(acceptAll(c), planNetwork(c), 'en')).not.toContain('suggested');
    const step = buildDeploymentPlan(c, planNetwork(c)).prepare.find(
      (s) => s.id === 'prep.dns-ntp',
    )!;
    expect(step.files.map((f) => f.name)).toEqual(['ip-addresses.csv']);
  });

  it('reports an address used twice', () => {
    const c = mixed();
    expect(ruleIds(c)).not.toContain('network.address-conflict');
    c.backup.pbsAddress = '10.10.10.12'; // pve2
    expect(deviceConflicts(c, planNetwork(c))).toEqual([
      { key: 'pbs', address: '10.10.10.12', device: 'Proxmox Backup Server', other: 'pve2' },
    ]);
    expect(ruleIds(c)).toContain('network.address-conflict');
    // Its button leads to the address that was entered, not to the first of the table.
    const finding = evaluate(c).findings.find((f) => f.ruleId === 'network.address-conflict')!;
    expect(finding.field).toBe(deviceField('pbs'));
    c.backup.pbsAddress = '10.10.10.1';
    expect(deviceConflicts(c, planNetwork(c))).toMatchObject([{ other: 'Gateway' }]);
  });

  it('lets the witness run on the backup server', () => {
    const c = mixed();
    c.cluster.qdeviceAddress = '10.10.10.5';
    c.backup.pbsAddress = '10.10.10.5';
    expect(deviceConflicts(c, planNetwork(c))).toEqual([]);
  });

  it('warns about a device outside its network, but not about the witness', () => {
    const c = mixed();
    c.cluster.qdeviceAddress = '192.0.2.9';
    expect(ruleIds(c)).not.toContain('network.address-outside');
    c.storage.sharedAddresses = ['192.0.2.10'];
    expect(outsideDevices(c, planNetwork(c)).map((d) => d.key)).toEqual(['main']);
    expect(ruleIds(c)).toContain('network.address-outside');
  });

  it('reports subnets and a gateway that do not fit together', () => {
    const codes = (patch: (a: ProjectConfig['network']['addressing']) => void) => {
      const c = cleanConfig();
      patch(c.network.addressing);
      const codes = subnetProblems(c, planNetwork(c)).map((p) => p.code);
      expect(ruleIds(c).includes('network.subnets')).toBe(codes.length > 0);
      return codes;
    };
    expect(codes(() => {})).toEqual([]);
    expect(codes((a) => (a.vlans.corosync0.subnet = a.vlans.management.subnet))).toEqual([
      'overlap',
    ]);
    expect(codes((a) => (a.gateway = '192.0.2.1'))).toEqual(['gatewayOutside']);
    expect(codes((a) => (a.gateway = '10.10.10.12'))).toEqual(['gatewayIsServer']);
    expect(codes((a) => (a.vlans.corosync0.subnet = '10.10.20.0/29'))).toEqual(['serversDontFit']);
  });

  it('reports a NAS in the subnet of a Ceph full mesh: one address on two interfaces', () => {
    const c = cleanConfig();
    c.storage.storageTopology = 'full-mesh';
    c.storage.extra = [newExtraStorage(c, 'shared-file')];
    expect(subnetProblems(c, planNetwork(c))).toEqual([]); // the defaults differ
    const { vlans } = c.network.addressing;
    vlans.storage = { ...vlans.cephPublic }; // the defaults before v1.15
    expect(subnetProblems(c, planNetwork(c))).toEqual([
      { code: 'overlap', a: 'storage', b: 'cephPublic' },
    ]);
    // Switched, both use one interface and share its address: no conflict.
    c.storage.storageTopology = 'switched';
    expect(subnetProblems(c, planNetwork(c))).toEqual([]);
  });

  it('loads projects from before the IP plan and keeps their witness address', () => {
    const raw = JSON.parse(JSON.stringify(createDefaultProject())) as {
      config: { backup: object; storage: object; cluster: object };
    };
    Object.assign(raw.config.cluster, { qdeviceAddress: '10.10.10.5' });
    Reflect.deleteProperty(raw.config.backup, 'pbsAddress');
    Reflect.deleteProperty(raw.config.storage, 'sharedAddresses');
    const { config } = ProjectDataSchema.parse(raw);
    expect(config.cluster.qdeviceAddress).toBe('10.10.10.5');
    expect(config.backup.pbsAddress).toBe('');
    expect(config.storage.sharedAddresses).toEqual([]);
  });
});

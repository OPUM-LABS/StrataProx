// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { addressList } from '../src/engine/addressPlan.ts';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { bgpControllerId } from '../src/engine/sdnGenerator.ts';
import {
  applyServer,
  compareServer,
  inferPattern,
  matchNode,
  serversNamed,
} from '../src/engine/serverImport.ts';
import { deviceList } from '../src/engine/deviceList.ts';
import { rackDevices } from '../src/engine/rackPlan.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { SEARCH_FIELDS } from '../src/engine/searchFields.ts';
import { nameKeyOf, namesTarget } from '../src/engine/topologySigns.ts';
import {
  deviceName,
  deviceNames,
  nameableDevices,
  roomSlug,
  withDeviceName,
  withPattern,
} from '../src/model/naming.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { NamePatternSchema, ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerFacts } from '../src/model/serverFacts.ts';

const config = (pattern: string, nodes = 3): ProjectConfig => {
  const c = createDefaultConfig(new Date('2026-12-19T12:00:00Z'));
  c.cluster.nodeCount = nodes;
  Object.assign(c.network, withPattern(c.network, pattern));
  return c;
};
const names = (c: ProjectConfig) => allNodes(c).map((n) => n.hostname);

function server(host: string): ServerFacts {
  return {
    collectedAt: '2026-12-19T10:00:00Z',
    host,
    fqdn: `${host}.home.arpa`,
    hardware: { vendor: '', product: '', serial: '', board: '', bios: '' },
    pveVersion: '9.1.2',
    cpu: null,
    memGib: null,
    uefi: true,
    virtualization: true,
    iommu: true,
    nics: [],
    disks: [],
    management: null,
    dns: null,
    bootDisk: null,
    cluster: null,
    ceph: false,
    storages: [],
    guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
    repository: 'enterprise',
    live: structuredClone(EMPTY_LIVE),
  };
}

/** Reads the servers one after the other, like the wizard does. */
function read(c: ProjectConfig, hosts: string[]): ProjectConfig {
  const known: Record<string, ServerFacts> = {};
  hosts.forEach((h, i) => {
    c = applyServer(c, i + 1, server(h), known);
    known[String(i + 1)] = server(h);
  });
  return c;
}

describe('name pattern', () => {
  it.each([
    ['pve#', ['pve1', 'pve2', 'pve3']],
    ['abc-pve-###', ['abc-pve-001', 'abc-pve-002', 'abc-pve-003']],
    ['pve-hpc-##', ['pve-hpc-01', 'pve-hpc-02', 'pve-hpc-03']],
    ['pve##-prod', ['pve01-prod', 'pve02-prod', 'pve03-prod']],
    ['abc-{type}-##', ['abc-pve-01', 'abc-pve-02', 'abc-pve-03']],
  ])('counts up %s', (pattern, expected) => {
    expect(names(config(pattern))).toEqual(expected);
  });

  it('starts at another number and takes more digits when needed', () => {
    const c = config('pve##');
    c.network.naming.start = 99;
    expect(names(c)).toEqual(['pve99', 'pve100', 'pve101']);
  });

  it('puts the room in the name and numbers across rooms', () => {
    const c = config('{room}-pve##');
    c.rooms.servers = ['a', 'b', 'a'];
    expect(names(c)).toEqual(['a-pve01', 'b-pve02', 'a-pve03']);
    c.rooms.names = ['Zürich DC 1', 'Genève', '', ''];
    expect(names(c)).toEqual(['zuerich-dc-1-pve01', 'geneve-pve02', 'zuerich-dc-1-pve03']);
    expect(roomSlug('().')).toBe('');
  });

  it('lets a single server have its own name', () => {
    const c = config('pve##');
    c.network.naming.own = { '2': 'hypervisor' };
    expect(names(c)).toEqual(['pve01', 'hypervisor', 'pve03']);
  });

  it.each(['pve', 'pve-#-#', '###', '-pve#', 'pve#-', 'PVE#', 'pve_#', '{x}#', '{type}{type}#'])(
    'refuses %s',
    (p) => expect(NamePatternSchema.safeParse(p).success).toBe(false),
  );

  it('keeps the names of projects from before', () => {
    const old = JSON.parse(JSON.stringify(config('node-#'))) as {
      network: Record<string, unknown>;
    };
    delete old.network.naming;
    expect(names(ProjectConfigSchema.parse(old))).toEqual(['node-1', 'node-2', 'node-3']);
  });
});

describe('device names', () => {
  it('needs {type} in the pattern', () => {
    expect(deviceNames(config('abc-pve-###'))).toEqual([]);
    const c = config('abc-{type}-###');
    expect(deviceName(c, 'switch-1')).toBe('abc-sw-002');
    expect(deviceName(c, 'pbs')).toBe('abc-pbs-001');
    c.network.naming.types.sw = 'switch';
    expect(deviceName(c, 'switch-0')).toBe('abc-switch-001');
    const list = addressList(c, planNetwork(c)).map((r) => r.device);
    expect(list).toContain('Proxmox Backup Server · abc-pbs-001');
    expect(list).toContain('Switch A · abc-switch-001');
  });

  it('gives every sample unique names', () => {
    for (const s of SAMPLES) {
      const c = s.build(new Date('2026-12-19T12:00:00Z')).config;
      Object.assign(c.network, withPattern(c.network, '{room}-{type}##'));
      const all = [...names(c), ...deviceNames(c).map((d) => d.name)];
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('reports a name given twice', () => {
    const c = config('pve#');
    const hit = () =>
      evaluate(c, {}).findings.find((f) => f.ruleId === 'network.host-names')?.severity;
    expect(hit()).toBeUndefined();
    c.network.naming.own = { '3': 'pve1' };
    expect(hit()).toBe('critical');
  });
});

describe('a name for every device', () => {
  const NOW = new Date('2026-12-19T12:00:00Z');
  const full = () => {
    const c = SAMPLES.find((s) => s.id === 'san-4-node')!.build(NOW).config;
    c.power.ups = 'two';
    c.storage.sharedBlockProtocol = 'fc';
    return c;
  };

  it('knows all of them, by the names the racks and the diagram use', () => {
    const c = full();
    const keys = nameableDevices(c).map((d) => d.key);
    expect(keys).toEqual(expect.arrayContaining(['switch-0', 'switch-1', 'oob', 'pbs', 'veeam', 'qdevice', 'offsite', 'ups1', 'ups2'])); // prettier-ignore
    for (const s of SAMPLES)
      for (const ups of ['none', 'two'] as const) {
        const x = s.build(NOW).config;
        x.power.ups = ups;
        x.racks = { use: 'existing' };
        const known = new Set(nameableDevices(x).map((d) => d.key));
        const missing = rackDevices(x).filter((d) => d.kind !== 'server' && !known.has(d.key));
        expect(
          missing.map((d) => d.key),
          s.id,
        ).toEqual([]);
        // Each has a label of its own, in both languages.
        for (const l of ['en', 'de'] as const) {
          const labels = deviceList(x, l).map((d) => d.label);
          expect(new Set(labels).size, `${s.id}: ${labels.join(', ')}`).toBe(labels.length);
          for (const d of deviceList(x, l)) expect(d.label).not.toBe(d.key);
        }
        // Every box of the diagram that stands for a device can be named there.
        const topo = buildTopology(x, planNetwork(x), 'en', { width: 1200 });
        const boxes = topo.boxes.map((b) => nameKeyOf(b.id, x)).filter((k) => k !== null);
        expect(boxes.every((k) => known.has(k))).toBe(true);
        expect(boxes).toContain('switch-0');
        for (const n of topo.nodes.filter((n) => n.id.startsWith('node')))
          expect(nameKeyOf(n.id, x)).toMatch(/^server-\d+$/);
      }
  });

  it('leads from the diagram to the setting with all names', () => {
    const fields = new Set(SEARCH_FIELDS.map((f) => `${f.step} ${f.field}`));
    for (const key of ['server-1', 'switch-0', 'ups1']) {
      const { step, field } = namesTarget(key);
      expect(fields).toContain(`${step} ${field}`);
    }
    expect(namesTarget('server-1')).not.toEqual(namesTarget('pbs'));
  });

  it('takes one typed in, without any pattern', () => {
    let c = withDeviceName(full(), 'switch-0', 'Core SW 1');
    c = withDeviceName(c, 'ups1', 'USV links');
    expect(deviceNames(c).map((d) => d.name)).toEqual(['Core SW 1', 'USV links']);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    c.racks = { use: 'existing' };
    const racks = rackDevices(c).map((d) => d.name);
    expect(racks).toEqual(expect.arrayContaining(['Switch A · Core SW 1', 'UPS 1 · USV links']));
    const topo = buildTopology(c, planNetwork(c), 'en', { width: 1200 });
    const box = topo.boxes.find((b) => b.id === 'switch0')!;
    expect(box.title).toBe('Core SW 1');
    expect(box.sub).toMatch(/^Switch A · /);
    // Taken back, nothing is left.
    c = withDeviceName(withDeviceName(c, 'switch-0', ''), 'ups1', '');
    expect(c.network.naming.devices).toBeUndefined();
  });

  it('names a server the same way', () => {
    let c = withDeviceName(config('pve#'), 'server-2', 'web');
    expect(names(c)).toEqual(['pve1', 'web', 'pve3']);
    c = withDeviceName(c, 'server-2', 'pve2');
    expect(c.network.naming.own).toEqual({});
  });

  it('refuses what is no host name where commands use it', () => {
    const ok = (key: string, name: string) =>
      ProjectConfigSchema.safeParse(withDeviceName(full(), key, name)).success;
    expect(ok('pbs', 'backup-1')).toBe(true);
    expect(ok('pbs', 'Backup 1; reboot')).toBe(false);
    expect(ok('qdevice', 'Mini PC')).toBe(false);
    expect(ok('switch-0', 'Mini PC')).toBe(true);
    expect(ok('switch-0', '$(reboot)')).toBe(false);
  });

  it('has a pattern for the devices alone', () => {
    const c = config('pve#');
    c.network.naming.devicePattern = '{type}#';
    expect(names(c)).toEqual(['pve1', 'pve2', 'pve3']);
    expect(deviceName(c, 'switch-1')).toBe('sw2');
    const own = withDeviceName(c, 'switch-1', 'spare');
    expect([deviceName(own, 'switch-0'), deviceName(own, 'switch-1')]).toEqual(['sw1', 'spare']);
  });

  it('keeps the names of the devices when the servers get another pattern', () => {
    const c = config('abc-{type}-##');
    expect(deviceName(c, 'switch-0')).toBe('abc-sw-01');
    Object.assign(c.network, withPattern(c.network, 'pve#'));
    expect(names(c)[0]).toBe('pve1');
    expect(deviceName(c, 'switch-0')).toBe('abc-sw-01');
    c.network.naming.devicePattern = '';
    expect(deviceNames(c)).toEqual([]);
  });

  it('reports the same name whatever its capitals', () => {
    const c = withDeviceName(withDeviceName(full(), 'switch-0', 'Core'), 'switch-1', 'core');
    expect(evaluate(c, {}).findings.some((f) => f.ruleId === 'network.host-names')).toBe(true);
  });

  it('is no edit of a cluster that runs, unless it is a server', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    const c = full();
    c.meta.running = true;
    store.getState().loadProject({ ...createDefaultProject(NOW), config: c });
    store.getState().setDeviceName('switch-0', 'Core');
    expect(store.getState().held).toBeUndefined();
    expect(deviceName(store.getState().config, 'switch-0')).toBe('Core');
    store.getState().setDeviceName('server-1', 'other');
    expect(store.getState().held).toBeDefined();
  });
});

describe('names of existing servers', () => {
  it('finds the pattern in a host name', () => {
    expect(inferPattern('abc-pve-001')).toEqual({ pattern: 'abc-pve-###', number: 1 });
    expect(inferPattern('pve-1')).toEqual({ pattern: 'pve-#', number: 1 });
    expect(inferPattern('pve12', ['pve09'])).toEqual({ pattern: 'pve##', number: 12 });
    // Two numbers: the one that changes counts.
    expect(inferPattern('pve01-dc2', ['pve02-dc2'])).toEqual({ pattern: 'pve##-dc2', number: 1 });
    expect(inferPattern('proxmox')).toBeNull();
  });

  it.each([
    [['abc-pve-001', 'abc-pve-002', 'abc-pve-003']],
    [['pve-hpc-05', 'pve-hpc-06', 'pve-hpc-07']],
    [['pve101', 'pve102', 'pve103']],
    [['pve1', 'hypervisor', 'pve3']],
    [['alpha', 'beta', 'gamma']],
    [['pve1', 'pve2', 'pve7']],
  ])('follows %j', (hosts) => {
    const c = read(config('pve#'), hosts);
    expect(names(c)).toEqual(hosts);
    hosts.forEach((h, i) => {
      expect(matchNode(c, server(h))).toBe(i + 1);
      expect(compareServer(c, i + 1, server(h)).lines.filter((l) => l.text.includes(h))).toEqual(
        [],
      );
    });
  });

  it('keeps a pattern with the room, and gives other names to single servers', () => {
    const c = read(config('{room}-pve##'), ['a-pve01', 'x-pve02']);
    expect(c.network.naming.pattern).toBe('{room}-pve##');
    expect(names(c)).toEqual(['a-pve01', 'x-pve02', 'a-pve03']);
  });

  it('counts the servers behind host names', () => {
    const c = config('pve#');
    expect(serversNamed(c, ['pve1', 'pve4'])).toBe(4);
    expect(serversNamed(c, ['pve05', 'pve06', 'pve07'])).toBe(3);
    expect(serversNamed(c, ['alpha', 'beta'])).toBe(2);
  });
});

it('calls another name a rename, but not an added server', () => {
  const before = config('pve#');
  const more = structuredClone(before);
  more.cluster.nodeCount = 4;
  expect(diffNetwork(before, more).unplanned).not.toContain('rename');
  expect(diffNetwork(before, config('pve##')).unplanned).toContain('rename');
});

it('keeps the number in the BGP controller ID of a long name', () => {
  const ids = [1, 2].map((n) => bgpControllerId(`customer-zuerich-pve-00${n}`));
  expect(ids[0]).not.toBe(ids[1]);
  expect(ids[0]!.length).toBeLessThanOrEqual(20);
});

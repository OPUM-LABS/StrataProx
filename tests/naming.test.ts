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
import { deviceName, deviceNames, roomSlug, withPattern } from '../src/model/naming.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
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

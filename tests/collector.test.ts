// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { serializeProject } from '../src/model/projectFile.ts';
import {
  fileKind,
  installedRamGb,
  parseCollected,
  readCollectorFile,
  readRepository,
} from '../src/engine/collector.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import {
  applyServer,
  compareServer,
  identity,
  matchNode,
  serverMarks,
} from '../src/engine/serverImport.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { STEP_META } from '../src/components/wizard/steps.ts';
import { stepOfField } from '../src/lib/designSteps.ts';
import { WIZARD_STEPS } from '../src/lib/routes.ts';
import { keptAs, readsServers, SERVER_STATES, serverState } from '../src/lib/serverState.ts';
import { parseHash } from '../src/lib/hashNav.ts';
import { hostIp } from '../src/lib/ipv4.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { NIC_SPEED_GBPS } from '../src/model/derive.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';

const facts = (text: string): ServerFacts => {
  const r = parseCollected(text);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

const nodesOf = (c: ProjectConfig) =>
  c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;

/** Collector JSON that server `node` of `config` would produce (fresh install). */
function fakeCollected(config: ProjectConfig, node: number): string {
  const a = config.network.addressing;
  const host = `${a.nodeNamePrefix}${node}`;
  const { coresPerSocket, socketsPerNode, ramPerNodeGb } = config.cluster.compute;
  const part = (name: string, extra: object) => ({ name, type: 'part', ...extra });
  const disk = (name: string, size: number, tran: string, model: string, children?: object[]) => ({
    name,
    size,
    rota: false,
    tran,
    type: 'disk',
    model,
    serial: `SN-${name}`,
    fstype: null,
    mountpoint: null,
    rm: false,
    ...(children ? { children } : {}),
  });
  const boot =
    config.storage.bootDisk === 'zfs-mirror'
      ? ['sda', 'sdb'].map((n) =>
          disk(n, 480e9, 'sata', 'SSD', [part(`${n}3`, { fstype: 'zfs_member' })]),
        )
      : [
          disk('sda', 960e9, 'sas', config.storage.bootDisk === 'hw-raid' ? 'PERC H755' : 'SSD', [
            part('sda3', {
              fstype: 'LVM2_member',
              children: [{ name: 'pve-root', type: 'lvm', fstype: 'ext4', mountpoint: '/' }],
            }),
          ]),
        ];
  const osds: object[] = [];
  if (config.storage.primary === 'ceph') {
    const c = config.storage.ceph;
    const l = c.nodes?.[String(node)] ?? c;
    for (let i = 0; i < l.osdsPerNode; i++)
      osds.push({
        ...disk(
          l.media === 'nvme' ? `nvme${i}n1` : `sd${String.fromCharCode(99 + i)}`,
          Math.round(l.osdSizeTb * 1e12),
          l.media === 'nvme' ? 'nvme' : 'sas',
          'OSD',
        ),
        rota: l.media === 'hdd',
      });
  }
  const mgmt = a.vlans.management!;
  return JSON.stringify({
    strataprox: 'collector',
    version: 1,
    collectedAt: '2026-12-18T10:00:00Z',
    system: {
      hostname: host,
      fqdn: `${host}.${a.domain}`,
      pveversion: `pve-manager/${config.meta.pveVersion}.1.0/abcdef (running kernel: 6.8)`,
      dmi: { sys_vendor: 'Supermicro', product_name: 'AS-1115S', product_serial: `S${node}` },
      cpu: coresPerSocket
        ? {
            lscpu: [
              {
                field: 'Model name:',
                data: 'AMD EPYC',
                children: [
                  { field: 'Core(s) per socket:', data: String(coresPerSocket) },
                  { field: 'Socket(s):', data: String(socketsPerNode) },
                ],
              },
            ],
          }
        : null,
      meminfo: ramPerNodeGb ? `MemTotal: ${Math.round(ramPerNodeGb * 0.98 * 1048576)} kB` : null,
      uefi: true,
      iommuGroups: 12,
      cpuFlags: 'svm',
    },
    network: {
      nics: namedNics(config, node).map((n) => ({
        name: n.name,
        speed: '-1',
        max: String(NIC_SPEED_GBPS[n.speed] * 1000),
        state: 'down',
        mac: '',
        permMac: '',
        driver: 'x',
        firmware: '',
      })),
      addresses: [
        {
          ifname: 'vmbr0',
          addr_info: [
            {
              family: 'inet',
              local: hostIp(mgmt.subnet, a.firstHostId + node - 1),
              prefixlen: Number(mgmt.subnet.split('/')[1]),
            },
          ],
        },
      ],
      routes: [{ dst: 'default', gateway: a.gateway, dev: 'vmbr0' }],
      resolv: `search ${a.domain}\nnameserver ${a.dnsServer}`,
    },
    storage: {
      disks: { blockdevices: [...boot, ...osds] },
      zpoolStatus:
        config.storage.bootDisk === 'zfs-mirror'
          ? '  pool: rpool\n state: ONLINE\nconfig:\n\trpool ONLINE\n\t  mirror-0 ONLINE\n'
          : null,
      pveStorage: [{ storage: 'local', type: 'dir' }],
      cephStatus: null,
    },
    cluster: { status: [{ type: 'node', name: host, local: 1 }] },
    guests: [],
    operations: {
      sources:
        '# /etc/apt/sources.list.d/pve-enterprise.list\ndeb https://enterprise.proxmox.com/debian/pve bookworm pve-enterprise',
    },
  });
}

describe('collector script', SCRIPT_TEST, () => {
  it('is valid bash', () => {
    execFileSync('bash', ['-n'], { input: COLLECTOR_SCRIPT });
  });

  it('collects a server in the sandbox into JSON the app reads', SCRIPT_TEST, () => {
    const f = facts(runCollectorSandbox());
    // What each disk is for: here only the system, mirrored, with what fits on it.
    expect(f.diskUse).toEqual([
      {
        ...{
          kind: 'system',
          name: 'rpool',
          storages: ['local-zfs', 'local'],
          disks: ['sda', 'sdb'],
          layout: 'mirror',
        },
        ...{ sizeBytes: 460_000_000_000, usedBytes: 3_000_000_000 },
      },
    ]);
    expect(f.host).toBe('pve1');
    expect(f.fqdn).toBe('pve1.lab.example.com');
    // Without those of Debian, which nobody entered.
    expect(f.timeServers).toEqual(['192.0.2.53', 'ntp.example.com']);
    expect(f.hardware).toMatchObject({
      vendor: 'Dell Inc.',
      product: 'PowerEdge R660',
      serial: 'ABC1234',
    });
    expect(f.pveVersion).toBe('8.4.1');
    expect(f.cpu).toMatchObject({ sockets: 2, coresPerSocket: 16, threads: 64 });
    expect(installedRamGb(f.memGib!)).toBe(128);
    expect(f.uefi).toBe(true);
    expect(f.virtualization).toBe(true);
    expect(f.iommu).toBe(true);
    // Bridge and bond are not physical ports.
    expect(f.nics.map((n) => `${n.name}:${n.maxMbps}:${n.driver}`)).toEqual([
      'eno1:1000:tg3',
      'eno2:1000:tg3',
      'enp65s0f0np0:25000:mlx5_core',
      'enp65s0f1np1:25000:mlx5_core',
    ]);
    expect(f.nics[1]!.speedMbps).toBeNull();
    expect(f.disks.filter((d) => !d.used).map((d) => d.name)).toEqual([
      'nvme0n1',
      'nvme1n1',
      'nvme2n1',
      'nvme3n1',
    ]);
    expect(f.disks.find((d) => d.name === 'sda')).toMatchObject({
      used: true,
      serial: 'S6KJNA0W1',
    });
    expect(f.bootDisk).toBe('zfs-mirror');
    expect(f.management).toEqual({ iface: 'vmbr0', cidr: '10.10.10.11/24', gateway: '10.10.10.1' });
    expect(f.dns).toBe('10.10.10.1');
    expect(f.repository).toBe('enterprise');
    expect(f.cluster).toBeNull();
    expect(f.storages.map((s) => s.type)).toEqual(['dir', 'zfspool']);
    expect(identity(f, 'en')).toBe(
      'Dell Inc. PowerEdge R660 · serial ABC1234 · 2 × Intel(R) Xeon(R) Gold 6430 · 128 GB RAM · Proxmox VE 8.4.1',
    );
  });

  it('reads whether the firewall works', SCRIPT_TEST, () => {
    const text = runCollectorSandbox();
    expect(facts(text).firewall).toEqual({ on: true, running: true });
    const of = (firewall: unknown) => {
      const root = JSON.parse(text) as { operations: Record<string, unknown> };
      root.operations.firewall = firewall;
      return facts(JSON.stringify(root)).firewall;
    };
    const status = 'Status: enabled/running';
    expect(of({ status, host: 'enable: 0' })).toEqual({ on: false, running: true });
    expect(of({ status, host: null })).toEqual({ on: true, running: true });
    expect(of({ status: 'Status: disabled/running', host: null })?.on).toBe(false);
    expect(of({ status: 'Status: enabled/stopped', host: '' })?.running).toBe(false);
    expect(of(null)).toBeUndefined();
    expect(of(undefined)).toBeUndefined();
  });

  it('tells a ZFS pool that lost a disk or has errors', SCRIPT_TEST, () => {
    const text = runCollectorSandbox();
    expect(facts(text).zfs).toEqual([{ name: 'rpool', well: true }]);
    const of = (from: string, to: string) => facts(text.replace(from, to)).zfs;
    expect(of('state: ONLINE', 'state: DEGRADED')).toEqual([{ name: 'rpool', well: false }]);
    expect(of('No known data errors', '3 data errors')).toEqual([{ name: 'rpool', well: false }]);
  });

  it(
    'reads the watts the server draws, from its controller or its power meter',
    SCRIPT_TEST,
    () => {
      const text = runCollectorSandbox();
      const at = facts(text).collectedAt;
      expect(facts(text).power).toEqual({ now: 224, high: 412, since: at });
      const of = (power: unknown) => {
        const root = JSON.parse(text) as { operations: Record<string, unknown> };
        root.operations.power = power;
        return facts(JSON.stringify(root)).power;
      };
      const { power } = (JSON.parse(text) as { operations: { power: Record<string, unknown> } })
        .operations;
      // The graphics card's 900 W are not the server's.
      expect(power.microwatts).toBe(231000000);
      expect(of({ ...power, dcmi: null })).toEqual({ now: 231, high: 231, since: at });
      const none = { now: null, high: null, since: at };
      const zero = String(power.dcmi).replace(/\d+ Watts/g, '0 Watts');
      expect(of({ ...power, dcmi: zero, microwatts: null })).toEqual({
        ...none,
        toolMissing: false,
      });
      const off = String(power.dcmi).replace(': activated', ': deactivated').replace(/activated$/, 'deactivated'); // prettier-ignore
      expect(of({ ...power, dcmi: off, microwatts: null })?.now).toBeNull();
      expect(of({ controller: true, tool: false, dcmi: null, microwatts: null })).toEqual({
        ...none,
        toolMissing: true,
      });
      expect(of(undefined)).toBeUndefined();
    },
  );

  it(
    'reads how the last backups ended, without who ran them and why one failed',
    SCRIPT_TEST,
    () => {
      const text = runCollectorSandbox();
      expect(facts(text).backups).toEqual([
        { end: 1766353600, guest: null, result: 'ok' },
        { end: 1766260100, guest: 100, result: 'failed' },
      ]);
      expect(text).not.toMatch(/secret detail|UPID|root@pam/);
    },
  );

  const summary = (text: string) =>
    readCollectorFile(text).map(({ host, parse }) =>
      parse.ok ? `${host}: ${parse.value.fqdn}` : `${host}: ${parse.error} (${parse.detail})`,
    );

  it(
    'reads named servers over SSH into one bundle, listing those it cannot reach',
    SCRIPT_TEST,
    () => {
      expect(
        summary(runCollectorSandbox(['--stdout', '--hosts', 'pve2, root@pve3,bad9,pve1'])),
      ).toEqual([
        'pve1: pve1.lab.example.com',
        'pve2: pve2.lab.example.com',
        'pve3: pve3.lab.example.com',
        'bad9: unreachable (ssh: connect to host bad9 port 22: No route to host)',
      ]);
    },
  );

  it('reads the other cluster members by address with --cluster', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--cluster', '--stdout'], { cluster: true });
    expect(JSON.parse(text)).toMatchObject({ strataprox: 'collector-bundle', name: 'lab' });
    expect(summary(text)).toEqual([
      'pve1: pve1.lab.example.com',
      'pve2: pve2.lab.example.com',
      'pve3: unreachable (ssh: connect to host 10.10.10.13 port 22: No route to host)',
    ]);
  });

  it('writes the bundle to /root, named after the cluster', SCRIPT_TEST, () => {
    expect(runCollectorSandbox(['--cluster'], { cluster: true })).toMatch(
      /Written: .*\/root\/strataprox-lab-all\.json/,
    );
  });

  it('asks for --hosts when this server is in no cluster', SCRIPT_TEST, () => {
    expect(() => runCollectorSandbox(['--cluster', '--stdout'])).toThrow(/Name them with --hosts/);
  });
});

describe('collector parser', () => {
  it('explains bad input', () => {
    expect(parseCollected('  ')).toEqual({ ok: false, error: 'empty' });
    expect(parseCollected('eno1: <BROADCAST> mtu 1500')).toEqual({ ok: false, error: 'notJson' });
    expect(parseCollected('{"a":1}')).toEqual({ ok: false, error: 'notCollector' });
    // An exported project has its own import.
    expect(parseCollected(serializeProject(createDefaultProject()))).toEqual({
      ok: false,
      error: 'project',
    });
    expect(parseCollected('{"strataprox":"collector","version":9}')).toEqual({
      ok: false,
      error: 'version',
    });
    expect(parseCollected('{"strataprox":"collector","version":1}')).toEqual({
      ok: false,
      error: 'noNics',
    });
  });

  it('reads a single server and explains a bundle from another version', () => {
    const one = fakeCollected(cleanConfig(), 1);
    expect(readCollectorFile(one)).toEqual([{ host: '', parse: parseCollected(one) }]);
    expect(readCollectorFile('{"strataprox":"collector-bundle","version":9,"servers":[]}')).toEqual(
      [{ host: '', parse: { ok: false, error: 'version' } }],
    );
    expect(readCollectorFile('nothing')).toEqual([
      { host: '', parse: { ok: false, error: 'notJson' } },
    ]);
  });

  it('accepts a pasted prompt around the JSON and reads old lsblk booleans', () => {
    const json = fakeCollected(cleanConfig(), 1).replace('"rota":false', '"rota":"0"');
    expect(
      facts(`root@pve1:~# bash strataprox-collect.sh --stdout\n${json}\nroot@pve1:~#`).host,
    ).toBe('pve1');
  });
});

describe('collected servers against the plan', SCRIPT_TEST, () => {
  it('lists differences, applies them and then matches', SCRIPT_TEST, () => {
    const config = cleanConfig({ network: { nicGroups: [{ count: 4, speed: '10G' }] } });
    const f = facts(runCollectorSandbox());
    const report = compareServer(config, 1, f);
    const texts = report.lines.map((l) => `${l.kind}: ${l.text}`);
    expect(texts).toContain(
      'change: Ports: 4 × 10 GbE in the plan → 2 × 1 GbE + 2 × 25 GbE on the server',
    );
    expect(texts).toContain('change: Domain: home.arpa → lab.example.com');
    expect(texts.some((t) => t.startsWith('change: Per server: 0 cores'))).toBe(false);
    expect(texts).toContain(
      'change: Per server: – cores · – GB RAM in the plan → 32 cores · 128 GB RAM on the server',
    );
    expect(texts.some((t) => t.includes('enp65s0f1np1 runs at 10 Gb/s'))).toBe(true);
    expect(texts).toContain('note: In use, not counted for Ceph: sda, sdb');
    const next = applyServer(config, 1, f);
    expect(next.network.addressing.domain).toBe('lab.example.com');
    expect(next.network.addressing.firstHostId).toBe(11);
    expect(next.cluster.compute).toMatchObject({
      coresPerSocket: 16,
      socketsPerNode: 2,
      ramPerNodeGb: 128,
    });
    expect(next.storage.ceph).toMatchObject({ osdsPerNode: 4, osdSizeTb: 3.84, media: 'nvme' });
    expect(compareServer(next, 1, f).changes).toBe(0);
  });

  it('finds the planned server by host name or number', () => {
    const config = cleanConfig();
    const f = facts(fakeCollected(config, 2));
    expect(matchNode(config, f)).toBe(2);
    expect(matchNode(config, { ...f, host: 'node3', fqdn: 'node3.x' })).toBe(3);
    expect(matchNode(config, { ...f, host: 'storage', fqdn: 'storage' })).toBeNull();
  });

  it('notes guests, an existing cluster and CPU virtualization that is off', () => {
    const f = facts(fakeCollected(cleanConfig(), 1));
    const texts = compareServer(cleanConfig(), 1, {
      ...f,
      virtualization: false,
      guests: { count: 2, vcpu: 4, ramGb: 8, list: null },
      cluster: { name: 'old', nodes: ['a', 'b'] },
    }).lines.map((l) => l.text);
    expect(texts.join('\n')).toMatch(/virtualization .* is off/);
    expect(texts.join('\n')).toContain('2 guests exist');
    expect(texts.join('\n')).toContain('already in cluster “old”');
  });

  it('sizes compute for the smallest server', () => {
    const config = cleanConfig({ cluster: { compute: { coresPerSocket: 16, ramPerNodeGb: 256 } } });
    const big = facts(fakeCollected(config, 1));
    const small = facts(
      fakeCollected(
        cleanConfig({ cluster: { compute: { coresPerSocket: 8, ramPerNodeGb: 128 } } }),
        2,
      ),
    );
    const next = applyServer(config, 1, big, { '2': small });
    expect(next.cluster.compute).toMatchObject({ coresPerSocket: 8, ramPerNodeGb: 128 });
  });

  it.each(SAMPLES.map((s) => [s.title, s] as const))(
    'rebuilds the “%s” sample from its servers’ files',
    (_, sample) => {
      const real = sample.build().config;
      delete real.network.portLayout;
      real.network.nicGroups = real.network.nicGroups.map((g, gi) => ({
        ...g,
        names: Array.from({ length: g.count }, (_, i) => `ens${gi}f${i}`),
      }));
      if (nodesOf(real) >= 3)
        real.network.nodeNicNames = {
          '3': real.network.nicGroups.map((g) => g.names!.map((n) => `${n}x`)),
        };
      // A plan that knows nothing about the servers yet.
      let config = structuredClone(real);
      config.network.nicGroups = [{ count: 1, speed: '1G' }];
      delete config.network.nodeNicNames;
      if (real.storage.primary === 'ceph')
        config.storage.ceph = {
          ...config.storage.ceph,
          osdsPerNode: 1,
          osdSizeTb: 1,
          media: 'hdd',
        };
      config.storage.bootDisk = real.storage.bootDisk === 'hw-raid' ? 'single' : 'hw-raid';
      config.meta.pveVersion = real.meta.pveVersion === 9 ? 8 : 9;
      const a = config.network.addressing;
      Object.assign(a, {
        nodeNamePrefix: 'node',
        domain: 'example.org',
        firstHostId: 50,
        gateway: '192.168.99.1',
        dnsServer: '192.168.99.53',
      });
      a.vlans.management = { ...a.vlans.management!, subnet: '192.168.99.0/24' };
      config.cluster.compute = { ...config.cluster.compute, coresPerSocket: 0, ramPerNodeGb: 0 };

      const known: Record<string, ServerFacts> = {};
      for (let n = 1; n <= nodesOf(real); n++) {
        const f = facts(fakeCollected(real, n));
        expect(matchNode(config, f) ?? n).toBe(n);
        config = applyServer(config, n, f, known);
        known[String(n)] = f;
      }
      expect(config).toEqual(real);
      for (let n = 1; n <= nodesOf(real); n++)
        expect(compareServer(config, n, known[String(n)]!, known).changes).toBe(0);
    },
  );

  it('keeps collected servers in the project and loads older projects without them', () => {
    const project = createDefaultProject();
    project.servers['1'] = facts(fakeCollected(project.config, 1));
    expect(ProjectDataSchema.parse(JSON.parse(JSON.stringify(project))).servers['1']!.host).toBe(
      'pve1',
    );
    const old = JSON.parse(JSON.stringify(createDefaultProject())) as Record<string, unknown>;
    delete old.servers;
    expect(ProjectDataSchema.parse(old).servers).toEqual({});
  });

  it('marks fields that came from the servers and where a server reports something else', () => {
    let config = cleanConfig({ cluster: { compute: { coresPerSocket: 16, ramPerNodeGb: 256 } } });
    const real = structuredClone(config);
    config.network.addressing.domain = 'example.org';
    const servers: Record<string, ServerFacts> = {};
    for (let n = 1; n <= 3; n++) {
      const f = facts(fakeCollected(real, n));
      config = applyServer(config, n, f, servers);
      servers[String(n)] = f;
    }
    let marks = serverMarks(config, servers);
    expect(marks['network.addressing.domain']).toEqual({
      state: 'from',
      hosts: ['pve1', 'pve2', 'pve3'],
    });
    expect(marks['cluster.compute.ramPerNodeGb']?.state).toBe('from');
    expect(marks['storage.ceph.osdsPerNode']?.state).toBe('from');
    // Changed by hand after reading: the mark shows what the servers report.
    config.cluster.compute.ramPerNodeGb = 512;
    marks = serverMarks(config, servers);
    expect(marks['cluster.compute.ramPerNodeGb']).toMatchObject({
      state: 'differs',
      value: '256 GB',
    });
    expect(marks['cluster.compute.ramPerNodeGb']?.hosts).toEqual(['pve1', 'pve2', 'pve3']);
    // Nothing collected: no marks.
    expect(serverMarks(config, {})).toEqual({});
  });
});

describe('project mode', () => {
  it('defaults to planning new infrastructure, also for older projects', () => {
    const old = JSON.parse(JSON.stringify(createDefaultProject())) as {
      config: { meta: Record<string, unknown> };
    };
    delete old.config.meta.mode;
    expect(ProjectDataSchema.parse(old).config.meta.mode).toBe('new');
  });

  it('starts every project with the Servers step, whatever is answered there', () => {
    expect(STEP_META.map((s) => s.id)).toEqual(WIZARD_STEPS);
    expect(STEP_META[0]!.id).toBe('servers');
    expect(parseHash('#/wizard/servers')).toEqual({ view: 'wizard', step: 'servers' });
    for (const f of ['meta.purpose', 'meta.mode', 'cluster.nodeCount', 'cluster.deployment'])
      expect(stepOfField('cluster', f), f).toBe('servers');
    expect(stepOfField('cluster', 'cluster.haRequired')).toBe('cluster');
    // Entered with the QDevice itself; it also stands with the other addresses.
    expect(stepOfField('network', 'cluster.qdeviceAddress')).toBe('servers');
  });

  it('keeps how far the servers are in the settings older projects have', () => {
    const c = createDefaultProject().config;
    expect(serverState(c)).toBe('planned');
    for (const state of SERVER_STATES) {
      const { meta, install } = keptAs(state);
      Object.assign(c.meta, meta);
      Object.assign(c.install, install);
      expect(serverState(c)).toBe(state);
      expect(readsServers(c, 0), state).toBe(state === 'installed');
    }
    // The word of an older project: there, and installed or not.
    Object.assign(c.meta, { mode: 'existing' });
    c.install.done = false;
    expect(serverState(c)).toBe('bare');
    // What was read stays in sight, also when Proxmox VE is to be installed anew.
    expect(readsServers(c, 1)).toBe(true);
    c.meta.running = true;
    expect(readsServers(c, 0)).toBe(true);
  });

  it('orders, installs and reads the servers as the answer says', () => {
    const of = (state: (typeof SERVER_STATES)[number]) => {
      const c = createDefaultProject().config;
      Object.assign(c.meta, keptAs(state).meta);
      Object.assign(c.install, keptAs(state).install);
      const plan = planNetwork(c);
      const dp = buildDeploymentPlan(c, plan);
      return {
        orders: toOrder(billOfMaterials(c, plan)).some((l) => l.id === 'servers'),
        installs: [dp.prepare, ...dp.perNode].flat().some((s) => s.id.startsWith('install.')),
      };
    };
    expect(of('planned')).toEqual({ orders: true, installs: true });
    expect(of('bare')).toEqual({ orders: false, installs: true });
    expect(of('installed')).toEqual({ orders: false, installs: false });
  });
});

describe('the Proxmox VE repository', () => {
  const source = (name: string, component: string, off = false) =>
    `# /etc/apt/sources.list.d/${name}\nTypes: deb\nURIs: https://enterprise.proxmox.com/debian/pve\nSuites: trixie\nComponents: ${component}\n${off ? 'Enabled: no\n' : ''}`;

  it('does not let a switched-off file switch off the one before it', () => {
    expect(
      readRepository(
        source('proxmox.sources', 'pve-no-subscription') +
          source('pve-enterprise.sources', 'pve-enterprise', true),
      ),
    ).toBe('no-subscription');
  });

  it('ignores backups that apt does not read', () => {
    expect(
      readRepository(
        source('pve-enterprise.sources', 'pve-enterprise', true) +
          source('pve-enterprise.sources.strataprox-20261220-120000.bak', 'pve-enterprise'),
      ),
    ).toBeNull();
  });
});

describe('what a file brought into the app is', () => {
  it('tells projects, collector files and anything else apart', () => {
    expect(fileKind('{"app":"strataprox","version":1}')).toBe('project');
    expect(fileKind('{"strataprox":"collector","version":1}')).toBe('collector');
    expect(fileKind('root@pve1:~# x\n{"strataprox":"collector-bundle","servers":[]}')).toBe(
      'collector',
    );
    expect(fileKind('{"name":"something else"}')).toBe('unknown');
    expect(fileKind('not json')).toBe('unknown');
  });
});

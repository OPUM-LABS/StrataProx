// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { readCollectorFile } from '../src/engine/collector.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, nodeInfo } from '../src/engine/networkRenderer.ts';
import { checkCommand, checkPeers, verifyServers } from '../src/engine/verifyServers.ts';
import { hostCidr, hostIp } from '../src/lib/ipv4.ts';
import { mainStorageId } from '../src/model/extraStorage.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerFacts, type ServerIface } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = new Date('2026-12-18T12:00:00Z');

/** A sample with real port names (as after reading the servers). */
function named(id: string): ProjectConfig {
  const c = SAMPLES.find((s) => s.id === id)!.build(NOW).config;
  c.network.nicGroups = c.network.nicGroups.map((g, gi) => ({
    ...g,
    names: Array.from({ length: g.count }, (_, i) => `ens${gi + 1}f${i}`),
  }));
  return c;
}

/** What the collector reads from server `node` once it is set up exactly as planned. */
function asPlanned(config: ProjectConfig, node: number): ServerFacts {
  const base = planNetwork(config);
  const plan = planForNode(config, node, base);
  const info = nodeInfo(config, node);
  const ifaces = new Map<string, ServerIface>();
  const put = (name: string, kind: ServerIface['kind'], extra: Partial<ServerIface> = {}) =>
    ifaces.set(name, {
      name,
      kind,
      master: '',
      up: true,
      mtu: 1500,
      addrs: [],
      ...ifaces.get(name),
      ...extra,
    });
  for (const l of plan.links) {
    if (l.kind === 'bond') put(l.name, 'bond', { mtu: l.mtu, master: l.bridge ?? '' });
    for (const m of l.members)
      put(m.name, 'nic', { mtu: l.mtu, master: l.kind === 'bond' ? l.name : (l.bridge ?? '') });
  }
  for (const b of plan.bridges) put(b.name, 'bridge', { mtu: b.mtu });
  // SDN makes a bridge for each network of the VMs.
  if (config.network.stack === 'sdn')
    for (const v of config.network.sdn.vnets) put(v.id, 'bridge', { mtu: 1500 });
  for (const a of plan.assignments) {
    if (!a.hostAddressed || a.sharesAddressWith) continue;
    if (a.link === 'mesh' && plan.mesh) {
      put('lo', 'other', { addrs: [`${hostIp(plan.mesh.subnet, info.hostId)}/32`] });
      continue;
    }
    const known = ifaces.get(a.iface);
    put(a.iface, known?.kind ?? (a.iface.includes('.') ? 'vlan' : 'other'), {
      addrs: [...(known?.addrs ?? []), hostCidr(a.subnet, info.hostId)!],
      mtu: known?.mtu ?? a.mtu,
    });
  }
  const own = [...ifaces.values()].flatMap((i) => i.addrs.map((x) => x.split('/')[0]));
  const nodes = allNodes(config);
  return {
    collectedAt: '2026-12-18T11:00:00Z',
    host: info.hostname,
    fqdn: info.fqdn,
    hardware: { vendor: '', product: '', serial: '', board: '', bios: '' },
    pveVersion: '9.1.2',
    cpu: null,
    memGib: null,
    uefi: true,
    virtualization: true,
    iommu: true,
    nics: plan.nics.map((n) => ({
      name: n.name,
      speedMbps: n.gbps * 1000,
      maxMbps: n.gbps * 1000,
      state: 'up',
      mac: '',
      driver: '',
      firmware: '',
    })),
    disks: [],
    management: null,
    dns: null,
    bootDisk: null,
    cluster:
      nodes.length > 1
        ? { name: config.cluster.clusterName, nodes: nodes.map((n) => n.hostname) }
        : null,
    ceph: config.storage.primary === 'ceph',
    storages: [],
    guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
    repository: config.backup.repository,
    setup: {
      ...{ corosyncLinks: null, backupJobs: null, sshPasswords: null },
      zpools: [{ name: 'vm-zfs', known: true, health: 'ONLINE' }],
    },
    live: {
      ifaces: [...ifaces.values()],
      quorate: nodes.length > 1 ? true : null,
      online: nodes.length > 1 ? nodes.map((n) => n.hostname) : null,
      corosyncDown: nodes.length > 1 ? 0 : null,
      cephHealth: config.storage.primary === 'ceph' ? 'HEALTH_OK' : null,
      timeSynced: true,
      storageStatus: [
        { id: 'backup', type: 'pbs', active: true },
        { id: mainStorageId(config), type: 'zfspool', active: true },
      ],
      pings: checkPeers(config, base)
        .map((p) => ({ target: p.split(':')[0]!, mtu: Number(p.split(':')[1] ?? 1500), ok: true }))
        .filter((p) => !own.includes(p.target)),
    },
  };
}

const allRead = (config: ProjectConfig) =>
  Object.fromEntries(allNodes(config).map((n) => [String(n.index), asPlanned(config, n.index)]));
const check = (config: ProjectConfig, servers: Record<string, ServerFacts>) =>
  verifyServers(config, planNetwork(config), servers);
const fails = (r: ReturnType<typeof check>) =>
  [...r.cluster, ...r.servers.flatMap((s) => s.lines)]
    .filter((l) => l.state === 'fail')
    .map((l) => l.text);

describe('checking the setup against the plan', SCRIPT_TEST, () => {
  it('compares the DNS server, which only the installation set before', () => {
    const { config } = createDefaultProject();
    const servers = allRead(config);
    const lines = (dns: string | null) => {
      servers['1'] = { ...servers['1']!, dns };
      return verifyServers(config, planNetwork(config), servers).servers[0]!.lines;
    };
    const { dnsServer } = config.network.addressing;
    expect(lines(dnsServer)).toContainEqual({ state: 'pass', text: `DNS server ${dnsServer}` });
    const wrong = lines('192.0.2.9').find((l) => l.text.startsWith('DNS server'));
    expect(wrong).toMatchObject({ state: 'fail', go: { field: 'network.addressing.dnsServer' } });
    expect(lines(null)).toContainEqual({ state: 'unknown', text: 'DNS server not read' });
  });

  for (const s of SAMPLES) {
    it(`${s.id}: a setup as planned passes every check and proves its steps`, () => {
      const config = named(s.id);
      const r = check(config, allRead(config));
      expect(fails(r)).toEqual([]);
      expect(r.failing).toEqual([]);
      const keys = new Set(
        Object.values(buildDeploymentPlan(config, planNetwork(config)))
          .filter(Array.isArray)
          .flat(2)
          .map((x: { key?: string }) => x.key)
          .filter(Boolean),
      );
      // Every per-server network step of the plan is proven.
      for (const k of keys)
        if (/^network\.(deploy|bonds|mtu)@|^repos\.time@|^cluster\.verify$/.test(k!))
          expect(r.passing, k).toContain(k);
    });
  }

  it('checks ports that are really called nic0, nic1 … and tell no speed', () => {
    const config = SAMPLES.find((x) => x.id === 'zfs-3-node')!.build(NOW).config;
    const servers = allRead(config);
    for (const f of Object.values(servers)) f.nics.forEach((n) => (n.speedMbps = null));
    const texts = () => check(config, servers).servers[0]!.lines.map((l) => l.text);
    expect(texts().some((x) => x.includes('no port names'))).toBe(false);
    expect(texts().some((x) => x.endsWith('up (speed not reported)'))).toBe(true);
    // Placeholders the server does not know stay unchecked.
    servers['1']!.live.ifaces = servers['1']!.live.ifaces.filter((i) => i.kind !== 'nic');
    expect(texts().some((x) => x.includes('no port names'))).toBe(true);
  });

  it('finds a port at the wrong speed, a missing address and a jumbo ping that fails', () => {
    const config = named('ceph-3-node');
    const servers = allRead(config);
    const pve2 = servers['2']!;
    const bonded = pve2.live.ifaces.find((i) => i.kind === 'nic' && i.master.startsWith('bond'))!;
    pve2.nics.find((n) => n.name === bonded.name)!.speedMbps = 10000;
    const vlan = pve2.live.ifaces.find((i) => i.kind === 'vlan' && i.addrs.length > 0)!;
    vlan.addrs = [];
    const jumbo = pve2.live.pings!.find((p) => p.mtu === 9000)!;
    jumbo.ok = false;
    const r = check(config, servers);
    expect(fails(r)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(new RegExp(`${bonded.name} runs at 10 GbE, planned 25 GbE`)),
        expect.stringMatching(/no interface has /),
        `No answer from ${jumbo.target} with 9000-byte packets (check the MTU on the switch and on ${jumbo.target})`,
      ]),
    );
    expect(r.failing).toEqual(
      expect.arrayContaining(['network.bonds@2', 'network.deploy@2', 'network.mtu@2']),
    );
    expect(r.passing).toContain('network.deploy@1');
  });

  it('proves no jumbo frames without pings, and asks for a new read of old reads', () => {
    const config = named('ceph-3-node');
    const servers = allRead(config);
    servers['1']!.live.pings = null;
    servers['2']!.live = structuredClone(EMPTY_LIVE);
    const r = check(config, servers);
    expect(r.passing).not.toContain('network.mtu@1');
    expect(r.failing).not.toContain('network.mtu@1');
    expect(r.servers[1]!.lines.map((l) => l.state)).toEqual(['unknown']);
  });

  it('reports the cluster: membership, quorum, servers online, Corosync links, Ceph', () => {
    const config = named('ceph-3-node');
    const servers = allRead(config);
    for (const f of Object.values(servers)) f.live.online = ['pve1', 'pve2'];
    servers['1']!.live.corosyncDown = 2;
    servers['1']!.live.cephHealth = 'HEALTH_WARN';
    const r = check(config, servers);
    expect(r.cluster.filter((l) => l.state === 'fail').map((l) => l.text)).toEqual([
      'Not online: pve3',
    ]);
    // What follows from it is said, and is no fault of its own.
    const follows = r.cluster.filter((l) => l.state === 'unknown').map((l) => l.text).join('\n'); // prettier-ignore
    expect(follows).toContain('1 Corosync link is not connected');
    expect(follows).toContain('Ceph: HEALTH_WARN');
    expect(r.failing).toContain('cluster.verify');
    // Beside the step it says why it is not ticked.
    expect(r.reasons['cluster.verify']!.length).toBeGreaterThan(0);
    for (const k of r.passing) expect(r.reasons).not.toHaveProperty([k]);
    delete servers['3'];
    expect(check(config, servers).cluster[0]).toEqual({
      state: 'unknown',
      text: '2 of 3 servers read',
    });
  });

  it('checks the ZFS pool and its storage on every server', () => {
    const config = named('zfs-3-node');
    const step = 'storage.zfs-pools';
    config.storage.zfs.place = 'own';
    const servers = allRead(config);
    expect(check(config, servers).passing).toContain(step);

    const pools = (...zpools: { name: string; known: boolean; health?: string }[]) => {
      servers['2']!.setup!.zpools = zpools;
      return check(config, servers);
    };
    expect(fails(pools())).toEqual(['ZFS pool vm-zfs is missing']);
    const degraded = pools({ name: 'vm-zfs', known: true, health: 'DEGRADED' });
    expect(fails(degraded)).toEqual(['ZFS pool vm-zfs: DEGRADED']);
    expect(degraded.failing).toContain(step);
    // Read before the state was kept: neither proven nor wrong.
    const old = pools({ name: 'vm-zfs', known: true });
    expect([...old.passing, ...old.failing]).not.toContain(step);

    pools({ name: 'vm-zfs', known: true, health: 'ONLINE' });
    servers['3']!.live.storageStatus![1]!.active = false;
    expect(fails(check(config, servers))).toEqual(['Storage vm-zfs is not available']);
    servers['3']!.live.storageStatus = [{ id: 'local', type: 'dir', active: true }];
    expect(fails(check(config, servers))).toContain('Storage vm-zfs is not set up');

    // An imported cluster with another name for it.
    config.storage.mainName = { primary: 'zfs-replication', id: 'tank' };
    const imported = allRead(config);
    for (const f of Object.values(imported)) f.setup!.zpools = [];
    expect(fails(check(config, imported))).toEqual([]);
    delete config.storage.mainName;

    // The pool of the installer: only the storage counts.
    config.storage.zfs.place = 'system';
    config.storage.bootDisk = 'zfs-mirror';
    const system = allRead(config);
    for (const f of Object.values(system)) f.setup!.zpools = [];
    expect(check(config, system).passing).toContain(step);
  });

  it('builds the command with every planned address and its MTU', () => {
    const config = named('ceph-3-node');
    const cmd = checkCommand(config, planNetwork(config), 'strataprox-collect.sh');
    expect(cmd).toMatch(/^bash strataprox-collect\.sh --cluster --peers \S+$/);
    expect(cmd).toContain('10.10.10.11,');
    expect(cmd).toMatch(/:9000/);
    expect(cmd.endsWith(`,${config.network.addressing.gateway}`)).toBe(true);
  });

  it('checks the time servers where they were read', () => {
    const c = createDefaultProject().config;
    c.network.addressing.timeServers = ['192.0.2.53', 'ntp.example.com'];
    const told = (timeServers?: string[]) => {
      const servers = allRead(c);
      if (timeServers) servers['1']!.timeServers = timeServers;
      return JSON.stringify(check(c, servers));
    };
    expect(told()).not.toContain('192.0.2.53');
    expect(told(['ntp.example.com', '192.0.2.53'])).toContain(
      'Time servers 192.0.2.53, ntp.example.com',
    );
    expect(told(['192.0.2.53'])).toContain('does not ask these time servers: ntp.example.com');
  });

  it('reads the checks from the collector in the sandbox', SCRIPT_TEST, () => {
    const [one] = readCollectorFile(
      runCollectorSandbox(['--stdout', '--peers', '10.10.10.11,10.10.20.12:9000,10.10.10.13'], {
        cluster: true,
      }),
    );
    if (!one?.parse.ok) throw new Error('not read');
    expect(one.parse.value.live).toMatchObject({
      quorate: true,
      online: ['pve1', 'pve2'],
      corosyncDown: 1,
      timeSynced: true,
      storageStatus: [
        { id: 'local', type: 'dir', active: true },
        { id: 'backup', type: 'pbs', active: true },
      ],
      // Its own address is left out.
      pings: [
        { target: '10.10.20.12', mtu: 9000, ok: true },
        { target: '10.10.10.13', mtu: 1500, ok: false },
      ],
    });
    expect(
      one.parse.value.live.ifaces.map((i) => `${i.name}:${i.kind}:${i.master}:${i.up}`),
    ).toEqual(['eno1:nic:vmbr0:true', 'eno2:nic::false', 'vmbr0:bridge::true']);
  });

  it('pings from every server of a bundle, each leaving out its own address', SCRIPT_TEST, () => {
    const items = readCollectorFile(
      runCollectorSandbox(
        ['--stdout', '--cluster', '--peers', '10.10.10.11,10.10.10.12,10.10.20.11:9000'],
        {
          cluster: true,
        },
      ),
    );
    const pings = items.map((i) => (i.parse.ok ? i.parse.value.live.pings : i.parse.error));
    expect(pings).toEqual([
      [
        { target: '10.10.10.12', mtu: 1500, ok: true },
        { target: '10.10.20.11', mtu: 9000, ok: true },
      ],
      [
        { target: '10.10.10.11', mtu: 1500, ok: true },
        { target: '10.10.20.11', mtu: 9000, ok: false },
      ],
      'unreachable',
    ]);
  });

  it('refuses peers that are not IPv4 addresses', SCRIPT_TEST, () => {
    expect(() => runCollectorSandbox(['--stdout', '--peers', '10.0.0.1;reboot'])).toThrow(
      /--peers takes IPv4/,
    );
  });

  it('keeps a later read without changing the plan, and loads reads stored before v1.5', () => {
    const config = named('ceph-3-node');
    const data: Record<string, string> = {};
    const store = createProjectStore({
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => void (data[k] = v),
      removeItem: (k) => void delete data[k],
    });
    store.getState().loadProject({ ...createDefaultProject(), config });
    store.getState().storeServer(1, asPlanned(config, 1));
    expect(store.getState().config).toBe(config);
    expect(store.getState().servers['1']?.host).toBe('pve1');
    const old = JSON.parse(
      JSON.stringify({ ...createDefaultProject(), servers: { '1': asPlanned(config, 1) } }),
    );
    delete old.servers['1'].live;
    expect(ProjectDataSchema.parse(old).servers['1']?.live).toEqual(EMPTY_LIVE);
  });
});

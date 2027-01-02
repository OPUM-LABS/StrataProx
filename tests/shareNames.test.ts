// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  decodeShare,
  encodeShare,
  shareContents,
  sharedProject,
  type ShareOptions,
} from '../src/lib/shareLink.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { mainStorageId } from '../src/model/extraStorage.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  ProjectDataSchema,
  type ProjectConfig,
  type ProjectData,
} from '../src/model/schema.ts';

const NOW = new Date('2026-12-22T12:00:00Z');

/** Every text a design can hold, by path; `{}` = any key, `[]` = any entry. */
function texts(schema: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (s: unknown, path: string) => {
    const d = (s as { _zod?: { def?: Record<string, unknown> } })?._zod?.def;
    if (!d) return;
    if (d.type === 'object')
      for (const [k, v] of Object.entries(d.shape as object)) walk(v, path ? `${path}.${k}` : k);
    else if (d.type === 'record') walk(d.valueType, `${path}{}`);
    else if (d.type === 'array') walk(d.element, `${path}[]`);
    else if (d.type === 'tuple') (d.items as unknown[]).forEach((x) => walk(x, `${path}[]`));
    else if (d.type === 'union') (d.options as unknown[]).forEach((x) => walk(x, path));
    else if (d.type === 'pipe') [d.in, d.out].forEach((x) => walk(x, path));
    else if (d.innerType) walk(d.innerType, path);
    else if (d.type === 'string') out.add(path);
  };
  walk(schema, '');
  return out;
}

/** Not a name: addresses, times, products and what StrataProx itself writes. */
const STAYS = [
  ...['meta.unread[]', 'meta.answers{}', 'meta.confirmed[]', 'meta.createdAt', 'meta.updatedAt'],
  ...['cluster.qdeviceAddress', 'network.nicGroups[].names[]', 'network.nodeNicNames{}[][]'],
  'network.noCable{}[]',
  ...['network.portLayout[].ports[]', 'network.nodePorts{}.nicGroups[].names[]'],
  ...['network.nodePorts{}.portLayout[].ports[]', 'network.sdn.vnets[].subnet'],
  ...['network.serverNets[].id', 'network.serverNets[].subnet'],
  ...['network.portLayout[].nets[]', 'network.nodePorts{}.portLayout[].nets[]'],
  ...['network.bridges[].subnet', 'network.switch.letters{}'],
  'backup.veeamAddress',
  'network.guestVlans[].subnet',
  'network.vlanColors{}',
  // The key of a storage goes (withoutNames.ts).
  ...['network.devices[].id', 'network.devices[].device', 'network.devices[].address'],
  ...['network.oob.addresses{}', 'network.oob.given{}', 'network.oob.noPort[]'],
  ...['network.sdn.vnets[].gateway', 'network.sdn.corePeers[]', 'network.oob.subnet'],
  ...['network.addressing.gateway', 'network.addressing.dnsServer'],
  ...['network.addressing.own{}{}', 'network.addressing.vlans{}.subnet'],
  ...['storage.sharedAddresses[]', 'storage.extra[].addresses[]', 'backup.pbsAddress'],
  ...['backup.offsiteAddress', 'backup.times.prune', 'backup.times.gc'],
  ...['backup.times.verify', 'backup.times.sync'],
  ...['power.rooms.a.addresses[]', 'power.rooms.b.addresses[]'],
  ...['power.rooms.a.units[].address', 'power.rooms.b.units[].address'],
  ...['backup.schedule', 'backup.jobs[].schedule', 'install.country', 'install.timezone'],
  'security.acme.dns',
  ...['security.adminSources[]', 'security.syslogServer', 'monitoring.server', 'manager.address'],
  'migration.days[]',
  ...['order.models{}', 'racks.own[].id', 'switchFaces.own[].id'],
  // The key of a storage goes (withoutNames.ts), the others say nothing.
  ...['switchFaces.own[].device', 'switchFaces.own[].far'],
  // What the maker calls the ports: sfp-sfpplus.
  'switchFaces.faces{}.groups[].name',
  'switchFaces.faces{}.moved[]',
];

/** Names, and texts of the user: gone or replaced. */
const GOES = [
  'network.jackKept[]',
  'network.vlanNames{}',
  'network.addressing.timeServers[]',
  'network.sockets{}{}',
  ...['meta.name', 'meta.kept.of', 'meta.guestKey', 'meta.hidden{}', 'cluster.clusterName'],
  ...['migration.host', 'migration.user', 'migration.folder'],
  ...['network.sdn.zoneId', 'network.sdn.vnets[].id', 'network.sdn.vnets[].alias'],
  ...['network.naming.pattern', 'network.naming.own{}', 'network.naming.devicePattern'],
  ...['network.naming.devices{}', 'network.addressing.nodeNamePrefix'],
  ...[
    'network.addressing.domain',
    'storage.mainName.id',
    'storage.extra[].id',
    'storage.arrayDisks',
    'storage.extra[].arrayDisks',
    'storage.ceph.pool',
  ],
  ...['network.bridge', 'network.bridges[].name', 'network.bridges[].note'],
  'network.serverNets[].name',
  ...['network.guestVlans[].name', 'network.devices[].name'],
  ...['network.portLayout[].bridge', 'network.nodePorts{}.portLayout[].bridge'],
  'backup.datastore',
  'backup.joined{}',
  'backup.product',
  ...['backup.pbsStorage', 'backup.pbsNamespace', 'backup.jobs[].id'],
  ...['backup.jobs[].storage', 'backup.jobs[].pool', 'backup.jobs[].node', 'install.mailto'],
  ...['operations.adjusted{}.who', 'operations.adjusted{}.note', 'operations.own[].id'],
  ...['operations.own[].title', 'operations.own[].text', 'operations.own[].commands'],
  ...['operations.own[].start', 'operations.own[].who', 'security.admins[]', 'security.realm'],
  ...['security.about{}.realm', 'security.sourceNames{}', 'security.acme.email'],
  ...['monitoring.organization', 'monitoring.bucket'],
  ...['notifications.mailtoMore[]', 'notifications.mails[].to[]'],
  ...['notifications.mailto', 'notifications.smtpServer', 'notifications.gotifyUrl'],
  ...[
    'rooms.names[]',
    'report.help.others[].name',
    'report.help.others[].phone',
    'report.help.others[].role',
    'report.help.people{}.name',
    'report.help.people{}.phone',
    'report.help.places{}',
    'report.customer',
    'report.company',
    'report.intro',
    'order.own[].id',
  ],
  ...['order.own[].item', 'order.own[].reason', 'order.delivery.contact'],
  ...['order.sent{}.item', 'order.sent{}.as', 'order.sent{}.paid'],
  ...['order.delivery.address', 'order.delivery.date', 'order.delivery.note', 'order.delivery.to'], // prettier-ignore
  ...['racks.rooms.a[].name', 'racks.rooms.b[].name', 'racks.own[].name'],
  ...['switchFaces.own[].name', 'switchFaces.own[].note'],
  ...['network.switch.drawn{}.groups[].name', 'network.sdn.mainVnet'],
];

const KEY = `ssh-ed25519 AAAA${'zebra'.repeat(12)}`;

/** A design with “zebra” in every name. */
function named(): ProjectConfig {
  const c = structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(NOW).config);
  const { network, storage } = c;
  Object.assign(c.meta, { name: 'Zebra AG', guestKey: KEY, hidden: { x: 'zebra-pve1' } });
  c.cluster.clusterName = 'zebra-cluster';
  network.sdn.zoneId = 'zebra';
  network.sdn.vnets = network.sdn.vnets.map((v) => ({ ...v, id: 'zebra1', alias: 'Zebra VMs' }));
  network.naming = {
    ...network.naming,
    ...{ pattern: 'zebra-pve-##', devicePattern: 'zebra-{type}-#', own: { 2: 'zebra-two' } },
    devices: { 'switch-a': 'Zebra core' },
  };
  network.naming.types.sw = 'zebrasw';
  network.addressing.nodeNamePrefix = 'zebra';
  network.addressing.domain = 'zebra.example';
  storage.mainName = { primary: storage.primary, id: 'zebra-vms' };
  storage.ceph.pool = 'zebra-pool';
  c.network.bridge = 'zebra';
  c.network.guestVlans = [{ vlan: 230, name: 'Zebra desk', subnet: '192.0.2.0/24' }];
  c.network.devices = [
    { id: 'device.1', name: 'Zebra printer', address: '192.0.2.60' },
    { id: 'device.2', name: 'Zebra FC', device: 'fc-zebra-san-0', address: '192.0.2.61' },
  ];
  c.network.serverNets = [{ id: 'net1', name: 'Zebra copy', vlan: 60, subnet: '' }];
  c.network.bridges = [{ name: 'zebrawan', note: 'Zebra', vlanAware: false, subnet: '' }];
  c.backup.datastore = 'zebra-backups';
  c.backup.product = 'Zebra Backup';
  c.backup.pbsStorage = 'zebra-pbs';
  c.backup.pbsNamespace = 'zebra/north';
  storage.extra = [
    {
      ...{ id: 'zebra-nas', kind: 'shared-file', fileProtocol: 'nfs', blockProtocol: 'iscsi' },
      ...{ sanPortSpeed: '32G', multipathPaths: 2, content: ['backup'], room: 'a' },
      ...{ addresses: ['192.0.2.50'], arrayDisks: '12 × 8 TB from Zebra' },
    } as ProjectConfig['storage']['extra'][number],
  ];
  const job = { schedule: '21:00', all: true, guests: [], retention: null };
  c.backup.jobs = [
    { ...job, id: 'zebra-nightly', storage: 'zebra-nas', pool: 'zebra', node: 'zebra-two' },
    { ...job, storage: 'zebra-other', pool: '', node: '' },
  ];
  c.install.mailto = 'root@zebra.example';
  c.operations = {
    ...c.operations,
    adjusted: { 'operate.updates': { who: 'Zebra', note: 'Zebra' } },
    own: [
      { id: 'own.1', title: 'Zebra', text: 'Zebra', commands: 'zebra', every: 'month', who: 'Zebra' } as never, // prettier-ignore
    ],
  };
  Object.assign(c.security, {
    admins: ['zebra.one', 'zebra.two', 'zebra.three'],
    realm: 'zebra',
    about: { 'zebra.two': { role: 'look', realm: 'pve' }, 'zebra.three': { realm: 'zebra-ad' } },
    adminSources: ['192.0.2.0/28'],
    sourceNames: { '192.0.2.0/28': 'Zebra VPN' },
    acme: { email: 'it@zebra.example', dns: 'cf' },
  });
  c.monitoring = {
    ...{ system: 'influxdb', server: '192.0.2.21', port: 8087 },
    ...{ organization: 'zebra', bucket: 'zebra' },
  };
  Object.assign(c.notifications, {
    ...{ channel: 'smtp', mailto: 'it@zebra.example' },
    mailtoMore: ['two@zebra.example'],
    mails: [{ to: ['three@zebra.example'], told: 'updates' }],
    ...{ smtpServer: 'mail.zebra.example', gotifyUrl: 'https://gotify.zebra.example' },
  });
  c.rooms.names = ['Zebra 1', 'Zebra 2', 'Zebra 3', 'Zebra 4'];
  Object.assign(c.report, { customer: 'Zebra AG', company: 'Zebra IT', intro: 'For Zebra.' });
  c.order = {
    own: [{ id: 'own.1', count: 1, item: 'Zebra sign', reason: 'Zebra' }],
    delivery: { to: 'Zebra', contact: 'Zebra', address: 'Zebra street', note: 'Zebra' },
  };
  c.switchFaces = {
    faces: {
      '0': {
        groups: [{ count: 24, speed: '10G', name: '' }],
        place: { 'nas-Zebra/1': 3 },
        moved: ['nas-Zebra/1'],
      },
    },
    own: [{ id: 'port.1', on: '0', name: 'Zebra printer', note: 'Zebra room' }],
  };
  c.racks = {
    use: 'existing',
    rooms: { a: [{ units: 42, name: 'Zebra rack' }], b: [{ units: 42, name: 'Zebra rack' }] },
    own: [{ id: 'rack.1', name: 'Zebra panel', room: 'a', units: 1, feeds: 0 }],
  };
  const parsed = ProjectConfigSchema.safeParse(c);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return parsed.data;
}

function project(): ProjectData {
  const config = named();
  return ProjectDataSchema.parse({
    ...{ config, servers: {}, guests: [], recordSigned: '2026-12-22' },
    riskAcceptances: {
      'backup.no-offsite': {
        ...{ reason: 'Zebra decided', by: 'Zebra', acceptedAt: NOW.toISOString() },
        fingerprint: 'zebra-pve1',
      },
    },
    checklistState: { 'prep.firmware': true, 'change.add.zebra-four': true },
    change: { name: 'Zebra grows', startedAt: NOW.toISOString(), before: named() },
    asRuns: named(),
  });
}
const link = async (p: ProjectData, options: ShareOptions = {}) => {
  const r = await decodeShare(await encodeShare(p, { ...options, now: NOW }));
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.project;
};

describe('a link without names', () => {
  it('has a decision for every text a design can hold', () => {
    const all = [...texts(ProjectConfigSchema)].filter(
      (p) => !p.startsWith('network.naming.types.'),
    );
    // A new one? Decide: does it name someone or something, or did the user write it?
    expect([...all].sort()).toEqual([...STAYS, ...GOES].sort());
  });

  it('names nothing and nobody, not even in the copies a change keeps', async () => {
    const p = project();
    expect(JSON.stringify(p).match(/zebra/gi)!.length).toBeGreaterThan(80);
    expect(JSON.stringify(await link(p, { names: false }))).not.toMatch(/zebra/i);
  });

  it('leaves out what was read from the servers, and the guests, whatever else is chosen', () => {
    const p = { ...project(), servers: { 1: {} as never }, guests: [{} as never] };
    const out = sharedProject(p, { names: false, servers: true, guests: true });
    expect(out.servers).toEqual({});
    expect(out.guests).toEqual([]);
  });

  it('keeps the design, and what refers to a name follows it', () => {
    const before = named();
    const c = configWithoutNames(before);
    expect(c.network.addressing.vlans).toEqual(before.network.addressing.vlans);
    expect(c.cluster).toEqual({ ...before.cluster, clusterName: c.cluster.clusterName });
    expect(c.security.admins).toEqual(['admin1', 'admin2', 'admin3']);
    expect(c.storage.extra[0]!.id).toBe('storage-1');
    expect(c.backup.jobs!.map((j) => [j.storage, j.pool, j.node])).toEqual([
      ['storage-1', 'pool', 'pve2'],
      ['backup', '', ''],
    ]);
    expect(mainStorageId(c)).not.toBe('zebra-vms');
  });

  it('changes nothing in the health check, for every sample', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(NOW);
      const open = (c: ProjectConfig) => evaluate(c, {}).findings.map((f) => f.ruleId);
      expect(open(configWithoutNames(config)), s.id).toEqual(open(config));
    }
  });
});

describe('a link with names', () => {
  it('has no delivery address and no notes on tasks, also not in the copies of a change', async () => {
    const p = await link(project());
    for (const c of [p.config, p.change!.before, p.asRuns!]) {
      expect(c.order).not.toHaveProperty('delivery');
      expect(c.operations.own).toBeUndefined();
      expect(JSON.stringify(c.operations)).not.toMatch(/zebra/i);
      expect(c.report.customer).toBe('Zebra AG');
    }
    expect(JSON.stringify(p)).not.toContain('Zebra street');
    expect(Object.values(p.riskAcceptances)[0]).not.toHaveProperty('by');
  });

  it('says what it holds, the same to who sends it and who opens it', async () => {
    const p = project();
    const contents = shareContents(sharedProject(p));
    expect(shareContents(await link(p))).toEqual(contents);
    expect(contents).toEqual([
      { id: 'design', count: 3 },
      ...[
        { id: 'called', names: ['Zebra AG', 'zebra-cluster', 'zebra.example', 'zebra-pve-01', 'zebra-two', 'zebra-pve-03'] }, // prettier-ignore
        { id: 'parties', names: ['Zebra AG', 'Zebra IT'] },
        {
          id: 'people',
          names: [
            ...['zebra.one', 'zebra.two', 'zebra.three', 'it@zebra.example'],
            ...['two@zebra.example', 'three@zebra.example', 'root@zebra.example'],
          ],
        },
      ],
      { id: 'intro' },
      { id: 'change', names: ['Zebra grows'] },
      { id: 'risks', count: 1 },
      { id: 'ticks', count: 2 },
    ]);
  });

  it('says so when names are left out', () => {
    const ids = shareContents(sharedProject(project(), { names: false })).map((x) => x.id);
    expect(ids).toEqual(['design', 'people', 'change', 'ticks']);
  });
});

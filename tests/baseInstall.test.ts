// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { prepareIsoCommands, renderAnswerFile } from '../src/engine/answerFile.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerFacts } from '../src/model/serverFacts.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
/** With a prepared ISO per server; new projects take the original one. */
const prepared = (config: ProjectConfig): ProjectConfig => ({
  ...config,
  install: { ...config.install, method: 'auto' },
});
const answer = (config: ProjectConfig, node = 1) =>
  renderAnswerFile(config, node, planNetwork(config));

/** Minimal facts of a server that has Proxmox VE installed. */
function server(host: string, extra: Partial<ServerFacts> = {}): ServerFacts {
  return {
    collectedAt: '2026-12-18T10:00:00Z',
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
    ...extra,
  };
}

/** Values of `key = value` lines, comments left out (enough TOML for these files). */
function toml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let section = '';
  for (const line of text.split('\n')) {
    const s = /^\[(.+)\]$/.exec(line);
    if (s) section = s[1]!;
    const kv = /^([a-zA-Z0-9_.-]+) = (.+)$/.exec(line);
    if (kv) out[`${section}.${kv[1]}`] = kv[2]!;
  }
  return out;
}

describe('answer files', () => {
  it('fills the installer values of each server', () => {
    const config = sample('ceph-3-node');
    config.install = {
      done: false,
      method: 'auto',
      keyboard: 'de-ch',
      country: 'ch',
      timezone: 'Europe/Zurich',
      mailto: '',
    };
    const f = answer(config, 2);
    expect(f.filename).toBe('answer-pve2.toml');
    const v = toml(f.text);
    expect(v).toMatchObject({
      'global.keyboard': '"de-ch"',
      'global.country': '"ch"',
      'global.fqdn': '"pve2.home.arpa"',
      'global.mailto': '"root@home.arpa"',
      'global.timezone': '"Europe/Zurich"',
      'network.source': '"from-answer"',
      'network.cidr': '"10.10.10.12/24"',
      'network.gateway': `"${config.network.addressing.gateway}"`,
      'disk-setup.filesystem': '"zfs"',
    });
  });

  it('leaves the root password and the boot disks to the user', () => {
    for (const s of SAMPLES) {
      const v = toml(answer(s.build(NOW).config).text);
      expect(v['global.root-password']).toBeUndefined();
      expect(v['global.root-password-hashed']).toBeUndefined();
      expect(v['disk-setup.disk-list']).toBeUndefined();
      expect(v['disk-setup.filter.ID_SERIAL']).toBeUndefined();
    }
  });

  it('uses a ZFS mirror for mirrored boot disks', () => {
    const v = toml(answer(sample('homelab-2-node')).text);
    expect(v['disk-setup.filesystem']).toBe('"zfs"');
    expect(v['disk-setup.zfs.raid']).toBe('"raid1"');
  });

  it('tags the management VLAN on Proxmox VE 9 and explains it on 8', () => {
    const config = sample('ceph-3-node');
    config.network.addressing.vlans.management = { id: 10, subnet: '10.10.10.0/24' };
    config.meta.pveVersion = 9;
    expect(toml(answer(config).text)['network.vlan.vid']).toBe('10');
    config.meta.pveVersion = 8;
    const text = answer(config).text;
    expect(toml(text)['network.vlan.vid']).toBeUndefined();
    expect(text).toContain('VLAN 10');
  });

  it('selects the management port by name when the plan knows it', () => {
    const config = sample('ceph-3-node');
    config.network.nicGroups[0] = { ...config.network.nicGroups[0]!, names: ['eno1', 'eno2'] };
    expect(toml(answer(config).text)['network.filter.ID_NET_NAME']).toMatch(/^"eno[12]"$/);
    expect(toml(answer(sample('ceph-3-node')).text)['network.filter.ID_NET_NAME']).toBeUndefined();
  });

  it('builds one ISO per server', () => {
    const config = sample('homelab-2-node');
    const plan = planNetwork(config);
    const cmds = prepareIsoCommands(
      [1, 2].map((n) => renderAnswerFile(config, n, plan)),
      9,
    );
    expect(cmds).toContain('validate-answer answer-pve1.toml');
    expect(cmds).toContain('--answer-file answer-pve2.toml --output pve2-auto.iso');
  });
});

describe('plan for existing servers', () => {
  const ids = (steps: { id: string }[]) => steps.map((s) => s.id);
  const build = (config: ProjectConfig, servers: Record<string, ServerFacts> = {}) =>
    buildDeploymentPlan(config, planNetwork(config), 'en', servers);

  it('keeps every step for new infrastructure', () => {
    const p = build(sample('ceph-3-node'));
    expect(p.alreadyDone).toEqual([]);
    expect(ids(p.prepare)).toContain('install.iso');
  });

  it('leaves out the installation when it is done', () => {
    const config = sample('ceph-3-node');
    config.meta.mode = 'existing';
    config.install.done = true;
    const p = build(config);
    expect(ids(p.prepare)).not.toContain('install.iso');
    expect(p.perNode.every((steps) => !ids(steps).includes('install.nodes'))).toBe(true);
    expect(p.alreadyDone.map((d) => d.reason)).toEqual(['installed', 'installed']);
  });

  it('plans the automated installation for new infrastructure too', () => {
    const config = prepared(sample('ceph-3-node'));
    const p = build(config);
    const s = p.prepare.find((x) => x.id === 'install.answers')!;
    expect(s.files.map((f) => f.name)).toEqual([
      'answer-pve1.toml',
      'answer-pve2.toml',
      'answer-pve3.toml',
    ]);
    const machine = p.prepare.find((x) => x.id === 'install.machine')!;
    expect(machine.detail).toContain('Debian 13');
    expect(machine.detail).toContain('WSL');
    expect(machine.commands).toContain('trixie pve-no-subscription');
    config.meta.pveVersion = 8;
    expect(build(config).prepare.find((x) => x.id === 'install.machine')!.commands).toContain(
      'bookworm pve-no-subscription',
    );
  });

  it('needs no build machine and no answer files where the service builds the ISO', () => {
    const config = prepared(sample('ceph-3-node'));
    const p = buildDeploymentPlan(config, planNetwork(config), 'en', {}, true);
    expect(ids(p.prepare)).not.toContain('install.machine');
    expect(p.perNode.flat().map((x) => x.id)).not.toContain('install.nodes');
    expect(ids(p.prepare)).not.toContain('install.answers');
    // The deployment has the ISO and the start from it as parts of its own.
    expect(ids(p.prepare).filter((id) => id.startsWith('install.'))).toEqual([]);
    // Installed, it is still named as left out.
    const all = { '1': server('pve1'), '2': server('pve2'), '3': server('pve3') };
    const there = buildDeploymentPlan(config, planNetwork(config), 'en', all, true);
    expect(there.alreadyDone.some((d) => d.id === 'install.iso')).toBe(true);
    // With the original ISO, the service changes nothing.
    config.install.method = 'manual';
    const manual = buildDeploymentPlan(config, planNetwork(config), 'en', {}, true);
    expect(manual.prepare.find((x) => x.id === 'install.iso')!.title).toContain('Download');
  });

  it('needs no Debian machine and no answer files for an installation by hand', () => {
    const config = sample('ceph-3-node');
    config.install.method = 'manual';
    const prepare = ids(build(config).prepare);
    expect(prepare).toContain('install.media');
    expect(prepare).not.toContain('install.machine');
    expect(prepare).not.toContain('install.answers');
  });

  it('takes the original ISO for a new project, and leaves out the machine that builds ISOs', () => {
    const p = build(sample('ceph-3-node'));
    expect(sample('ceph-3-node').install.method).toBe('manual');
    expect(p.prepare.map((s) => s.id)).not.toContain('install.machine');
    expect(p.prepare.map((s) => s.id)).not.toContain('install.answers');
    expect(p.prepare.map((s) => s.id)).toContain('install.media');
  });

  it('writes answer files only for servers not installed yet', () => {
    const p = build(prepared(sample('ceph-3-node')), { '1': server('pve1') });
    const s = p.prepare.find((x) => x.id === 'install.answers')!;
    expect(s.files.map((f) => f.name)).toEqual(['answer-pve2.toml', 'answer-pve3.toml']);
    expect(s.commands).not.toContain('pve1');
  });

  it('leaves out per server what the collected servers show', () => {
    const config = sample('ceph-3-node'); // enterprise repository
    const p = build(config, {
      '1': server('pve1'),
      '2': server('pve2', { repository: 'no-subscription' }),
    });
    // pve3 was not read: its installation stays, so does the ISO step.
    expect(ids(p.prepare)).toContain('install.iso');
    expect(ids(p.perNode[0]!)).not.toContain('install.nodes');
    expect(ids(p.perNode[0]!)).not.toContain('repos.configure');
    expect(ids(p.perNode[1]!)).toContain('repos.configure');
    expect(ids(p.perNode[2]!)).toContain('install.nodes');
    expect(p.alreadyDone.find((d) => d.id === 'repos.configure')?.hosts).toEqual(['pve1']);
  });

  it('does not count what was read before a server is installed anew', () => {
    const config = sample('ceph-3-node');
    const cluster = { name: config.cluster.clusterName, nodes: ['pve1', 'pve2', 'pve3'] };
    const old = Object.fromEntries(
      [1, 2, 3].map((n) => [String(n), server(`pve${n}`, { cluster, outdated: true })]),
    );
    const p = build(config, old);
    expect(p.alreadyDone).toEqual([]);
    expect(ids(p.cluster)).toContain('cluster.create');
    const report = verifyServers(config, planNetwork(config), old);
    expect([...report.passing, ...report.failing]).toEqual([]);
    expect(report.servers.every((s) => s.collectedAt === '')).toBe(true);
    // Nor do the health checks speak of it.
    const live = (servers: Record<string, ServerFacts>) =>
      evaluate(config, {}, undefined, 'en', servers).findings.filter((f) => f.live).length;
    const known = Object.fromEntries(
      Object.entries(old).map(([n, f]) => [n, { ...f, pveVersion: '8.4.1', outdated: undefined }]),
    );
    expect(live(known)).toBeGreaterThan(0);
    expect(
      live(
        Object.fromEntries(Object.entries(known).map(([n, f]) => [n, { ...f, outdated: true }])),
      ),
    ).toBe(0);
  });

  it('leaves out cluster formation when every server is in the planned cluster', () => {
    const config = sample('ceph-3-node');
    const cluster = { name: config.cluster.clusterName, nodes: ['pve1', 'pve2', 'pve3'] };
    const servers = Object.fromEntries(
      [1, 2, 3].map((n) => [String(n), server(`pve${n}`, { cluster })]),
    );
    const p = build(config, servers);
    expect(ids(p.cluster)).not.toContain('cluster.create');
    expect(ids(p.cluster)).not.toContain('cluster.join');
    // Another cluster name: nothing is left out.
    servers['3'] = server('pve3', { cluster: { ...cluster, name: 'other' } });
    expect(ids(build(config, servers).cluster)).toContain('cluster.create');
  });

  it('loads older projects with the installation not done', () => {
    const old = JSON.parse(JSON.stringify(createDefaultProject())) as {
      config: Record<string, unknown>;
    };
    delete old.config.install;
    expect(ProjectDataSchema.parse(old).config.install).toMatchObject({
      done: false,
      keyboard: 'en-us',
    });
  });
});

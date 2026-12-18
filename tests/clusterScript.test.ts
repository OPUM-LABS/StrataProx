/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { plannedOsds, renderClusterScript } from '../src/engine/clusterScript.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { renderClusterFw } from '../src/engine/firewall.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerDisk, type ServerFacts } from '../src/model/serverFacts.ts';
import { clusterSandbox, type ClusterSandbox } from './clusterSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
/** Yes to every question the script asks. */
const YES = 'y\n'.repeat(20);
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;

const disk = (name: string, serial: string, extra: Partial<ServerDisk> = {}): ServerDisk => ({
  name,
  sizeBytes: 3.84e12,
  rotational: false,
  transport: 'nvme',
  model: 'KCD6XLUL3T84',
  serial,
  used: false,
  ...extra,
});

/** A read server with the given disks (only the disks matter here). */
const read = (host: string, disks: ServerDisk[]): ServerFacts => ({
  collectedAt: '2026-12-18T10:00:00Z',
  host,
  fqdn: host,
  hardware: { vendor: '', product: '', serial: '', board: '', bios: '' },
  pveVersion: '9.1.2',
  cpu: null,
  memGib: null,
  uefi: true,
  virtualization: true,
  iommu: true,
  nics: [],
  disks,
  management: null,
  dns: null,
  bootDisk: null,
  cluster: null,
  ceph: false,
  storages: [],
  guests: { count: 0, vcpu: 0, ramGb: 0 },
  repository: null,
  live: structuredClone(EMPTY_LIVE),
});

/** Three servers, each with two free NVMe disks (serials S<n>0, S<n>1). */
const threeRead = () =>
  Object.fromEntries(
    [1, 2, 3].map((n) => [
      String(n),
      read(`pve${n}`, [disk('nvme0n1', `S${n}0`), disk('nvme1n1', `S${n}1`)]),
    ]),
  );

const script = (config: ProjectConfig, servers: Record<string, ServerFacts> = threeRead()) =>
  renderClusterScript(config, planNetwork(config), servers)!.code;

let box: ClusterSandbox | null = null;
afterEach(() => {
  box?.cleanup();
  box = null;
});

describe('cluster & storage script', SCRIPT_TEST, () => {
  for (const s of SAMPLES) {
    it(`${s.id}: is valid bash, or not needed for a single server without Ceph`, () => {
      const config = s.build(NOW).config;
      const r = renderClusterScript(config, planNetwork(config), {});
      if (config.cluster.deployment !== 'cluster' && config.storage.primary !== 'ceph')
        expect(r).toBeNull();
      else execFileSync('bash', ['-n'], { input: r!.code });
    });
  }

  it('creates the cluster, stops for the joins, then sets up Ceph; a second run changes nothing', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const dry = box.run([]);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain(
      '> would run on pve1: pvecm create pve-ceph --link0 10.10.20.11 --link1 10.10.21.11',
    );
    expect(dry.out).toContain(
      'on pve2: pvecm add 10.10.10.11 --link0 10.10.20.12 --link1 10.10.21.12',
    );
    expect(box.log()).toEqual([]);

    const first = box.run(['--apply'], YES);
    expect(first.code).toBe(0);
    expect(first.out).toContain('Then run this script again');
    expect(box.log()).toEqual([
      'pve1: pvecm create pve-ceph --link0 10.10.20.11 --link1 10.10.21.11',
      'pve1: pvesh set /cluster/options --migration secure,network=10.10.40.0/24',
      'pve1: pvesh set /cluster/options --ha shutdown_policy=migrate',
    ]);

    box.join('pve2', 'pve3');
    expect(box.run(['--apply'], YES).code).toBe(0);
    expect(box.log().slice(3)).toEqual([
      'pve1: pveum group add admins --comment Proxmox VE administrators',
      'pve1: pveum acl modify / --groups admins --roles Administrator',
      'pve1: pveum user add alice@pve --groups admins',
      'pve1: pveum user add bob@pve --groups admins',
      'pve1: pveceph install --repository enterprise',
      'pve2: pveceph install --repository enterprise',
      'pve3: pveceph install --repository enterprise',
      'pve1: pveceph init --network 10.10.30.0/24',
      'pve1: pveceph mon create',
      'pve2: pveceph mon create',
      'pve3: pveceph mon create',
      'pve1: pveceph mgr create',
      'pve1: pveceph osd create /dev/nvme0n1',
      'pve1: pveceph osd create /dev/nvme1n1',
      'pve2: pveceph osd create /dev/nvme0n1',
      'pve2: pveceph osd create /dev/nvme1n1',
      'pve3: pveceph osd create /dev/nvme0n1',
      'pve3: pveceph osd create /dev/nvme1n1',
      'pve1: pveceph pool create vm-pool --size 3 --min_size 2 --add_storages',
    ]);

    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('Nothing needed to change.');
    expect(again.out).toContain('= pve2: /dev/nvme1n1 is an OSD');
    expect(box.log()).toHaveLength(22);
  });

  it('writes the day-2 setup: firewall switched off, admins, mail target; secrets left to do', () => {
    const config = sample('ceph-3-node');
    box = clusterSandbox(script(config));
    box.run(['--apply'], YES);
    box.join('pve2', 'pve3');
    const dry = box.run([]);
    expect(dry.out).toContain('> would write /etc/pve/firewall/cluster.fw');
    expect(dry.out).toContain('> would add smtp: strataprox to /etc/pve/notifications.cfg');
    expect(dry.out).toContain('Still to do by you (needs a secret):');
    expect(dry.out).toContain('  pveum passwd alice@pve');

    box.run(['--apply'], YES);
    const fw = box.file('etc/pve/firewall/cluster.fw');
    expect(fw).toBe(renderClusterFw(config, planNetwork(config)).trimEnd() + '\n');
    expect(fw).toContain('enable: 0');
    const cfg = box.file('etc/pve/notifications.cfg');
    expect(cfg).toContain('smtp: strataprox');
    expect(cfg).toContain('matcher: strataprox-errors');
    expect(cfg).not.toContain('password');
    expect(box.file('etc/pve/priv/notifications.cfg')).toBeNull();

    // Again: nothing changes, and the existing entries are recognised.
    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('= /etc/pve/firewall/cluster.fw is as planned');
    expect(again.out).toContain('= smtp: strataprox is in /etc/pve/notifications.cfg');
    expect(again.out).toContain('= User bob@pve exists');
    expect(again.out).toContain('Nothing needed to change.');
    expect(box.file('etc/pve/notifications.cfg')).toBe(cfg);
  });

  it('never overwrites a firewall file that differs, and adds to an existing notifications.cfg', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.put('etc/pve/firewall/cluster.fw', '[OPTIONS]\nenable: 1\n');
    box.put('etc/pve/notifications.cfg', 'sendmail: mail-to-root\n\tmailto-user root@pam\n');
    box.run(['--apply'], YES);
    box.join('pve2', 'pve3');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! /etc/pve/firewall/cluster.fw exists and differs from the plan');
    expect(r.out).toContain('-enable: 1');
    expect(box.file('etc/pve/firewall/cluster.fw')).toBe('[OPTIONS]\nenable: 1\n');
    const cfg = box.file('etc/pve/notifications.cfg')!;
    expect(
      cfg.startsWith('sendmail: mail-to-root\n\tmailto-user root@pam\n\nsmtp: strataprox\n'),
    ).toBe(true);
  });

  it('covers the day-2 steps it writes, and leaves notifications to the steps unless by mail', () => {
    const config = sample('ceph-3-node');
    const covers = (c: ProjectConfig) => renderClusterScript(c, planNetwork(c), {})!.covers;
    expect(covers(config)).toEqual(
      expect.arrayContaining(['security.firewall', 'security.admins', 'alerts.target']),
    );
    config.notifications.channel = 'gotify';
    expect(covers(config)).not.toContain('alerts.target');
    expect(renderClusterScript(config, planNetwork(config), {})!.code).not.toContain(
      'notifications.cfg',
    );
  });

  it('asks for the admin names when the plan has none', () => {
    const config = sample('ceph-3-node');
    config.security.admins = [];
    const code = renderClusterScript(config, planNetwork(config), {})!.code;
    expect(code).toContain('No admin names in the plan');
    expect(code).not.toContain('pveum user add');
  });

  it('never creates an OSD on a disk that holds data, and asks before each one', () => {
    box = clusterSandbox(script(sample('ceph-3-node')), { pve2: 'nvme1n1' });
    box.run(['--apply'], YES); // creates the cluster
    box.join('pve2', 'pve3');
    // Nobody answers: every OSD is skipped.
    const asked = box.run(['--apply']);
    expect(asked.out).toContain(
      '! pve2: /dev/nvme1n1 is not empty (partitions or a file system). Skipped',
    );
    expect(box.log().filter((l) => l.includes('osd create'))).toEqual([]);
    // No to the first disk, yes to the rest.
    box.run(['--apply'], 'n\n' + YES);
    expect(box.log()).not.toContain('pve1: pveceph osd create /dev/nvme0n1');
    expect(box.log()).toContain('pve1: pveceph osd create /dev/nvme1n1');
    box.run(['--apply'], YES);
    const osds = box.log().filter((l) => l.includes('osd create'));
    expect(osds).toHaveLength(5);
    expect(osds).not.toContain('pve2: pveceph osd create /dev/nvme1n1');
  });

  it('has no option to skip the OSD questions', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const r = box.run(['--apply', '--yes']);
    expect(r.code).not.toBe(0);
    expect(box.log()).toEqual([]);
  });

  it('finds a disk by its serial number when its name changed', () => {
    const servers = threeRead();
    // Read as sdb, now the server calls the disk with serial S10 nvme0n1.
    servers['1'] = read('pve1', [disk('sdb', 'S10')]);
    box = clusterSandbox(script(sample('ceph-3-node'), servers));
    box.run(['--apply'], YES);
    box.join('pve2', 'pve3');
    box.run(['--apply'], YES);
    expect(box.log()).toContain('pve1: pveceph osd create /dev/nvme0n1');
    expect(box.log()).not.toContain('pve1: pveceph osd create /dev/nvme1n1');
  });

  it('waits for the Ceph network before setting up Ceph', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.run(['--apply'], YES);
    box.join('pve2', 'pve3');
    box.down('10.10.30.13');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! The Ceph network does not answer from here: 10.10.30.13.');
    expect(box.log().some((l) => l.includes('pveceph'))).toBe(false);
  });

  it('stops when the server is in another cluster', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.write('cluster', 'other\n');
    const r = box.run(['--apply'], YES);
    expect(r.code).toBe(1);
    expect(r.out).toContain('This server is in cluster other, not pve-ceph. Stopped.');
    expect(box.log()).toEqual([]);
  });

  it('leaves OSDs of servers that were not read to be created by hand', () => {
    const servers = threeRead();
    delete servers['3'];
    const code = script(sample('ceph-3-node'), servers);
    expect(code).toContain("msg '! %s was not read with the collector");
    expect(code).not.toContain('osd pve3');
  });
});

describe('planned OSD disks', () => {
  it('takes free disks of the planned type, as many as planned', () => {
    const config = sample('ceph-3-node');
    config.storage.ceph.osdsPerNode = 2;
    const servers = {
      '1': read('pve1', [
        disk('sda', 'B1', { transport: 'sata', used: true }),
        disk('sdc', 'H1', { transport: 'sas', rotational: true }),
        disk('nvme0n1', 'N0', { used: true }),
        disk('nvme1n1', 'N1'),
        disk('nvme2n1', 'N2'),
        disk('nvme3n1', 'N3'),
      ]),
    };
    expect(plannedOsds(config, servers).map((o) => `${o.hostname}:${o.disk.name}`)).toEqual([
      'pve1:nvme1n1',
      'pve1:nvme2n1',
    ]);
    expect(plannedOsds(sample('homelab-2-node'), servers)).toEqual([]);
  });
});

describe('plan with the cluster script', () => {
  it('marks the steps it carries out and has none for a single server without Ceph', () => {
    const config = sample('ceph-3-node');
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en', threeRead());
    expect(plan.clusterScript?.filename).toBe('strataprox-cluster.sh');
    expect(plan.cluster.filter((s) => s.scripted).map((s) => s.id)).toEqual(
      expect.arrayContaining([
        'cluster.create',
        'storage.ceph-init',
        'storage.ceph-osd',
        'security.firewall',
        'security.admins',
        'alerts.target',
        'ha.policy',
      ]),
    );
    expect(plan.cluster.find((s) => s.id === 'cluster.join')?.scripted).toBeUndefined();
    const single = sample('ceph-3-node');
    single.cluster.deployment = 'standalone';
    single.storage.primary = 'zfs-replication';
    expect(buildDeploymentPlan(single, planNetwork(single)).clusterScript).toBeNull();
  });
});

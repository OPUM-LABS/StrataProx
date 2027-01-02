// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  cpuAdvice,
  decideGuest,
  DEFAULT_FOLDER,
  DEVICE_DOCS,
  folderTags,
  devicesFor,
  GUEST_DEFAULTS,
  guestCommands,
  guestGuide,
  guideApplies,
  guestNetworks,
  guestStorages,
  type GuestSpec,
} from '../src/engine/guestGuide.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { LOCALES } from '../src/i18n/types.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { GUEST_KINDS } from '../src/model/guests.ts';
import { PrimaryStorageSchema } from '../src/model/schema.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const spec = (kind: GuestSpec['kind'], patch: Partial<GuestSpec> = {}): GuestSpec => ({
  kind,
  ...GUEST_DEFAULTS[kind],
  storage: '',
  network: '',
  address: '',
  gateway: '',
  onboot: true,
  ha: false,
  device: 'none',
  folders: [],
  disks: [],
  nets: [],
  pool: '',
  ...patch,
});
const build = (s: GuestSpec, config: ProjectConfig = cleanConfig(), locale?: 'en' | 'de') =>
  guestCommands(s, config, planNetwork(config), {}, locale);
const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;

describe('VM or container', () => {
  it('chooses a container only when nothing needs a VM', () => {
    expect(decideGuest([]).choice).toBe('vm');
    expect(decideGuest(['light', 'shareGpu']).choice).toBe('container');
    expect(decideGuest(['light', 'docker'])).toEqual({
      choice: 'vm',
      because: ['docker'],
      against: [],
    });
    expect(decideGuest(['windows', 'shareGpu']).against).toEqual(['shareGpu']);
  });
});

describe('values from the plan', () => {
  it('picks the CPU type by live migration', () => {
    expect(cpuAdvice(cleanConfig(nodes(1))).type).toBe('host');
    expect(cpuAdvice(cleanConfig()).type).toBe('x86-64-v2-AES');
    expect(cpuAdvice(cleanConfig({ backup: { features: { nestedVirt: true } } })).reason).toBe(
      'nested',
    );
  });

  it('offers the VM VLAN without SDN and the VNets with it', () => {
    const linux = cleanConfig({ network: { stack: 'linux' } });
    const [net] = guestNetworks(linux, planNetwork(linux));
    expect(net!.bridge).toMatch(/^vmbr\d/);
    expect(net!.tag).toBe(linux.network.addressing.vlans.vm!.id);
    const sdn = cleanConfig({ network: { stack: 'sdn' } });
    // The bridge below them comes last, so a new guest starts on a VNet.
    expect(guestNetworks(sdn, planNetwork(sdn)).map((n) => [n.bridge, n.tag])).toEqual([
      ...sdn.network.sdn.vnets.map((v) => [v.id, null]),
      ['vmbr0', null],
    ]);
  });

  it('finds a storage for VMs with every main storage', () => {
    for (const primary of PrimaryStorageSchema.options) {
      const config = cleanConfig({ storage: { primary } });
      expect(guestStorages(config, false).length, primary).toBeGreaterThan(0);
      expect(guestStorages(config, true).length, primary).toBeGreaterThan(0);
    }
  });
});

describe('commands for a new guest', () => {
  it('gives Windows UEFI, TPM and the driver CD', () => {
    const { code } = build(spec('windows'));
    expect(code).toContain('--bios ovmf');
    expect(code).toContain('pre-enrolled-keys=1');
    expect(code).toMatch(/--tpmstate0 \S+:1,version=v2\.0/);
    expect(code).toContain('VIRTIO-WIN-ISO');
  });

  it('creates containers unprivileged, with address and VLAN', () => {
    const config = cleanConfig({ network: { stack: 'linux' } });
    const { code } = build(
      spec('container', { address: '10.10.100.20/24', gateway: '10.10.100.1' }),
      config,
    );
    expect(code).toContain('--unprivileged 1');
    expect(code).toContain(`tag=${config.network.addressing.vlans.vm!.id}`);
    expect(code).toContain('ip=10.10.100.20/24,gw=10.10.100.1');
    expect(build(spec('container', { gateway: '10.10.100.1' })).code).not.toContain('gw=');
  });

  it('shares a GPU with containers only, and passes a whole card to VMs only', () => {
    expect(devicesFor('container')).not.toContain('pci');
    expect(devicesFor('linux')).not.toContain('igpu');
    expect(build(spec('container', { device: 'igpu' })).code).toContain('/dev/dri/renderD128');
    expect(build(spec('linux', { device: 'igpu' })).code).not.toContain('/dev/dri');
    expect(build(spec('linux', { device: 'pci' })).code).toContain('mapping=gpu');
    expect(build(spec('linux', { device: 'pci' }), cleanConfig(nodes(1))).code).toContain(
      '<PCI-ADDRESS>',
    );
  });

  it('adds HA in a cluster only and warns about local disks', () => {
    expect(build(spec('linux', { ha: true })).code).toContain('ha-manager add vm:100');
    expect(build(spec('linux', { ha: true }), cleanConfig(nodes(1))).code).not.toContain(
      'ha-manager',
    );
    expect(
      build(spec('linux', { ha: true }), cleanConfig({ storage: { primary: 'zfs-replication' } }))
        .warnings,
    ).toHaveLength(1);
  });

  it('maps USB sticks and folders on every server of a cluster', () => {
    const usb = build(spec('linux', { device: 'usb' })).code;
    expect(usb).toContain('/cluster/mapping/usb');
    expect(usb).toContain('--usb0 mapping=usb-stick');
    expect(usb.match(/--map 'node=/g)).toHaveLength(3);
    const single = cleanConfig(nodes(1));
    expect(build(spec('linux', { device: 'usb' }), single).code).not.toContain('mapping');
    // A shared folder needs a mapping on a single server too.
    const folder = build(spec('windows', { folders: [DEFAULT_FOLDER] }), single);
    expect(folder.code.match(/--map 'node=/g)).toHaveLength(1);
    expect(folder.code).toContain('--virtiofs0 dirid=media');
    expect(folder.after.at(-1)).toContain('WinFsp');
    expect(folder.warnings.join()).toMatch(/snapshots/);
  });

  it('lets a container with a shared folder migrate and replicate', () => {
    const folder = { host: '/mnt/nas', guest: '/data', nested: false };
    const cluster = build(spec('container', { folders: [folder] }));
    expect(cluster.code).toContain('--mp0 /mnt/nas,mp=/data,shared=1,replicate=0');
    expect(cluster.warnings).toHaveLength(2);
    const single = build(spec('container', { folders: [folder] }), cleanConfig(nodes(1)));
    expect(single.code).toContain('--mp0 /mnt/nas,mp=/data\n');
    expect(single.warnings).toHaveLength(1);
  });

  it('includes the mounts below a folder with an rbind entry at the top', () => {
    const { code } = build(
      spec('container', {
        folders: [{ host: '/mnt/nas', guest: '/data', nested: true }],
      }),
    );
    // The path in the container has no leading slash in a raw LXC entry.
    expect(code).toContain(
      "echo 'lxc.mount.entry: /mnt/nas data none rbind,create=dir 0 0'\n  cat",
    );
    expect(code).not.toContain('--mp0');
  });

  it('numbers several folders and mixes both kinds of mount', () => {
    const folders = [
      { host: '/mnt/a', guest: '/a', nested: false },
      { host: '/mnt/nas', guest: '/nas', nested: true },
      { host: '/srv/a', guest: '/b', nested: false },
    ];
    const ct = build(spec('container', { folders, device: 'igpu' }));
    expect(ct.code).toContain('--mp0 /mnt/a,mp=/a');
    expect(ct.code).toContain('--mp1 /srv/a,mp=/b');
    expect(ct.code.match(/lxc\.mount\.entry/g)).toHaveLength(1);
    expect(ct.code).toContain('/dev/dri');
    const vm = build(spec('linux', { folders }));
    // Short and repeated names still make valid, unique mapping IDs.
    expect(folderTags(folders)).toEqual(['dir-a', 'nas', 'dir-a-2']);
    expect(vm.code).toContain('--virtiofs2 dirid=dir-a-2');
    expect(vm.after.filter((a) => a.includes('mount -t virtiofs'))).toHaveLength(3);
  });

  it('creates further disks and network cards', () => {
    const disks = [
      { storage: '', sizeGb: 100, path: '', backup: true },
      { storage: '', sizeGb: 50, path: '', backup: false },
    ];
    const nets = [{ network: '', address: '10.0.5.2/24' }];
    const vm = build(spec('linux', { disks, nets }));
    expect(vm.code).toMatch(/--scsi1 \S+:100,\S*iothread=1,ssd=1 /);
    expect(vm.code).toMatch(/--scsi2 \S+:50,\S*ssd=1,backup=0 /);
    expect(vm.code).toContain('--net1 virtio,bridge=');
    expect(vm.after.join(' ')).toContain('2 further disks');

    // The template stays as it is; only the clone gets them.
    const [template, clone] = build(spec('cloud', { disks, nets })).code.split('qm clone');
    expect(template).not.toMatch(/--scsi1|--net1/);
    expect(clone).toMatch(/--scsi1 [\s\S]*--net1 [\s\S]*--ipconfig1 ip=10\.0\.5\.2\/24/);

    // Its folders are numbered after the disks, and nothing is backed up unless told.
    const ct = build(spec('container', { disks, nets, folders: [DEFAULT_FOLDER] })).code;
    expect(ct).toMatch(/--mp0 \S+:100,mp=\/data,backup=1/);
    expect(ct).toMatch(/--mp1 \S+:50,mp=\/data2,backup=0/);
    expect(ct).toContain(`--mp2 ${DEFAULT_FOLDER.host},`);
    expect(ct).toMatch(/--net1 name=eth1,bridge=\S+,ip=10\.0\.5\.2\/24,firewall=1/);
  });

  it('hints at a missing gateway', () => {
    const config = cleanConfig({ network: { stack: 'linux' } });
    const warnings = (gateway: string) =>
      build(spec('container', { address: '10.10.100.20/24', gateway }), config).warnings;
    expect(warnings('')).toHaveLength(1);
    expect(warnings('10.10.100.1')).toEqual([]);
  });

  it('opens the container shell last, so nothing is pasted into it', () => {
    const { code } = build(spec('container', { ha: true, device: 'igpu' }));
    expect(code).toContain('ha-manager add ct:200');
    expect(code.split('\n').at(-1)).toMatch(/^pct enter 200/);
  });

  it.skipIf(!hasBash)(
    'is valid bash for every choice, in both languages',
    () => {
      for (const locale of LOCALES)
        for (const count of [1, 3])
          for (const kind of GUEST_KINDS)
            for (const device of devicesFor(kind)) {
              const { code } = build(
                spec(kind, {
                  device,
                  ha: true,
                  folders: [DEFAULT_FOLDER, { host: '/mnt/nas', guest: '/data', nested: true }],
                  disks: [{ storage: '', sizeGb: 10, path: '/srv', backup: false }],
                  nets: [{ network: '', address: '' }],
                }),
                cleanConfig(nodes(count)),
                locale,
              );
              const r = spawnSync('bash', ['-n'], { input: code, encoding: 'utf8' });
              expect(r.stderr, `${locale} ${count} ${kind} ${device}`).toBe('');
              expect(code).not.toMatch(/undefined|NaN/);
            }
    },
    30_000,
  );
});

describe('the guide', () => {
  it('links every topic to a section of the Proxmox docs', () => {
    const docs = guestGuide(cleanConfig())
      .flatMap((s) => s.items)
      .flatMap((i) => i.doc ?? []);
    expect([...docs, ...Object.values(DEVICE_DOCS)].filter((d) => !/#\w+$/.test(d))).toEqual([]);
  });

  it('opens only the parts for the chosen kind of guest', () => {
    const open = (kind: GuestSpec['kind']) =>
      guestGuide(cleanConfig())
        .map((s) => s.id)
        .filter((id) => guideApplies(id, kind));
    expect(open('linux')).toEqual(['vm', 'mistakes']);
    expect(open('cloud')).toEqual(['vm', 'mistakes']);
    expect(open('windows')).toEqual(['vm', 'windows', 'mistakes']);
    expect(open('container')).toEqual(['container', 'mistakes']);
  });

  it('has an address of its own', () => {
    expect(parseHash(toHash({ view: 'guests' }))).toEqual({ view: 'guests' });
  });
});

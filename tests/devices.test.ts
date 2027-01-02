// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { readCollectorFile } from '../src/engine/collector.ts';
import {
  chosenCommands,
  chosenDevice,
  deviceChoices,
  deviceRows,
  graphicsCommands,
  realDevices,
  severalDevices,
  usedDevice,
} from '../src/engine/deviceChoice.ts';
import { folderCommands, guestCommands, plannedFiles } from '../src/engine/guestGuide.ts';
import { chosenImage } from '../src/engine/guestImages.ts';
import { changeKind, newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { type Guest, GuestsSchema } from '../src/model/guests.ts';
import { markSeen } from '../src/engine/guestStatus.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import type {
  LiveGuest,
  Mapping,
  PciDevice,
  ServerFacts,
  Template,
} from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';

const NOW = '2026-12-24T12:00:00Z';
const card = (address: string, id: string, patch: Partial<PciDevice> = {}): PciDevice => ({
  address,
  id,
  subsystem: '1458:1467',
  kind: 'gpu',
  name: 'NVIDIA GeForce RTX 3090',
  driver: '',
  group: 14,
  render: '',
  ...patch,
});
const NVIDIA = card('0000:01:00.0', '10de:2204');
const SOUND = card('0000:01:00.1', '10de:1aef', { kind: 'media' });
const IGPU = card('0000:00:02.0', '8086:4680', { render: 'renderD129', name: 'Intel UHD' });
const NIC = card('0000:41:00.0', '15b3:1017', { kind: 'network', name: 'Mellanox' });
const STICK = { id: '10c4:ea60', name: 'Zigbee', path: '1-4', tty: 'ttyUSB0' };

const [first] = readCollectorFile(JSON.stringify(fakeCluster()[0]));
const base = first!.parse.ok ? first!.parse.value : (null as never);
const server = (host: string, patch: Partial<ServerFacts>): ServerFacts => ({
  ...structuredClone(base),
  host,
  mappings: [],
  templates: [],
  ...patch,
});
const servers = (mappings: Mapping[] = [], templates: Template[] = []) => ({
  '1': server('pve1', {
    devices: { pci: [NVIDIA, SOUND, IGPU, NIC], usb: [STICK] },
    mappings,
    templates,
  }),
  '2': server('pve2', {
    devices: { pci: [{ ...NVIDIA, address: '0000:0a:00.0', group: 3 }], usb: [] },
    mappings,
    templates,
  }),
  '3': server('pve3', { devices: { pci: [], usb: [] }, mappings, templates }),
});
const GPU: Mapping = {
  type: 'pci',
  id: 'gpu',
  maps: [{ node: 'pve1', path: '0000:01:00', device: '10de:2204' }],
};
const guest = (kind: Guest['kind'], patch: Partial<Guest>): Guest => ({
  ...newGuest(kind, []),
  ...patch,
});
const config = cleanConfig();
const build = (g: Guest, s: Record<string, ServerFacts>) =>
  guestCommands(g, config, planNetwork(config), s);

describe('the collector', () => {
  it('reads cards, USB devices and mappings, but no serial number or note', SCRIPT_TEST, () => {
    const raw = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(raw).not.toContain('S3cret');
    const [item] = readCollectorFile(raw);
    if (!item!.parse.ok) throw new Error(item!.parse.error);
    const f = item!.parse.value;
    // Neither the ISA bridge nor the virtual function of the network card.
    expect(f.devices!.pci.map((d) => [d.address, d.kind])).toEqual([
      ['0000:00:02.0', 'gpu'],
      ['0000:01:00.0', 'gpu'],
      ['0000:01:00.1', 'media'],
      ['0000:03:00.0', 'console'],
    ]);
    expect(f.devices!.pci[1]).toMatchObject({
      id: '10de:2204',
      subsystem: '1458:1467',
      name: 'NVIDIA GeForce RTX 3090',
      group: 14,
    });
    expect(f.devices!.pci[0]!.render).toBe('renderD128');
    expect(f.devices!.usb).toEqual([{ ...STICK, name: 'Silicon Labs CP2102N' }]);
    expect(f.mappings).toEqual([
      GPU,
      { type: 'dir', id: 'media', maps: [{ node: 'pve1', path: '/mnt/media', device: '' }] },
    ]);
    expect(f.guests.list![0]!.check!.devices).toEqual([
      { type: 'pci', slot: 'hostpci0', ref: 'mapping:gpu' },
      { type: 'usb', slot: 'usb0', ref: '10c4:ea60' },
      { type: 'dir', slot: 'virtiofs0', ref: 'media' },
    ]);
    // With its mode and group, as Proxmox VE keeps them.
    expect(raw).toContain('dev0: /dev/dri/card1,mode=0666');
    expect(raw).toContain('dev1: /dev/dri/renderD128,gid=104');
  });

  it('tells a file from before apart from a server without devices', () => {
    expect(base.devices).toBeUndefined();
    expect(deviceChoices('pci', false, { '1': base })).toBeNull();
    expect(deviceChoices('usb', false, { '1': servers()['3'] })).toEqual([]);
  });
});

describe('the devices to choose from', () => {
  it('are the cards of all servers, each once, without what the host needs itself', () => {
    const choices = deviceChoices('pci', false, servers())!;
    expect(choices.map((c) => [c.value, c.nodes])).toEqual([
      ['10de:2204', ['pve1', 'pve2']],
      ['8086:4680', ['pve1']],
    ]);
  });

  it('put a mapping in the place of its card, also for a guest that chose the card before', () => {
    const s = servers([GPU]);
    expect(deviceChoices('pci', false, s)!.map((c) => c.value)).toEqual([
      'mapping:gpu',
      '8086:4680',
    ]);
    const g = { id: 100, device: 'pci' as const, deviceId: '10de:2204' };
    expect(chosenDevice(g, false, s)?.value).toBe('mapping:gpu');
    expect(chosenCommands(g, false, s)!.code).toEqual([
      'qm set 100 --machine q35 --hostpci0 mapping=gpu,pcie=1',
    ]);
  });

  it('give a container the device itself', () => {
    const s = servers([GPU]);
    expect(deviceChoices('igpu', true, s)!.map((c) => c.value)).toEqual(['8086:4680']);
    const code = (device: 'igpu' | 'usb', deviceId: string) =>
      chosenCommands({ id: 200, device, deviceId }, true, s)!.code.join('\n');
    expect(code('igpu', '8086:4680')).toContain('/dev/dri/renderD129');
    expect(code('usb', '10c4:ea60')).toContain('--dev0 /dev/ttyUSB0');
  });
});

describe('the commands for a chosen device', () => {
  const pci = (patch: Partial<Guest> = {}) =>
    guest('linux', { device: 'pci', deviceId: '10de:2204', ...patch });

  it('map it with all that Proxmox VE compares when the VM starts', () => {
    const { code, warnings } = build(pci(), servers());
    expect(code).toContain('pvesh create /cluster/mapping/pci --id gpu');
    // The whole card where it has several functions.
    expect(code).toContain(
      "--map 'node=pve1,path=0000:01:00,id=10de:2204,subsystem-id=1458:1467,iommugroup=14'",
    );
    expect(code).toContain(
      "--map 'node=pve2,path=0000:0a:00.0,id=10de:2204,subsystem-id=1458:1467,iommugroup=3'",
    );
    expect(code).toContain('--hostpci0 mapping=gpu,pcie=1');
    expect(code).not.toContain('<PCI');
    expect(warnings.join()).toContain('only in: pve1, pve2');
  });

  it('never take the name of another mapping', () => {
    const other: Mapping = { ...GPU, maps: [{ ...GPU.maps[0]!, device: '1002:744c' }] };
    expect(build(pci(), servers([other])).code).toContain('--id gpu-2');
  });

  it('warn about HA, an IOMMU that is off, and a device that is gone', () => {
    const fixable = (g: Guest, s: Record<string, ServerFacts>) => build(g, s).fixable.join(' ');
    expect(fixable(pci({ ha: true }), servers())).toContain('HA cannot start the guest');
    const off = servers();
    off['1'].devices!.pci[0] = { ...NVIDIA, group: null };
    expect(fixable(pci(), off)).toContain('The IOMMU is off on pve1');
    expect(fixable(pci({ deviceId: '1002:744c' }), servers())).toContain('No server has this');
  });

  it('take no host name from a file that could change a command', () => {
    const s = { '1': server("x'; reboot", { devices: { pci: [NVIDIA], usb: [] } }) };
    expect(chosenCommands(pci(), false, s)).toBeNull();
  });

  it('use a folder’s mapping that is there, and create only the others', () => {
    const media: Mapping = {
      type: 'dir',
      id: 'films',
      maps: [{ node: 'pve1', path: '/mnt/media', device: '' }],
    };
    const code = folderCommands(
      [
        { host: '/mnt/media', guest: '/mnt/media', nested: false },
        { host: '/srv/films', guest: '/mnt/films', nested: false },
      ],
      100,
      { container: false, nodes: ['pve1'], mappings: [media] },
    ).join('\n');
    expect(code.match(/mapping\/dir/g)).toHaveLength(1);
    expect(code).toContain('--virtiofs0 dirid=films');
    expect(code).toContain('--virtiofs1 dirid=films-2');
  });

  it('forget the device when a VM becomes a container', () => {
    const usb = guest('linux', { device: 'usb', deviceId: 'mapping:zigbee' });
    expect(changeKind(usb, 'container', [], config).deviceId).toBeUndefined();
    expect(changeKind(usb, 'windows', [], config).deviceId).toBe('mapping:zigbee');
  });
});

describe('a VM from a template', () => {
  const template = (id: number, name: string, patch: Partial<Template> = {}): Template => ({
    id,
    name,
    node: 'pve2',
    cloudInit: true,
    disk: 'scsi0',
    sizeGb: 3,
    ...patch,
  });
  const DEBIAN = template(9000, 'debian-13-template');
  const cloud = (image?: string, patch: Partial<Guest> = {}) =>
    guest('cloud', { image, ...patch } as Partial<Guest>);

  it('makes the template only when it is not there', () => {
    const before = build(cloud(), servers()).code;
    expect(before).toContain('qm template 9000');
    const after = build(cloud(), servers([], [DEBIAN])).code;
    expect(after).not.toContain('wget');
    expect(after).toContain('run this on pve2');
    // On this VM's own storage and network, not those of the template.
    expect(after).toMatch(/qm clone 9000 100 .*--storage \S+/);
    expect(after).toMatch(/qm set 100[\s\S]*--net0 virtio,bridge=/);
  });

  it('creates it only from an image whose checksum is right', () => {
    if (spawnSync('bash', ['-c', 'true']).status !== 0) return;
    const { code } = build(cloud('ubuntu-24.04'), {});
    expect(code).toContain("grep '[ *]noble-server-cloudimg-amd64.img$'");
    const steps = code.slice(0, code.indexOf('qm clone')).replaceAll('/root', '/') + '\n)';
    const run = (check: number) =>
      spawnSync(
        'bash',
        [
          '-c',
          `wget() { echo x; }; grep() { cat; }; sha256sum() { return ${check}; }; qm() { echo "qm $1"; }\n${steps}`,
        ],
        { encoding: 'utf8' },
      ).stdout.match(/^qm \w+/gm);
    expect(run(0)).toEqual(['qm create', 'qm template']);
    expect(run(1)).toBeNull();
    // A clone that fails, as its number was taken, must not go on to change that guest.
    const taken = spawnSync('bash', ['-c', `wget() { :; }; sha256sum() { :; }; grep() { cat; }; qm() { echo "qm $1"; [ "$1" != clone ]; }\n${code.replaceAll('/root', '/')}`], { encoding: 'utf8' }); // prettier-ignore
    expect(taken.stdout.trimEnd().split('\n').at(-1)).toBe('qm clone');
  });

  it('gives each image a template of its own, and avoids an ID that is taken', () => {
    const at = (image: string, templates: Template[]) =>
      chosenImage({ image }, servers([], templates)).template;
    expect(at('ubuntu-26.04', [])).toBe(9001);
    expect(at('debian-13', [template(9000, 'mine')])).toBe(9003);
    expect(at('debian-13', [template(500, 'debian-13-template')])).toBe(500);
  });

  it('copies a template of one’s own with its own disk, and Cloud-Init only if it has it', () => {
    const own = template(8000, 'golden', { cloudInit: false, disk: 'virtio0', sizeGb: 50 });
    const { code, fixable } = build(cloud('template:8000'), servers([], [own]));
    expect(code).toContain('qm clone 8000 100');
    expect(code).toContain('qm disk resize 100 virtio0');
    expect(code).not.toContain('--ciuser');
    expect(fixable.join()).toContain('50 GB');
  });
});

describe('the graphics card of a container', () => {
  const ARC = card('0000:03:00.0', '8086:56a5', { render: 'renderD128', name: 'Intel Arc A380' });
  const VEGA = card('0000:06:00.0', '1002:1636', { render: 'renderD128', name: 'AMD Vega' });
  const BOARD = card('0000:07:00.0', '1a03:2000', { kind: 'console', name: 'ASPEED' });
  const s = {
    '1': server('pve1', { devices: { pci: [BOARD, ARC], usb: [] } }),
    '2': server('pve2', { devices: { pci: [{ ...ARC, render: 'renderD129' }], usb: [] } }),
    '3': server('pve3', { devices: { pci: [VEGA], usb: [] } }),
  };
  type Used = NonNullable<LiveGuest['check']>['devices'];
  const live = (devices: Used, node = 'pve1'): LiveGuest => ({
    ...structuredClone(base.guests.list!.find((g) => g.type === 'container')!),
    ...{ id: 200, name: 'media', node },
    check: { ...structuredClone(base.guests.list![0]!.check!), devices },
  });
  const file = (slot: string, ref: string, more = {}) => ({ type: 'file' as const, slot, ref, ...more }); // prettier-ignore
  const both = [
    file('dev0', '/dev/dri/card1', { mode: '0666' }),
    file('dev1', '/dev/dri/renderD128', { mode: '0666' }),
  ];

  it('is known by either of its files, in any order, and is one device', () => {
    const arc = { device: 'intel', deviceId: '8086:56a5', deviceCard: true, deviceAccess: 'all' };
    expect(usedDevice(live(both), s)).toEqual(arc);
    expect(usedDevice(live([...both].reverse()), s)).toEqual(arc);
    expect(usedDevice(live([both[0]!]), s)).toEqual(arc);
    expect(usedDevice(live([file('dev0', '/dev/dri/renderD128', { gid: 104 })], 'pve3'), s)).toEqual({ device: 'amd', deviceId: '1002:1636' }); // prettier-ignore
    expect(severalDevices(live(both), s)).toBe(false);
    expect(severalDevices(live([...both, file('dev2', '/dev/ttyUSB0')]), s)).toBe(true);
  });

  it('comes from the servers with an import, without a word about several devices', () => {
    const raw = fakeCluster();
    for (const r of raw) {
      r.guestConfigs = r.guestConfigs.replace(/(lxc\/200\.conf\n)/, '$1dev0: /dev/dri/card1,mode=0666\ndev1: /dev/dri/renderD128,mode=0666\n'); // prettier-ignore
      r.system.pciNames = '0000:03:00.0 "VGA compatible controller" "Intel Corporation" "DG2 [Arc A380]" -r05 "ASRock" "Device 6006"'; // prettier-ignore
      r.system.devices = { usb: [], pci: [{ address: '0000:03:00.0', class: '0x030000', vendor: '0x8086', device: '0x56a5', driver: 'i915', render: 'renderD128' }] }; // prettier-ignore
    }
    const text = JSON.stringify({ strataprox: 'collector-bundle', version: 1, collectedAt: NOW, name: 'prod', servers: raw, errors: [] }); // prettier-ignore
    const facts = readCollectorFile(text).map((x) =>
      x.parse.ok ? x.parse.value : (null as never),
    );
    const ct = facts[0]!.guests.list!.find((g) => g.id === 200)!;
    expect(ct.check!.devices).toEqual(both);
    const at = Object.fromEntries(facts.map((f, i) => [String(i + 1), f]));
    expect(usedDevice(ct, at)).toMatchObject({ device: 'intel', deviceId: '8086:56a5' });
    expect(realDevices(ct, at)[0]!.name).toBe('Intel Arc A380');
  });

  it('is not guessed when a server has several and only the card file tells', () => {
    const two = { '1': server('pve1', { devices: { pci: [ARC, { ...VEGA, render: 'renderD129' }], usb: [] } }) }; // prettier-ignore
    expect(usedDevice(live([both[0]!]), two)).toMatchObject({ device: 'igpu' });
    expect(usedDevice(live([both[0]!]), two)).not.toHaveProperty('deviceId');
    expect(usedDevice(live(both), two)).toMatchObject({ deviceId: '8086:56a5' });
  });

  it('is shown as Proxmox VE has it, with who may use it', () => {
    expect(realDevices(live(both), s)).toEqual([
      { slot: 'dev0', ref: '/dev/dri/card1', name: 'Intel Arc A380', options: 'mode=0666', access: 'everybody in the container' }, // prettier-ignore
      { slot: 'dev1', ref: '/dev/dri/renderD128', name: 'Intel Arc A380', options: 'mode=0666', access: 'everybody in the container' }, // prettier-ignore
    ]);
    const access = (more: object) =>
      realDevices(live([file('dev0', '/dev/dri/renderD128', more)]), s)[0]!.access;
    expect(access({ gid: 104 })).toBe('only group 104 in the container');
    expect(access({})).toBe('only root in the container');
    expect(access({ mode: '0666', readOnly: true })).toContain('read only');
    // From a read before that told no more than the path.
    const old = live([{ type: 'file', ref: '/dev/dri/renderD128' }]);
    expect(realDevices(old, s)[0]).toMatchObject({ slot: '', options: '', access: '' });
    const rows = deviceRows(s, [live([both[0]!])]);
    expect(rows.find((r) => r.key === '8086:56a5')!.guests).toEqual([{ id: 200, name: 'media' }]);
  });

  it('is offered by its maker', () => {
    const of = (d: 'intel' | 'amd' | 'igpu') => deviceChoices(d, true, s)!.map((c) => c.value);
    expect(of('intel')).toEqual(['8086:56a5']);
    expect(of('amd')).toEqual(['1002:1636']);
    expect(of('igpu')).toEqual(['8086:56a5', '1002:1636']);
  });

  it('gets the files and permissions that were chosen', () => {
    const code = (patch: Partial<Guest>) =>
      chosenCommands(guest('container', { id: 200, device: 'intel', deviceId: '8086:56a5', ...patch }), true, s)!.code.join('\n'); // prettier-ignore
    expect(code({})).toContain('pct set 200 --dev0 /dev/dri/renderD128,gid=$GID\n');
    expect(code({})).not.toContain('CARD');
    expect(code({})).toContain('on pve2 the same card is renderD129');
    const all = code({ deviceCard: true, deviceAccess: 'all' });
    expect(all).toContain('--dev0 /dev/dri/renderD128,mode=0666 --dev1 /dev/dri/$CARD,mode=0666');
    expect(all).not.toContain('getent');
    expect(code({ deviceCard: true })).toContain('--dev1 /dev/dri/$CARD,gid=$VIDEO');
    const planned = guest('container', { device: 'intel', deviceId: '8086:56a5', deviceCard: true }); // prettier-ignore
    expect(plannedFiles(planned, s)).toEqual([
      '/dev/dri/renderD128,gid=render',
      '/dev/dri/card*,gid=video',
    ]);
  });

  it('finds the card file of a render file', () => {
    const root = mkdtempSync(join(tmpdir(), 'spx-dri-'));
    for (const d of ['card1', 'renderD128'])
      mkdirSync(join(root, 'renderD128/device/drm', d), { recursive: true });
    const line = graphicsCommands(200, 'renderD128', { deviceCard: true, deviceAccess: 'all' }, 'en')[0]!; // prettier-ignore
    const run = spawnSync('bash', ['-c', `${line.replace('/sys/class/drm', root)}\necho "$CARD"`]);
    expect(run.stdout.toString()).toBe('card1\n');
    rmSync(root, { recursive: true });
  });

  it('is put right in projects from before, by its ID or by the next read', () => {
    const at = (deviceId?: string) =>
      GuestsSchema.parse([guest('container', { device: 'igpu', ...(deviceId ? { deviceId } : {}) })])[0]!.device; // prettier-ignore
    expect([at('8086:56a5'), at('1002:1636'), at()]).toEqual(['intel', 'amd', 'igpu']);
    const g = guest('container', { id: 200, name: 'media', device: 'igpu', seen: true });
    const read = { ...s, '1': { ...s['1'], guests: { ...s['1'].guests, list: [live(both)] } } };
    expect(markSeen([g], config, read)[0]).toMatchObject({
      device: 'intel',
      deviceId: '8086:56a5',
    });
    const known = markSeen([g], config, read);
    expect(markSeen(known, config, read)).toBe(known);
  });

  it('is in the documents with path and permission, as it is or as planned', () => {
    const doc = (g: Guest, list: LiveGuest[]) => {
      const c = cleanConfig();
      c.report = { ...c.report, level: 'full' };
      const read = { ...s, '1': { ...s['1'], guests: { ...s['1'].guests, list } } };
      return reportMarkdown(buildReport({ ...createDefaultProject(), config: c, guests: [g], servers: read }, { locale: 'en' }).report); // prettier-ignore
    };
    const g = guest('container', { id: 200, name: 'media', device: 'igpu', seen: true });
    const text = doc(g, [live(both)]);
    expect(text).toContain('Path and permission');
    expect(text).toContain('| media | Intel Arc A380 | dev0: /dev/dri/card1 (mode=0666: everybody in the container); dev1: /dev/dri/renderD128 (mode=0666: everybody in the container)'); // prettier-ignore
    const planned = doc({ ...g, id: 300, seen: false, device: 'intel', deviceId: '8086:56a5' }, []);
    expect(planned).toContain('Intel graphics: Intel Arc A380 | /dev/dri/renderD128,gid=render');
  });
});

describe('what the guests use', () => {
  const live = (devices: { type: 'pci' | 'usb' | 'file' | 'dir'; ref: string }[]) => ({
    ...structuredClone(base.guests.list![0]!),
    node: 'pve1',
    check: { ...structuredClone(base.guests.list![0]!.check!), devices },
  });

  it('is recognised by mapping, address, ID, port or device file', () => {
    const s = servers([GPU]);
    const of = (type: 'pci' | 'usb' | 'file' | 'dir', ref: string) =>
      usedDevice(live([{ type, ref }]), s);
    expect(of('pci', 'mapping:gpu')).toEqual({ device: 'pci', deviceId: 'mapping:gpu' });
    expect(of('pci', '0000:01:00')).toEqual({ device: 'pci', deviceId: '10de:2204' });
    expect(of('usb', '1-4')).toEqual({ device: 'usb', deviceId: '10c4:ea60' });
    expect(of('file', '/dev/dri/renderD129')).toEqual({ device: 'intel', deviceId: '8086:4680' });
    expect(of('file', '/dev/nvidia0')).toEqual({ device: 'nvidia' });
    expect(of('dir', 'media')).toBeNull();
  });

  it('is shown with each device; the host’s own parts only when a guest has them', () => {
    const rows = deviceRows(servers([GPU]), [live([{ type: 'pci', ref: 'mapping:gpu' }])]);
    expect(rows.map((r) => r.key)).toEqual(['10de:2204', '8086:4680', '10c4:ea60']);
    expect(rows[0]).toMatchObject({ mappings: ['gpu'], nodes: ['pve1', 'pve2'] });
    expect(rows[0]!.guests).toHaveLength(1);
    const nic = deviceRows(servers(), [live([{ type: 'pci', ref: '0000:41:00.0' }])]);
    expect(nic.map((r) => r.kind)).toContain('network');
  });

  it('comes along when a cluster is imported, with a mapped folder', () => {
    const roots = fakeCluster((s: Raw, i: number) => {
      s.system.devices = {
        pci:
          i === 1
            ? [{ address: '0000:41:00.0', class: '0x030000', vendor: '0x10de', device: '0x2204' }]
            : [],
        usb: [],
      };
      s.cluster.mappings =
        '# /etc/pve/mapping/directory.cfg\nmedia\n\tmap node=pve2,path=/mnt/media\n';
      s.guestConfigs = s.guestConfigs.replace(
        'hostpci0: 0000:41:00.0,pcie=1',
        'hostpci0: 0000:41:00.0,pcie=1\nvirtiofs0: media\nusb0: host=10c4:ea60',
      );
    });
    const r = importCluster(roots, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    expect(r.project.guests.find((g) => g.id === 101)).toMatchObject({
      device: 'pci',
      deviceId: '10de:2204',
      folders: [{ host: '/mnt/media', guest: '/mnt/media' }],
    });
    expect(r.lines.map((l) => l.text).join()).toContain('Only the first of several devices');
    expect(Object.values(r.project.servers)[0]!.templates).toMatchObject([
      { id: 9000, name: 'tmpl', node: 'pve1' },
    ]);
  });
});

it('keeps the names of templates out of links that share only the servers', async () => {
  const template = { id: 8000, name: 'golden', node: 'pve1', cloudInit: true, disk: '', sizeGb: 3 };
  const p = { ...createDefaultProject(), servers: servers([], [template]) };
  const r = await decodeShare(await encodeShare(p, { servers: true, guests: false }));
  expect(r.ok && r.project.servers['1']!.devices!.usb).toHaveLength(1);
  expect(JSON.stringify(r)).not.toContain('golden');
});

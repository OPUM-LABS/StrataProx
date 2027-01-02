// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { readCollectorFile } from '../src/engine/collector.ts';
import { createMissing, createServers, renderCreateScript } from '../src/engine/guestCreate.ts';
import { guestCommands } from '../src/engine/guestGuide.ts';
import { driversOf, isoChoices } from '../src/engine/guestImages.ts';
import { changeKind, newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { GuestKeySchema, GuestSchema, type Guest } from '../src/model/guests.ts';
import type { ServerFacts, Template } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { guestSandbox } from './guestSandbox.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';

const KEY = `ssh-ed25519 ${'AAAA'.padEnd(68, 'x')}`;
const config = cleanConfig();
config.meta.guestKey = KEY;
const plan = planNetwork(config);
const [first] = readCollectorFile(JSON.stringify(fakeCluster()[0]));
const base = first!.parse.ok ? first!.parse.value : (null as never);
const server = (host: string, patch: Partial<ServerFacts> = {}): ServerFacts => ({
  ...structuredClone(base),
  host,
  mappings: [],
  templates: [],
  isos: [],
  devices: { pci: [], usb: [] },
  ...patch,
});
const DEBIAN = 'local:iso/debian-13.iso';
const make = (kind: Guest['kind'], patch: Partial<Guest> = {}): Guest => ({
  ...newGuest(kind, []),
  ...patch,
});
const script = (g: Guest, servers: Record<string, ServerFacts> = {}) =>
  renderCreateScript(g, config, plan, servers, 'pve1');

describe('the ISO files', () => {
  it('come from the collector, without names a command could not take', SCRIPT_TEST, () => {
    const [item] = readCollectorFile(runCollectorSandbox(['--stdout']));
    if (!item!.parse.ok) throw new Error(item!.parse.error);
    expect(item!.parse.value.isos).toEqual([DEBIAN, 'local:iso/virtio-win-0.1.285.iso']);
    expect(base.isos).toBeUndefined();
    expect(isoChoices({ '1': base })).toBeNull();
  });

  it('are offered once, and the newest drivers are taken by themselves', () => {
    const s = {
      '1': server('pve1', { isos: [DEBIAN, 'local:iso/virtio-win-0.1.99.iso'] }),
      '2': server('pve2', { isos: [DEBIAN, 'local:iso/virtio-win-0.1.285.iso'] }),
    };
    expect(isoChoices(s)![0]).toEqual({ value: DEBIAN, nodes: ['pve1', 'pve2'] });
    expect(driversOf({}, s)).toBe('local:iso/virtio-win-0.1.285.iso');
    const code = guestCommands(
      make('windows', { iso: 'local:iso/win11.iso' }),
      config,
      plan,
      s,
    ).code;
    expect(code).toContain("--ide2 'local:iso/win11.iso,media=cdrom'");
    expect(code).toContain("--ide0 'local:iso/virtio-win-0.1.285.iso,media=cdrom'");
    expect(code).not.toMatch(/<|pvesm list/);
  });

  it('take no name that would end the option or the quotes', () => {
    for (const iso of ["local:iso/a'b.iso", 'local:iso/a,b.iso', 'local:iso/../x.iso', 'a.iso'])
      expect(GuestSchema.safeParse(make('linux', { iso })).success).toBe(false);
    expect(changeKind(make('linux', { iso: DEBIAN }), 'windows', [], config).iso).toBeUndefined();
  });
});

describe('the SSH key', () => {
  it('goes into the commands of VMs from a template and of containers', () => {
    for (const kind of ['cloud', 'container'] as const) {
      const { code } = guestCommands(make(kind), config, plan);
      expect(code).toContain(`echo '${KEY}' > "$KEY"`);
      expect(code).not.toContain('PUBLIC-KEY-FILE');
      expect(spawnSync('bash', ['-n'], { input: code }).status).toBe(0);
    }
  });
  it('is a public one, without its comment', () => {
    expect(GuestKeySchema.safeParse(KEY).success).toBe(true);
    for (const bad of [
      `${KEY} me@home`,
      "ssh-ed25519 AAAA'x",
      '-----BEGIN OPENSSH PRIVATE KEY-----',
    ])
      expect(GuestKeySchema.safeParse(bad).success).toBe(false);
  });
});

describe('what is missing', () => {
  it('is named before anything is run', () => {
    const missing = (g: Guest, c = config, s: Record<string, ServerFacts> = {}) =>
      createMissing(g, c, s).length;
    expect(missing(make('linux'))).toBe(1);
    expect(missing(make('linux', { iso: DEBIAN }))).toBe(0);
    expect(missing(make('windows'))).toBe(2);
    expect(missing(make('cloud'))).toBe(0);
    expect(missing(make('cloud'), cleanConfig())).toBe(1);
    expect(missing(make('container'), cleanConfig())).toBe(0);
    expect(missing(make('linux', { iso: DEBIAN, device: 'usb' }))).toBe(1);
    expect(missing(make('cloud', { image: 'template:950' }))).toBe(1);
  });

  it('leaves no placeholder in any script', () => {
    for (const g of [
      make('linux', { iso: DEBIAN }),
      make('windows', { iso: DEBIAN, driverIso: 'local:iso/virtio-win.iso' }),
      make('cloud'),
      make('container', { device: 'nvidia', pool: 'lab', ha: true }),
    ]) {
      expect(createMissing(g, config, {})).toEqual([]);
      const text = script(g);
      expect(text).not.toMatch(/<[A-Z-]+>/);
      expect(spawnSync('bash', ['-n'], { input: text }).status).toBe(0);
    }
  });
});

describe('the servers to choose from', () => {
  it('start with one that has the ISO, the template or the device', () => {
    const template: Template = {
      id: 9000,
      name: 'debian-13-template',
      node: 'pve3',
      cloudInit: true,
      disk: 'scsi0',
      sizeGb: 3,
    };
    const gpu = {
      address: '0000:01:00.0',
      id: '10de:2204',
      subsystem: '',
      kind: 'gpu' as const,
      name: 'GPU',
      driver: '',
      group: 1,
      render: '',
    };
    const s = {
      '1': server('pve1', { templates: [template] }),
      '2': server('pve2', { templates: [template], isos: [DEBIAN] }),
      '3': server('pve3', { templates: [template], devices: { pci: [gpu], usb: [] } }),
    };
    const order = (g: Guest) => createServers(g, config, plan, s).map((x) => [x.hostname, x.lacks]);
    expect(order(make('linux', { iso: DEBIAN }))[0]).toEqual(['pve2', null]);
    expect(order(make('cloud'))[0]).toEqual(['pve3', null]);
    expect(order(make('cloud'))[1]![1]).toBe('template');
    const withGpu = make('linux', { device: 'pci', deviceId: '10de:2204' });
    expect(order(withGpu)[0]).toEqual(['pve3', null]);
    // Without an IOMMU the card cannot be passed on.
    s['3'].devices!.pci[0] = { ...gpu, group: null as never };
    expect(createMissing({ ...withGpu, iso: DEBIAN }, config, s)).toHaveLength(1);
  });
});

describe('the script on a server', SCRIPT_TEST, () => {
  const open: ReturnType<typeof guestSandbox>[] = [];
  const box = () => {
    const b = guestSandbox();
    open.push(b);
    return b;
  };
  afterEach(() => open.splice(0).forEach((b) => b.remove()));
  const linux = make('linux', { iso: DEBIAN, name: 'web' });

  it('only shows what it would run without --apply', () => {
    const b = box();
    const r = b.run(script(linux));
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('= The ID 100 is free.');
    expect(r.out).toContain('~ Create the guest');
    expect(r.out).toContain('  qm create 100 --name web');
    expect(b.log()).toEqual([]);
    expect(b.conf(100)).toBeNull();
  });

  it('creates the guest and starts it, and refuses to do it twice', () => {
    const b = box();
    const r = b.run(script(linux), '--apply');
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('= The guest 100 is on pve1 and has been started.');
    expect(b.log().map((l) => l.split(' ').slice(0, 3).join(' '))).toEqual([
      'qm create 100',
      'qm start 100',
    ]);
    const again = b.run(script(linux), '--apply');
    expect(again.code).toBe(3);
    expect(again.out).toContain('! The ID 100 is taken: web on pve1.');
    expect(b.log()).toHaveLength(2);
  });

  it('finds a taken ID on the other servers and as a container too', () => {
    for (const path of ['pve2/qemu-server', 'pve1/lxc']) {
      const b = box();
      b.put(`etc/pve/nodes/${path}/100.conf`, 'hostname: other\n');
      const r = b.run(script(linux), '--apply');
      expect(r.code).toBe(3);
      expect(r.out).toContain('other');
      expect(b.log()).toEqual([]);
    }
  });

  it('stops before anything is run when something is not as planned', () => {
    const cases: [string, (b: ReturnType<typeof guestSandbox>) => void, Guest?][] = [
      ['This is pve9', (b) => b.stub('hostname', 'echo pve9')],
      ['no majority', (b) => b.stub('pvecm', "echo 'Quorate: No'")],
      ['is not active', (b) => b.stub('pvesm', 'exit 0')],
      ['too few', (b) => b.stub('nproc', 'echo 1')],
      ['is not on this server', () => {}, make('linux', { iso: 'local:iso/gone.iso' })],
      ['/mnt/media', () => {}, make('container', { folders: [{ host: '/mnt/media', guest: '/m', nested: false }] })], // prettier-ignore
      ['already creating', (b) => b.busy()],
    ];
    for (const [text, change, g = linux] of cases) {
      const b = box();
      change(b);
      const r = b.run(script(g), '--apply');
      expect(r.code, text).toBe(3);
      expect(r.out).toContain(text);
      expect(b.log()).toEqual([]);
    }
  });

  it('says what is left when a step fails, and removes nothing', () => {
    const b = box();
    b.fail('start');
    const r = b.run(script({ ...linux, ha: true }), '--apply');
    expect(r.code).toBe(1);
    expect(r.out).toContain('start went wrong');
    expect(r.out).toContain('! This step failed: Start it');
    expect(r.out).toContain('The guest 100 exists, but is not complete.');
    expect(r.out).toMatch(/== Not run any more ==\n~ Let HA watch it\n {2}ha-manager add vm:100/);
    expect(b.conf(100)).not.toBeNull();
    expect(b.log().join()).not.toMatch(/destroy|ha-manager/);
    const early = box();
    early.fail('create');
    expect(early.run(script(linux), '--apply').out).toContain('The guest 100 was not created.');
  });

  it('makes a template once and uses it for the next VM', () => {
    const b = box();
    // The checks of the image work in /root, which is not writable here.
    const local = (g: Guest) => script(g).replaceAll('/root', b.dir);
    const one = b.run(local(make('cloud', { name: 'one' })), '--apply');
    expect(one.code, one.out).toBe(0);
    expect(b.conf(9000)).toContain('template: 1');
    expect(b.log()).toContain(`key ${KEY}`);
    const two = b.run(local(make('cloud', { id: 101, name: 'two' })), '--apply');
    expect(two.code, two.out).toBe(0);
    expect(two.out).toContain('Template 9000 is there already');
    expect(b.log().filter((l) => l.startsWith('qm template'))).toHaveLength(1);
    const taken = box();
    taken.put('etc/pve/nodes/pve2/qemu-server/9000.conf', 'name: mine\n');
    expect(taken.run(script(make('cloud')), '--apply').code).toBe(3);
  });

  it('stops when the image does not match its checksum', () => {
    const b = box();
    b.stub('sha512sum', 'cat >/dev/null; echo "FAILED" >&2; exit 1');
    const r = b.run(script(make('cloud')).replaceAll('/root', b.dir), '--apply');
    expect(r.code).toBe(1);
    expect(b.log().join()).not.toContain('qm create');
  });

  it('creates a container with its key', () => {
    const b = box();
    const r = b.run(script(make('container', { pool: 'lab' })), '--apply');
    expect(r.code, r.out).toBe(0);
    expect(b.conf(200, 'lxc')).not.toBeNull();
    expect(b.log().join('\n')).toMatch(
      /pveum pool add lab\n[\s\S]*pct create 200 .*--ssh-public-keys/,
    );
  });
});

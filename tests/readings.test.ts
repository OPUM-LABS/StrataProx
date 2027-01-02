// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Deployments } from '../service/deployments.ts';
import { InstallDhcp } from '../service/dhcp.ts';
import { IsoStore } from '../service/isoStore.ts';
import { Projects } from '../service/projects.ts';
import { cpio, menuWithReader, readerImage } from '../service/readerIso.ts';
import { DHCP_IDLE } from '../service/readings.ts';
import { certificate } from '../service/tls.ts';
import type { ReadingState } from '../src/lib/serviceTypes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { asked } from './asked.ts';
import { collected, machine } from './bareMachines.ts';

const run = promisify(execFile);
const PASS = 'a passphrase long enough';
const HOUR = 3600_000;
const CARD = { name: 'eth1', addresses: [{ address: '198.51.100.5', prefix: 24 }], defaultRoute: false }; // prettier-ignore
const RANGE = { card: 'eth1', from: '198.51.100.200', to: '198.51.100.229', gateway: '', dns: '' };

/** “Read the servers” (PLAN.md): machines without Proxmox VE, before there is a deployment. */
describe('reading servers for the design', { timeout: 30_000 }, () => {
  // Short: the key agent's socket lies in a deployment's folder.
  const dir = mkdtempSync('/tmp/spx-');
  afterAll(() => {
    all.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const data = join(dir, 'data');
  const projects = new Projects(data);
  const id = crypto.randomUUID();
  projects.save(id, null, serializeProject(createDefaultProject()));
  // Later than the DHCP server, which has the real clock.
  let now = Date.parse('2100-01-02T12:00:00Z');
  const program = (name: string, text: string) => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${text}\n`);
    chmodSync(join(dir, name), 0o755);
    return join(dir, name);
  };
  const isos = new IsoStore(join(dir, 'isos'), () => {}, {
    fetchText: () => Promise.reject(new Error('offline')),
    fetchFile: () => Promise.reject(new Error('offline')),
  });
  const dhcp = () =>
    new InstallDhcp(join(dir, 'dhcp'), () => {}, {
      binary: program('dnsmasq', '[ "$1" = --version ] && exit 0\nexec sleep 60'),
      closedIn: () => false,
      cards: () => [CARD],
      probe: () => Promise.resolve(null),
    });
  const start = () =>
    new Deployments(data, () => {}, {
      ...{ projects, isos, dhcp: dhcp(), fingerprint: () => 'AB:CD', now: () => now },
      isoTool: program('tool', 'out=; for a; do [ "$prev" = --output ] && out=$a; prev=$a; done\n[ -n "$out" ] && echo iso > "$out"; exit 0'), // prettier-ignore
      isoPacker: program('packer', 'while [ $# -gt 0 ]; do [ "$1" = -extract ] && printf " linux /l proxmox-start-auto-installer\\n initrd /i\\n" > "$3"; shift; done'), // prettier-ignore
    });
  let all = start();
  const at = `/api/reading/${id}`;
  const get = async <T>(path = ''): Promise<T> =>
    JSON.parse(String((await api(asked({ deployments: all, projects }), at + path, new URLSearchParams(), null))!.body)) as T; // prettier-ignore
  const post = (path: string, given: object = {}) =>
    api(asked({ deployments: all, projects }), at + path, new URLSearchParams(), JSON.stringify(given)); // prettier-ignore
  const token = () => `Bearer strataprox:${all.readings.secretOf(id)}`;
  const settled = async (path = '/iso') => {
    for (let i = 0; i < 200; i++) {
      const s = await get<{ building: unknown; built: { reads?: boolean } | null; stored: { sha256: string | null }[] }>(path); // prettier-ignore
      if (!s.building && s.stored.every((x) => x.sha256)) return s;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('never ended');
  };

  it('needs no deployment and no passphrase, only a project', async () => {
    expect(await get<ReadingState>()).toEqual({
      since: null,
      machines: [],
      installs: false,
      stay: false,
      live: [],
    });
    expect((await post('/iso/build', { name: 'x' }))!.status).toBe(404);
    expect((await post(''))!.status).toBe(200);
    const secret = all.readings.secretOf(id);
    // Asked for again: the ISO that is written already keeps working.
    await post('');
    expect(all.readings.secretOf(id)).toBe(secret);
    expect((await get<ReadingState>()).since).toBe('2100-01-02T12:00:00.000Z');
    const gone = `/api/reading/${crypto.randomUUID()}`;
    expect((await api(asked({ deployments: all, projects }), gone, new URLSearchParams(), '{}'))!.status).toBe(404); // prettier-ignore
  });

  it('takes a machine only with the token, keeps its hardware alone, and sends it to sleep', () => {
    const body = collected(machine(1));
    expect(all.readings.take('Bearer strataprox:other', body)).toEqual({ status: 401 });
    expect(all.readings.knows('Bearer strataprox:other')).toBe(false);
    expect(all.readings.take(token(), 'nonsense')).toEqual({ status: 400 });
    expect(all.readings.take(token(), body)).toEqual({ status: 200, then: 'off' });
    const [one, ...more] = all.readings.state(id).machines;
    expect(more).toEqual([]);
    expect(one!.facts).toMatchObject({
      ...{ bare: true, host: '', management: null, dns: null, pveVersion: '' },
      hardware: { product: 'Server 1000', serial: 'EXAMPLE-1' },
    });
    // The address of the installer stays with the reading, for the question where the servers will
    // run; what goes into the project does not have it.
    expect(one!.from).toEqual({ cidr: '198.51.100.201/24', gateway: '198.51.100.1', dns: '198.51.100.1' }); // prettier-ignore
    expect(JSON.stringify(one!.facts)).not.toContain('198.51.100');
  });

  it('knows a machine that starts again, whatever its clock says', () => {
    now += 60_000;
    all.readings.take(token(), collected({ ...machine(1), ram: 512 }));
    const { machines } = all.readings.state(id);
    expect(machines).toHaveLength(1);
    expect(machines[0]).toMatchObject({
      ...{ firstSeen: '2100-01-02T12:00:00.000Z', at: '2100-01-02T12:01:00.000Z' },
      facts: { collectedAt: '2100-01-02T12:01:00.000Z' },
    });
    expect(machines[0]!.facts.memGib).toBeGreaterThan(400);
    all.readings.take(token(), collected(machine(2)));
    expect(all.readings.state(id).machines).toHaveLength(2);
  });

  it('gives addresses with the same DHCP server, and stops it when nobody reads any more', async () => {
    expect(await get('/dhcp')).toMatchObject({ available: true, running: null });
    expect((await post('/dhcp/start', RANGE))!.status).toBe(200);
    expect(await get('/dhcp')).toMatchObject({ running: { card: 'eth1', mine: true } });
    // It counts from the last machine.
    now += DHCP_IDLE - HOUR;
    all.readings.take(token(), collected(machine(2)));
    now += 2 * HOUR;
    all.readings.look();
    expect(await get('/dhcp')).toMatchObject({ running: { mine: true } });
    now += DHCP_IDLE;
    all.readings.look();
    expect(await get('/dhcp')).toMatchObject({ running: null, idle: true });
    await post('/dhcp/start', RANGE);
    expect(await get('/dhcp')).not.toHaveProperty('idle');
    await post('/dhcp/stop');
    expect(await get('/dhcp')).toMatchObject({ running: null });
  });

  it('builds the ISO, and is all there again after a restart', async () => {
    await isos.upload(Readable.from([Buffer.from('a Proxmox VE ISO')]), 16);
    const [{ name }] = isos.state().stored as unknown as [{ name: string }];
    await settled();
    expect((await post('/iso/build', { name, url: 'https://192.0.2.5:8443' }))!.status).toBe(200);
    expect(await settled()).toMatchObject({ built: { reads: true, from: name } });
    all.close();
    const before = all.readings.state(id);
    const secret = all.readings.secretOf(id);
    all = start();
    expect(all.readings.state(id)).toEqual(before);
    expect(all.readings.secretOf(id)).toBe(secret);
    expect(await settled()).toMatchObject({ built: { reads: true } });
  });

  it('says on a machine it could not read why nothing is installed', () => {
    const r = all.answer(token(), '{}', 'https://192.0.2.5:8443');
    expect(r).toMatchObject({ status: 404 });
    expect((r as { message: string }).message).toContain('there is no deployment yet');
    expect(all.answer('Bearer strataprox:other', '{}', '')).toEqual({ status: 404 });
  });

  it('installs with the same stick once there is a deployment, and knows its disks', async () => {
    const secret = all.readings.secretOf(id);
    await all.create(id, '', PASS);
    const { auto, iso } = all.of(id);
    expect(auto.state().token).toBe(`strataprox:${secret}`);
    // It moved over; there is one ISO at a time.
    expect((await iso.state()).built).toMatchObject({ reads: true });
    expect(await settled()).toMatchObject({ built: { reads: true } });
    expect(existsSync(join(data, 'reading', id, 'iso'))).toBe(false);
    // Now it goes on with the installer after it was read.
    expect(all.readings.take(token(), collected(machine(1)))).toEqual({ status: 200, then: 'install' }); // prettier-ignore
    expect((await get<ReadingState>()).installs).toBe(true);
    all.answer(token(), JSON.stringify({ network_interfaces: machine(1).macs.map((mac, i) => ({ mac, link: `eno${i + 1}` })) }), ''); // prettier-ignore
    const [m] = auto.state().machines;
    expect(m!.disks!.map((d) => d.name)).toEqual(['sda', 'sdb', 'sdc', 'sdd', 'sde', 'sdf']);
    expect(await post('/end')).toMatchObject({ status: 409 });
  });

  it('finds the chosen boot disks again by their serial number, whatever they are called now', () => {
    const { auto } = all.of(id);
    const [m] = auto.state().machines;
    const [mac] = machine(1).macs;
    const ask = () => all.answer(token(), JSON.stringify({ network_interfaces: machine(1).macs.map((mac) => ({ mac, link: 'eno1' })) }), 'https://192.0.2.5:8443'); // prettier-ignore
    const assign = (pattern: string, serials: string[]) =>
      auto.assign(m!.id, 1, mac!, { property: 'list', pattern, serials }, '');
    auto.setPassword('Test-Pass-4711');
    // The numbers have to be those of the names somebody saw.
    expect(() => assign('sda sdc', ['BOOT-1-1', 'BOOT-1-2'])).toThrow('input');
    expect(() => assign('sda sdb', ['BOOT-1-1', 'ELSEWHERE'])).toThrow('input');
    assign('sda sdb', ['BOOT-1-1', 'BOOT-1-2']);
    // One is not there any more: nothing is erased.
    const { disks } = machine(1);
    all.readings.take(token(), collected({ ...machine(1), disks: disks.slice(1) }));
    const refused = ask();
    expect(refused).toMatchObject({ status: 404 });
    expect((refused as { message: string }).message).toContain('nothing was installed or erased');
    expect(auto.state().machines[0]).toMatchObject({ disksGone: true, answeredAt: null });
    // All of them, but in another order: the data disks come first now.
    all.readings.take(token(), collected({ ...machine(1), disks: [...disks.slice(2), ...disks.slice(0, 2)] })); // prettier-ignore
    const answer = ask() as { text: string };
    expect(answer.text).toContain('disk-list = ["sde", "sdf"]');
    expect(auto.state().machines[0]).not.toHaveProperty('disksGone');
  });

  it('keeps the token for the next deployment, and forgets everything when it is ended', async () => {
    const secret = all.readings.secretOf(id);
    await all.end(id, true);
    expect(all.readings.secretOf(id)).toBe(secret);
    expect(all.readings.take(token(), collected(machine(1)))).toMatchObject({ then: 'off' });
    const [m] = all.readings.state(id).machines;
    await post('/forget', { machine: m!.id });
    expect(all.readings.state(id).machines.map((x) => x.id)).not.toContain(m!.id);
    const old = token();
    expect((await post('/end'))!.status).toBe(200);
    expect(all.readings.take(old, collected(machine(1)))).toEqual({ status: 401 });
    expect(existsSync(join(data, 'reading', id))).toBe(false);
  });

  it('knows the ISO of a deployment nobody read with before', async () => {
    await all.create(id, '', PASS);
    const { token: mine } = all.of(id).auto.state();
    expect(all.readings.knows(`Bearer ${mine}`)).toBe(true);
    all.readings.take(`Bearer ${mine}`, collected(machine(3)));
    expect(`strataprox:${all.readings.secretOf(id)}`).toBe(mine);
    expect(all.readings.state(id).machines).toHaveLength(1);
  });
});

describe('what the ISO gets beside Proxmox’s own files', () => {
  const target = { host: '192.0.2.5', port: 8443, token: 'strataprox:x', fingerprint: 'AB:CD', vlan: 20 }; // prettier-ignore
  const dir = mkdtempSync('/tmp/spx-iso-');
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const has = (program: string) => spawnSync(program, ['--version']).error === undefined;

  it('is an archive that unpacks as it was packed', () => {
    const image = cpio([
      { path: 'a', mode: 0o40755 },
      { path: 'a/odd', mode: 0o100600, data: Buffer.from('12345') },
    ]);
    expect(image.length % 4).toBe(0);
    expect(image.subarray(0, 6).toString()).toBe('070701');
    if (!has('cpio')) return;
    mkdirSync(join(dir, 'odd'));
    spawnSync('cpio', ['-id'], { cwd: join(dir, 'odd'), input: image });
    expect(readFileSync(join(dir, 'odd', 'a', 'odd'), 'utf8')).toBe('12345');
  });

  it('has scripts without a mistake, and writes to no disk', () => {
    const text = gunzipSync(readerImage(target)).toString('latin1');
    const of = (name: string) => {
      const from = text.indexOf(`strataprox/${name}\0`);
      return text.slice(from, text.indexOf('070701', from)).replace(/^[^\0]*\0+/, '').replace(/\0+$/, ''); // prettier-ignore
    };
    for (const name of ['init', 'hook', 'read.sh']) {
      const r = spawnSync('bash', ['-n'], { input: of(name), encoding: 'utf8' });
      expect(r.stderr, name).toBe('');
      expect(of(name), name).not.toMatch(/\b(dd|mkfs|wipefs|sgdisk|parted|zpool|mount)\b/);
    }
    expect(of('vlan')).toBe('20');
    expect(of('project')).toBe('');
    const named = gunzipSync(readerImage({ ...target, label: { code: '10001-100001', name: 'Zürich "2"' } })).toString('latin1'); // prettier-ignore
    expect(named).toContain('Project 10001-100001 Zurich 2');
    expect(JSON.parse(of('config.json'))).toEqual({ ...target, vlan: undefined, fingerprint: 'abcd' }); // prettier-ignore
  });

  it('leaves a menu alone that it does not know, and changes one only once', () => {
    expect(menuWithReader('menuentry x {\n linux /boot/linux26 quiet\n initrd /boot/initrd.img\n}')).toBeNull(); // prettier-ignore
    const odd = 'menuentry x {\n linux /l proxmox-start-auto-installer\n}\nmenuentry y {\n initrd /i\n}'; // prettier-ignore
    expect(menuWithReader(odd)).toBeNull();
    const menu = ' linux /l proxmox-start-auto-installer\n initrd /i';
    const once = menuWithReader(menu)!;
    expect(once).toBe(' linux /l proxmox-start-auto-installer rdinit=/strataprox/init\n initrd /i /boot/strataprox.img'); // prettier-ignore
    expect(menuWithReader(once)).toBeNull();
  });

  describe('sends what it read', { timeout: 30_000 }, () => {
    const { cert, key, fingerprint: mine } = certificate(join(dir, 'tls'));
    const got: { url: string; token: string; body: string }[] = [];
    let status = 200;
    let answer = '{"then":"off"}';
    const server = createServer({ cert, key }, (req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        got.push({ url: req.url!, token: String(req.headers.authorization), body });
        res.writeHead(status).end(answer);
      });
    });
    beforeAll(() => new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r())));
    afterAll(() => void server.close());
    /** `send.py` as in the ISO, with the two files of the machine in a folder here. */
    const send = async (fingerprint: string) => {
      const { port } = server.address() as AddressInfo;
      const text = gunzipSync(readerImage({ ...target, host: '127.0.0.1', port, fingerprint })).toString(); // prettier-ignore
      const cut = (from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)) + to.length); // prettier-ignore
      writeFileSync(join(dir, 'config.json'), cut('{"host"', '}'));
      writeFileSync(join(dir, 'read.json'), '{"a":1}');
      const script = cut('import hashlib', 'sys.exit(4)\n')
        .replace('/strataprox/config.json', join(dir, 'config.json'))
        .replace('/run/strataprox.json', join(dir, 'read.json'));
      writeFileSync(join(dir, 'send.py'), script);
      return run('python3', ['-I', join(dir, 'send.py')]).then(
        () => 0,
        (e: { code: number }) => e.code,
      );
    };

    it.skipIf(!has('python3'))('only to the StrataProx that built the ISO', async () => {
      expect(await send('00:11')).toBe(3);
      expect(got).toEqual([]);
      expect(await send(mine)).toBe(10);
      expect(got).toEqual([
        { url: '/install/read', token: 'Bearer strataprox:x', body: '{"a":1}' },
      ]);
      answer = '{"then":"install"}';
      expect(await send(mine)).toBe(0);
      answer = '{"then":"stay"}';
      expect(await send(mine)).toBe(11);
      status = 401;
      expect(await send(mine)).toBe(5);
    });
  });
});

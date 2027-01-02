// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PORTS_SCRIPT } from '../service/portsScript.ts';
import { LIVE_IDLE, Readings } from '../service/readings.ts';
import { certificate } from '../service/tls.ts';
import type { LiveMachine } from '../src/lib/serviceTypes.ts';
import { withBareServers } from '../src/engine/bareServers.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { namedNics, nicNameProblems, withPortNamed } from '../src/model/nicNames.ts';
import { ProjectConfigSchema } from '../src/model/schema.ts';
import { collected, machine } from './bareMachines.ts';

const ID = '11111111-1111-4111-8111-111111111111';
let now = Date.parse('2100-01-02T12:00:00Z');
let installs = false;

/** The part of the service that hears the machines. */
function readings(dir: string, clock = () => now) {
  return new Readings(dir, () => {}, {
    isos: {} as never,
    dhcp: { since: () => null, stop: () => {}, state: () => ({}) } as never,
    fingerprint: () => 'AB',
    known: () => true,
    deployment: () => (installs ? { secret: 'none', iso: {} as never } : null),
    deployed: () => [],
    now: clock,
  });
}
const told = (over: object = {}, ports: object[] = []) =>
  JSON.stringify({
    ...{ macs: machine(1).macs, via: 'eno1', failed: null },
    ports: ports.length ? ports : [1, 2, 3, 4].map((i) => ({ name: `eno${i}`, up: i === 1, speed: i === 1 ? 1000 : null, ago: null, neighbour: null })), // prettier-ignore
    ...over,
  });

describe('a machine that stays on', () => {
  let dir = '';
  let r: Readings;
  const token = () => `Bearer strataprox:${r.secretOf(ID)}`;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-ports-'));
    installs = false;
    r = readings(dir);
    r.begin(ID);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const read = (canStay = true) => r.take(token(), collected(machine(1)), canStay);

  it('does so only when somebody wants it and its stick can', () => {
    expect(read()).toMatchObject({ then: 'off' });
    r.setStay(ID, true);
    expect(read(false)).toMatchObject({ then: 'off' });
    expect(r.state(ID)).toMatchObject({ stay: true, oldIso: true });
    expect(read()).toMatchObject({ then: 'stay' });
    // Kept over a restart.
    expect(readings(dir).state(ID).stay).toBe(true);
    r.setStay(ID, false);
    expect(r.state(ID)).not.toHaveProperty('oldIso');
    expect(read()).toMatchObject({ then: 'off' });
  });

  it('tells its ports, and only with the token', () => {
    r.setStay(ID, true);
    read();
    expect(r.ports('Bearer strataprox:other', told())).toEqual({ status: 401 });
    expect(r.ports(token(), 'nonsense')).toEqual({ status: 400 });
    expect(r.ports(token(), told({ ports: [{ name: 'a b; reboot', up: true }] })).status).toBe(400);
    expect(r.ports(token(), told())).toEqual({ status: 200, answer: { then: 'stay' } });
    const [one] = r.liveOf(ID);
    expect(one).toMatchObject({ silent: 0, via: 'eno1', blinking: null, leaving: false });
    expect(one!.ports.map((p) => [p.name, p.up, p.ago])).toEqual([['eno1', true, null], ['eno2', false, null], ['eno3', false, null], ['eno4', false, null]]); // prettier-ignore
    r.ports(token(), told({}, [{ name: 'eno3', up: true, speed: 25000, ago: 2, neighbour: { name: 'core-1', port: '7' } }])); // prettier-ignore
    now += 3000;
    expect(r.liveOf(ID)[0]).toMatchObject({
      silent: 3,
      ports: [{ name: 'eno3', up: true, speedMbps: 25000, ago: 5, neighbour: { port: '7' } }],
    });
    expect(r.state(ID).live).toEqual([one!.id]);
  });

  it('lets one port blink, and says when a card cannot', () => {
    r.setStay(ID, true);
    read();
    r.ports(token(), told());
    const { id } = r.liveOf(ID)[0]!;
    expect(() => r.blink(ID, id, 'eno9')).toThrow();
    expect(() => r.blink(ID, 'other', 'eno2')).toThrow();
    r.blink(ID, id, 'eno2');
    expect(r.liveOf(ID)[0]!.blinking).toBe('eno2');
    const { answer } = r.ports(token(), told()) as { answer: { blink: { id: string; port: string } } }; // prettier-ignore
    expect(answer.blink.port).toBe('eno2');
    r.ports(token(), told({ failed: answer.blink.id }));
    expect(r.liveOf(ID)[0]).toMatchObject({ blinking: null, cannotBlink: ['eno2'] });
  });

  it('goes when nobody needs it, and on with the installation where there is one', () => {
    r.setStay(ID, true);
    read();
    r.ports(token(), told());
    r.leave(ID, r.liveOf(ID)[0]!.id);
    expect(r.ports(token(), told())).toMatchObject({ answer: { then: 'off' } });
    now += 11_000;
    expect(r.liveOf(ID)).toEqual([]);
    // Nobody did anything for a long time; a cable that is plugged in counts as something.
    r.ports(token(), told());
    now += LIVE_IDLE - 1000;
    expect(r.ports(token(), told({}, [{ name: 'eno2', up: true, ago: 1 }]))).toMatchObject({ answer: { then: 'stay' } }); // prettier-ignore
    now += LIVE_IDLE - 60_000;
    expect(r.ports(token(), told())).toMatchObject({ answer: { then: 'stay' } });
    now += 120_000;
    expect(r.ports(token(), told())).toMatchObject({ answer: { then: 'off' } });
    // Switched off for all, during an installation.
    now += 11_000;
    r.liveOf(ID);
    r.ports(token(), told());
    installs = true;
    r.setStay(ID, false);
    expect(r.ports(token(), told())).toMatchObject({ answer: { then: 'install' } });
  });
});

describe('the port somebody has found', () => {
  const taken = () => {
    const { facts } = (() => {
      const dir = mkdtempSync(join(tmpdir(), 'strataprox-ports-'));
      const r = readings(dir);
      r.begin(ID);
      r.take(`Bearer strataprox:${r.secretOf(ID)}`, collected(machine(1)));
      const [m] = r.state(ID).machines;
      rmSync(dir, { recursive: true, force: true });
      return m!;
    })();
    return withBareServers(createDefaultConfig(), [{ node: 1, facts }]);
  };
  const names = (c: ReturnType<typeof taken>, node = 1) => namedNics(c, node).map((n) => n.name);

  it('changes places with the one that had the name', () => {
    const c = taken();
    expect(names(c)).toEqual(['eno1', 'eno2', 'eno3', 'eno4']);
    const [, , third] = namedNics(c, 1);
    const now = withPortNamed(c, 1, third!.group, third!.position, 'eno4');
    expect(names(now)).toEqual(['eno1', 'eno2', 'eno4', 'eno3']);
    // The others stay as they were, nothing is there twice, and it fits into a project.
    expect(names(now, 2)).toEqual(names(c, 2));
    expect(nicNameProblems(now)).toEqual([]);
    expect(ProjectConfigSchema.safeParse(now).success).toBe(true);
    const back = withPortNamed(now, 1, third!.group, third!.position, 'eno3');
    expect(names(back)).toEqual(names(c));
    expect(withPortNamed(c, 1, third!.group, third!.position, 'eno3')).toBe(c);
  });

  it('works for a server with ports of its own', () => {
    const c = taken();
    c.network.nodePorts = { 2: { nicGroups: [{ count: 2, speed: '10G', names: ['a0', 'a1'] }] } };
    const now = withPortNamed(c, 2, 0, 0, 'a1');
    expect(names(now, 2)).toEqual(['a1', 'a0']);
  });
});

const hasPython = spawnSync('python3', ['--version']).error === undefined;

describe.skipIf(!hasPython)('the script on the machine', { timeout: 60_000 }, () => {
  const dir = mkdtempSync('/tmp/spx-ports-');
  const net = join(dir, 'net');
  const { cert, key, fingerprint } = certificate(join(dir, 'tls'));
  let r: Readings;
  let reachable = true;
  const server = createServer({ cert, key }, (req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      if (!reachable) return void req.socket.destroy();
      const { status, answer } = r.ports(String(req.headers.authorization), body);
      res.writeHead(status).end(answer ? JSON.stringify(answer) : '');
    });
  });
  const put = (card: string, name: string, value: string) => writeFileSync(join(net, card, name), `${value}\n`); // prettier-ignore
  const turns: Record<string, number> = {};
  const plug = (card: string, up: boolean) => {
    put(card, 'carrier', up ? '1' : '0');
    put(card, 'carrier_changes', String((turns[card] = (turns[card] ?? 0) + 1)));
  };
  let running: ChildProcess;
  let end: Promise<number | null>;
  beforeAll(async () => {
    installs = false;
    r = readings(join(dir, 'data'), Date.now);
    r.begin(ID);
    r.setStay(ID, true);
    r.take(`Bearer strataprox:${r.secretOf(ID)}`, collected(machine(1)), true);
    machine(1).macs.forEach((mac, i) => {
      const card = `eno${i + 1}`;
      mkdirSync(join(net, card, 'device'), { recursive: true });
      put(card, 'address', mac);
      put(card, 'speed', '1000');
      plug(card, i === 0);
    });
    // Neither a card: a bridge, and one without a cable.
    mkdirSync(join(net, 'vmbr0'), { recursive: true });
    mkdirSync(join(net, 'wlan0', 'device'), { recursive: true });
    mkdirSync(join(net, 'wlan0', 'wireless'), { recursive: true });
    mkdirSync(join(dir, 'bin'));
    // The third one cannot blink.
    writeFileSync(join(dir, 'bin/ethtool'), `#!/bin/sh\necho "$*" >> ${dir}/blinks\n[ "$2" = eno3 ] && exit 1\nexec sleep 20\n`, { mode: 0o755 }); // prettier-ignore
    writeFileSync(join(dir, 'bin/ip'), `#!/bin/sh\necho "$*" >> ${dir}/ip\n[ "$1" = -o ] && echo "2: eno1    inet 127.0.0.1/8 scope global eno1"\nexit 0\n`, { mode: 0o755 }); // prettier-ignore
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ host: '127.0.0.1', port, token: `strataprox:${r.secretOf(ID)}`, fingerprint: fingerprint.replaceAll(':', '').toLowerCase() })); // prettier-ignore
    writeFileSync(join(dir, 'ports.py'), PORTS_SCRIPT);
    running = spawn('python3', ['-I', join(dir, 'ports.py')], {
      env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, STRATAPROX_DIR: dir, STRATAPROX_SYSNET: net, STRATAPROX_EVERY: '0.3' }, // prettier-ignore
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    end = new Promise((done) => running.on('exit', done));
  });
  afterAll(() => {
    running.kill();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const until = async (what: (m: LiveMachine) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const [m] = r.liveOf(ID);
      if (m && what(m)) return m;
      await new Promise((next) => setTimeout(next, 50));
    }
    throw new Error(`never: ${JSON.stringify(r.liveOf(ID))}`);
  };
  const port = (m: LiveMachine, name: string) => m.ports.find((p) => p.name === name)!;

  it('tells every port that is a card, and the one it reports through', async () => {
    const m = await until((x) => x.ports.length > 0);
    expect(m.ports.map((p) => p.name)).toEqual(['eno1', 'eno2', 'eno3', 'eno4']);
    expect(m.via).toBe('eno1');
    expect(port(m, 'eno1')).toMatchObject({ up: true, speedMbps: 1000, ago: null });
    // Without that, a card that is switched off tells nothing of its cable.
    expect(readFileSync(join(dir, 'ip'), 'utf8')).toContain('link set eno4 up');
  });

  it('sees a cable that is plugged in, and one that was out only for a moment', async () => {
    plug('eno3', true);
    expect(port(await until((m) => port(m, 'eno3').up), 'eno3').ago).toBeLessThan(5);
    // Two changes between two looks: only the counter tells.
    put('eno4', 'carrier_changes', '7');
    const m = await until((x) => port(x, 'eno4').ago !== null);
    expect(port(m, 'eno4').up).toBe(false);
  });

  it('tells later what happened while StrataProx was not reached', async () => {
    reachable = false;
    plug('eno1', false);
    await new Promise((next) => setTimeout(next, 700));
    plug('eno1', true);
    await new Promise((next) => setTimeout(next, 700));
    expect(port(r.liveOf(ID)[0]!, 'eno1').ago).toBeNull();
    reachable = true;
    const m = await until((x) => port(x, 'eno1').ago !== null);
    expect(port(m, 'eno1').up).toBe(true);
  });

  it('blinks when it is asked, once, and tells when a card cannot', async () => {
    const { id } = r.liveOf(ID)[0]!;
    r.blink(ID, id, 'eno3');
    await until((m) => m.cannotBlink.includes('eno3'));
    r.blink(ID, id, 'eno2');
    const lines = () => (existsSync(join(dir, 'blinks')) ? readFileSync(join(dir, 'blinks'), 'utf8').trim().split('\n') : []); // prettier-ignore
    for (let i = 0; i < 100 && lines().length < 2; i++) await new Promise((n) => setTimeout(n, 50));
    await new Promise((next) => setTimeout(next, 700));
    expect(lines()).toEqual(['-p eno3 15', '-p eno2 15']);
  });

  it('ends when it is told to', async () => {
    r.leave(ID, r.liveOf(ID)[0]!.id);
    expect(await end).toBe(10);
  });

  it('understands what a switch says of itself', () => {
    const part = (kind: number, data: Buffer) => {
      const head = Buffer.alloc(2);
      head.writeUInt16BE((kind << 9) | data.length);
      return Buffer.concat([head, data]);
    };
    const frame = (...parts: Buffer[]) => Buffer.concat([Buffer.alloc(14), ...parts, part(0, Buffer.alloc(0))]).toString('hex'); // prettier-ignore
    const from = PORTS_SCRIPT.indexOf('def plain'); // Its two functions alone.
    const code = PORTS_SCRIPT.slice(from, PORTS_SCRIPT.indexOf('def through'));
    const said = (hex: string) =>
      JSON.parse(spawnSync('python3', ['-I', '-c', `import json, struct\n${code}\nprint(json.dumps(neighbour(bytes.fromhex('${hex}'))))`], { encoding: 'utf8' }).stdout) as object; // prettier-ignore
    const id = (type: number, v: Buffer) => part(2, Buffer.concat([Buffer.from([type]), v]));
    expect(said(frame(part(1, Buffer.from('\x04abcdef')), id(5, Buffer.from('ether7')), part(5, Buffer.from('core-1'))))).toEqual({ name: 'core-1', port: 'ether7' }); // prettier-ignore
    // One that only gives an address says it in the description.
    expect(said(frame(id(3, Buffer.from([1, 2, 3, 4, 5, 6])), part(4, Buffer.from('Port 12'))))).toEqual({ name: '', port: 'Port 12' }); // prettier-ignore
    // Cut off, or nonsense: nothing breaks.
    expect(said('00'.repeat(14) + 'ffff')).toEqual({ name: '', port: '' });
  });
});

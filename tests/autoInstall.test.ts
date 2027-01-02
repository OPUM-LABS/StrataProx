// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readApp } from '../service/app.ts';
import { againText, ANSWER_FOR, AutoInstall, sizeOf, waitingText } from '../service/autoInstall.ts';
import { diskExamples, isQemu } from '../src/lib/diskExamples.ts';
import { bootDisksOk, diskNames, fetchedAnswer, waitAnswer } from '../src/engine/answerFile.ts';
import { sha512Crypt } from '../service/crypt.ts';
import type { Deployments } from '../service/deployments.ts';
import { Customers } from '../service/customers.ts';
import { Login } from '../service/login.ts';
import { Projects } from '../service/projects.ts';
import { createListener } from '../service/server.ts';
import { Servers } from '../service/servers.ts';
import { certificate } from '../service/tls.ts';
import { INSTALL_COUNTRIES, INSTALL_ZONES } from '../src/engine/installRegions.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';

/** Servers that were taken back after they were installed. */
const forgotten: number[] = [];

describe('the root password hash', () => {
  it('is the one of mkpasswd and openssl', () => {
    // The example of the specification, and `openssl passwd -6 -salt abc pw`.
    expect(sha512Crypt('Hello world!', 'saltstring')).toBe(
      '$6$saltstring$svn8UoSVapNtMuq1ukKS4tPQd8iKwSMHWjl/O817G3uBnIFNjnQJuesI68u4OTLiBFdcbYEdFCoEOfaS35inz1',
    );
    expect(sha512Crypt('pw', 'abc')).toBe(
      '$6$abc$MtSdWSZbhct2oe.SOqOUM2M/GA/uj5.vyVtJgRHgKi9uqXuWuJqOYE7H/YlsYGVg/YYzDV0xt3fEIwYt580.5.',
    );
    expect(sha512Crypt('pw')).toMatch(/^\$6\$[./0-9A-Za-z]{16}\$[./0-9A-Za-z]{86}$/);
  });
});

/** The installer's addresses through the real listener, with a deployment stood in for. */
describe('installing by itself', { timeout: 30_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'spx-install-'));
  const data = join(dir, 'data');
  mkdirSync(data);
  const logs: string[] = [];
  const project = createDefaultProject();
  const [first, second] = allNodes(project.config);
  const text = serializeProject(project);
  let now = Date.UTC(2027, 0, 4, 9);
  let deployment: string | null = '2027-01-04T08:00:00.000Z';
  const pinned: [number, string][] = [];
  let up = false;
  let lets: boolean | null = false;
  const auto = new AutoInstall(
    data,
    {
      createdAt: () => deployment,
      servers: () =>
        allNodes(project.config).map((n) => ({ index: n.index, hostname: n.hostname })),
      project: (given) => given,
      pin: (index, key) => pinned.push([index, key]),
      forget: () => undefined,
      up: async () => up,
      anybody: async () => false,
      letIn: async () => lets,
      connected: () => lets === true,
      block: (index) => `echo block for ${index}`,
    },
    (l) => logs.push(l),
    { now: () => now, fingerprint: () => 'AB:CD' },
  );
  let server: Server;
  let origin = '';
  let ca = '';
  const ask = (method: string, path: string, body = '', headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request(`${origin}${path}`, { method, ca, headers });
      req.on('error', reject);
      req.on('response', (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }),
        );
      });
      req.end(body || undefined);
    });
  const token = () => auto.state().token;
  /** What the installer sends, as in the example of the Proxmox wiki. */
  const info = (macs: string[], serial = 'SN-4711') =>
    JSON.stringify({
      $schema: { version: '1.1' },
      product: { fullname: 'Proxmox VE', product: 'pve', enable_btrfs: true },
      iso: { release: '9.3', isorelease: '1' },
      dmi: {
        system: { serial, name: 'R660', manufacturer: 'Dell Inc.', uuid: 'x' },
        baseboard: { serial: 'B1' },
        chassis: { serial: 'C1' },
      },
      network_interfaces: macs.map((mac, i) => ({ link: `ens${18 + i}`, mac })),
    });
  const MACS = ['52:54:00:12:34:56', '52:54:00:12:34:57'];
  const installer = (body = info(MACS), auth = `Bearer ${token()}`) =>
    ask('POST', '/install/answer', body, { authorization: auth });

  beforeAll(async () => {
    const app = join(dir, 'app');
    mkdirSync(app);
    writeFileSync(join(app, 'index.html'), '<!doctype html><html><body>app</body></html>');
    const cert = certificate(data);
    ca = cert.cert;
    server = createServer(
      { cert: cert.cert, key: cert.key },
      createListener({
        login: new Login(data, () => now),
        app: readApp(app),
        servers: new Servers(data, () => {}),
        customers: new Customers(data),
        projects: new Projects(data, () => {}),
        deployments: {
          answer: (a: string, b: string, base: string) => auto.answer(a, b, base),
          report: (b: string) => auto.report(b),
          firstBoot: (t: string) => auto.firstBoot(t),
        } as unknown as Deployments,
        log: (l) => logs.push(l),
        installWait: 60,
      }),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('answers nothing without the token, and lists a machine it does not know', async () => {
    const wrong = await installer(info(MACS), 'Bearer strataprox:wrong');
    expect([wrong.status, wrong.body]).toEqual([401, '']);
    expect((await installer(info(MACS), '')).status).toBe(401);
    expect(auto.state().machines).toEqual([]);
    expect((await installer('{"no":"interfaces"}')).status).toBe(400);
    // It installs nothing and lets the machine restart and ask again.
    const asked = await installer();
    expect(asked.status).toBe(200);
    expect(asked.body).toBe(waitAnswer(againText({})));
    expect(auto.state().machines).toEqual([
      expect.objectContaining({
        serial: 'SN-4711',
        vendor: 'Dell Inc.',
        model: 'R660',
        nics: [
          { mac: MACS[0], name: 'ens18' },
          { mac: MACS[1], name: 'ens19' },
        ],
        assigned: null,
      }),
    ]);
    // The same machine again is the same entry; a placeholder serial is none.
    await installer();
    await installer(info(['52:54:00:aa:bb:cc'], 'To be filled by O.E.M.'));
    expect(auto.state().machines.map((m) => m.serial)).toEqual(['SN-4711', '']);
  });

  it('stops at a prompt when nobody assigns a machine for 2 hours, and begins anew', async () => {
    const began = now;
    for (const minutes of [50, 100]) {
      now = began + minutes * 60_000;
      expect((await installer()).status).toBe(200);
    }
    now = began + 121 * 60_000;
    const over = await installer();
    // The installer prints the body of this 404.
    expect(over.status).toBe(404);
    expect(over.body).toContain('nobody assigned this machine within 120 minutes');
    // Silent for long, it was started anew.
    now += 61 * 60_000;
    expect((await installer()).status).toBe(200);
  });

  it('assigns only with a password, a known port and boot disks someone chose', () => {
    const [m] = auto.state().machines;
    const disks = { property: 'ID_SERIAL', pattern: 'Samsung_SSD_*' };
    expect(() => auto.assign(m!.id, first!.index, MACS[0]!, disks, text)).toThrow('noPassword');
    expect(() => auto.setPassword('short')).toThrow('short');
    auto.setPassword('a long root password');
    expect(readFileSync(join(data, 'install.json'), 'utf8')).not.toContain('a long root');
    expect(() => auto.assign(m!.id, 99, MACS[0]!, disks, text)).toThrow('input');
    expect(() => auto.assign(m!.id, first!.index, '52:54:00:00:00:00', disks, text)).toThrow(
      'input',
    );
    for (const pattern of ['*', '', 'a"b', 'x y'])
      expect(() =>
        auto.assign(m!.id, first!.index, MACS[0]!, { property: 'ID_SERIAL', pattern }, text),
      ).toThrow('input');
    expect(() =>
      auto.assign(m!.id, first!.index, MACS[0]!, { property: 'DEVNAME', pattern: 'sda' }, text),
    ).toThrow('input');
    // Device names: real ones, each once, no paths.
    for (const pattern of ['sda sda', '/dev/sda', 'sda*', ''])
      expect(() =>
        auto.assign(m!.id, first!.index, MACS[0]!, { property: 'list', pattern }, text),
      ).toThrow('input');
    // Typed by hand in an older version: the installer would stop at it.
    const typo = structuredClone(project);
    typo.config.install.timezone = 'Europe/Zurrich';
    expect(() => auto.assign(m!.id, first!.index, MACS[0]!, disks, serializeProject(typo))).toThrow(
      'input',
    );
    auto.assign(m!.id, first!.index, MACS[0]!, disks, text);
    const [, other] = auto.state().machines;
    expect(() => auto.assign(other!.id, first!.index, '52:54:00:aa:bb:cc', disks, text)).toThrow(
      'taken',
    );
  });

  let answer = '';
  it('answers the assigned machine once, with everything filled in', async () => {
    const r = await installer();
    expect(r.status).toBe(200);
    answer = r.body;
    expect(answer).toContain(`fqdn = "${first!.fqdn}"`);
    expect(answer).toMatch(/^root-password-hashed = "\$6\$/m);
    expect(answer).toContain('filter.ID_NET_NAME_MAC = "*525400123456"');
    expect(answer).toContain('filter.ID_SERIAL = "Samsung_SSD_*"');
    expect(answer).toContain(`url = "${origin}/install/done"`);
    expect(answer).toContain('cert-fingerprint = "AB:CD"');
    expect(answer).not.toContain('TODO');
    // It has the password now: the others get the same.
    expect(() => auto.setPassword('another long password')).toThrow('passwordUsed');
    // Once.
    now += 1000;
    const again = await installer();
    expect(again.status).toBe(404);
    expect(again.body).toContain('got its answer already');
    expect(auto.state().machines[0]!.answeredAt).not.toBeNull();
  });

  it('pins the host key the installer reports, and hands out the first-boot script', async () => {
    const reportToken = /^auth-token = "(.+)"$/m.exec(answer)![1]!;
    const bootUrl = /^url = "https:\/\/[^/]+(\/install\/first-boot\/.+)"$/m.exec(answer)![1]!;
    const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGVnTHZxbnB0c0RwZ3l3eE9qSmJ3cUJ6bVZ0dGx3eUo';
    const report = (token: string) =>
      JSON.stringify({
        $schema: { version: '1.3' },
        fqdn: first!.fqdn,
        'ssh-public-host-keys': { ed25519: `${key} root@${first!.hostname}`, rsa: 'ssh-rsa x' },
        disks: [
          [
            0,
            {
              size: 480103981056,
              'is-bootdisk': true,
              'udev-properties': {
                DEVNAME: '/dev/sda',
                ID_MODEL: 'Samsung_SSD_870',
                ID_SERIAL: 'Samsung_SSD_1',
              },
            },
          ],
          [1, { size: 1, 'is-bootdisk': false, 'udev-properties': { DEVNAME: '/dev/sdb' } }],
        ].map(([, d]) => d),
        token,
      });
    expect((await ask('POST', '/install/done', report('wrong'))).status).toBe(404);
    expect(pinned).toEqual([]);
    expect((await ask('POST', '/install/done', report(reportToken))).status).toBe(204);
    expect(pinned).toEqual([[first!.index, key]]);
    expect(auto.state().machines[0]!.reported).toMatchObject({
      bootDisks: ['sda (Samsung_SSD_870, 480 GB)'],
    });

    expect((await ask('GET', '/install/first-boot/wrongwrongwrongwrong')).status).toBe(404);
    // Fetching the script is no start: the installer does that. It has started once it answers.
    const script = await ask('GET', bootUrl);
    expect(script.status).toBe(200);
    // Started from the ISO again: it restarts by itself until that is gone, and is not held up.
    const once = await installer();
    expect([once.status, once.body]).toEqual([200, waitAnswer(againText({ reported: true }))]);
    expect(once.body).toContain('put the disk first in the boot order');
    // However late somebody looks after it.
    now += 5 * 3600_000;
    expect((await installer()).status).toBe(200);
    const started = async () => {
      now += 11_000;
      auto.state();
      await new Promise((r) => setTimeout(r, 0));
      return auto.state().machines[0]!.firstBootAt;
    };
    expect(await started()).toBeNull();
    // It answers, but Proxmox VE is still starting there: that is only waited for.
    up = true;
    expect(await started()).toBeNull();
    // The key is locked, or something runs there: not known.
    lets = null;
    expect(await started()).toBeNull();
    lets = true;
    expect(await started()).not.toBeNull();
    expect(auto.state().machines[0]!.keyMissing).toBeUndefined();
    expect(script.body).toMatch(/^#!\/bin\/bash\n/);
    expect(answer).toContain('ordering = "fully-up"');
    expect(script.body).toContain(`echo block for ${first!.index}`);
    // A day later the tokens are no good any more.
    now += 25 * 3600_000;
    expect((await ask('GET', bootUrl)).status).toBe(404);
  });

  it('lets an assignment run out, and starts again with a new deployment', async () => {
    // Forgotten after a day without an assignment; it asks again.
    expect(auto.state().machines).toHaveLength(1);
    await installer(info(['52:54:00:aa:bb:cc'], ''));
    const other = auto.state().machines[1]!;
    auto.assign(
      other.id,
      second!.index,
      '52:54:00:aa:bb:cc',
      {
        property: 'ID_MODEL',
        pattern: 'QEMU_HARDDISK',
      },
      text,
    );
    now += ANSWER_FOR + 1;
    expect((await installer(info(['52:54:00:aa:bb:cc'], ''))).status).toBe(404);
    auto.release(other.id);
    expect(auto.state().machines[1]!.assigned).toBeNull();
    // An installed one taken back counts as new, to install it again.
    expect(auto.state().machines[0]!.reported).not.toBeNull();
    auto.release(auto.state().machines[0]!.id);
    expect(auto.state().machines[0]).toMatchObject({
      assigned: null,
      answeredAt: null,
      reported: null,
      firstBootAt: null,
    });
    deployment = '2027-01-05T08:00:00.000Z';
    expect(auto.state()).toMatchObject({ password: false, machines: [] });
    deployment = null;
    expect(() => auto.state()).toThrow('notFound');
    expect((await installer(info(MACS), 'Bearer x')).status).toBe(404);
  });

  it('answers the installer only on its own addresses, and never with the app', async () => {
    expect((await ask('GET', '/install/answer')).status).toBe(404);
    expect((await ask('GET', '/install/../index.html')).status).not.toBe(200);
    expect(logs.join('\n')).not.toContain('a long root password');
  });
});

describe('a server that does not take the key by itself', () => {
  it('is said to need its password only after some minutes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-key-'));
    const project = createDefaultProject();
    const [node] = allNodes(project.config);
    let now = Date.UTC(2027, 0, 4, 9);
    let lets = false;
    let other = false;
    forgotten.length = 0;
    const auto = new AutoInstall(
      dir,
      {
        createdAt: () => '2027-01-04T08:00:00.000Z',
        servers: () => [{ index: node!.index, hostname: node!.hostname }],
        project: (given) => given,
        pin: () => undefined,
        forget: (index) => void forgotten.push(index),
        up: async () => true,
        anybody: async () => other,
        letIn: async () => lets,
        connected: () => lets,
        block: () => '',
      },
      () => undefined,
      { now: () => now },
    );
    auto.setPassword('a long root password');
    const mac = '52:54:00:12:34:56';
    const body = JSON.stringify({ network_interfaces: [{ link: 'ens18', mac }] });
    const ask = () => auto.answer(`Bearer ${auto.state().token}`, body, 'https://192.0.2.5:8443');
    ask();
    const { id } = auto.state().machines[0]!;
    const disks = { property: 'list', pattern: 'sda sdb' };
    auto.assign(id, node!.index, mac, disks, serializeProject(project));
    // Assigned, but it started from its disk, with something older on it.
    const seen = async (seconds: number) => {
      now += seconds * 1000;
      auto.state();
      await new Promise((r) => setTimeout(r, 0));
      return auto.state().machines[0]!.occupied;
    };
    other = true;
    expect(await seen(30)).toBeUndefined();
    expect(await seen(60)).toBe(true);
    other = false;
    expect(await seen(20)).toBeUndefined();
    other = true;
    expect(await seen(20)).toBe(true);
    now += 1000;
    const answer = (ask() as { text: string }).text;
    // It asked again, so it is the installer after all.
    expect(auto.state().machines[0]!.occupied).toBeUndefined();
    const token = /^auth-token = "(.+)"$/m.exec(answer)![1]!;
    const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGVnTHZxbnB0c0RwZ3l3eE9qSmJ3cUJ6bVZ0dGx3eUo';
    expect(auto.report(JSON.stringify({ token, 'ssh-public-host-keys': { ed25519: key } }))).toBe(true); // prettier-ignore
    const look = async (minutes: number) => {
      now += minutes * 60_000;
      auto.state();
      await new Promise((r) => setTimeout(r, 0));
      return auto.state().machines[0]!;
    };
    expect(await look(2)).toMatchObject({ firstBootAt: null });
    expect(await look(3)).toMatchObject({ firstBootAt: null });
    const given = await look(8);
    expect(given.firstBootAt).not.toBeNull();
    expect(given.keyMissing).toBe(true);
    // StrataProx goes on trying: it takes the key later, by itself or after the password.
    lets = true;
    const later = await look(2);
    expect(later.keyMissing).toBeUndefined();
    expect(later.firstBootAt).toBe(given.firstBootAt);
    expect(forgotten).toEqual([]);
    auto.release(id);
    expect(auto.state().machines[0]!.keyMissing).toBeUndefined();
    // The server is to be installed again: until then it is none, and the deployment does not end.
    expect(forgotten).toEqual([node!.index]);
    expect(auto.state().machines[0]!.installedAs).toBe(node!.index);
    ask();
    expect(auto.state().machines[0]!.installedAs).toBeUndefined();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('a machine that asks before it is assigned', { timeout: 30_000 }, () => {
  const setup = async (installWait: number) => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-wait-'));
    const data = join(dir, 'data');
    mkdirSync(data);
    writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body>app</body></html>');
    const project = createDefaultProject();
    const auto = new AutoInstall(
      data,
      {
        createdAt: () => '2027-01-04T08:00:00.000Z',
        servers: () => allNodes(project.config),
        project: (given) => given,
        pin: () => undefined,
        forget: (index) => void forgotten.push(index),
        up: async () => false,
        anybody: async () => false,
        letIn: async () => null,
        connected: () => false,
        block: () => '',
      },
      () => undefined,
      {},
    );
    auto.setPassword('a long root password');
    const cert = certificate(data);
    const server = createServer(
      { cert: cert.cert, key: cert.key },
      createListener({
        login: new Login(data),
        app: readApp(dir),
        servers: new Servers(data, () => {}),
        customers: new Customers(data),
        projects: new Projects(data, () => {}),
        deployments: {
          answer: (a: string, b: string, base: string) => auto.answer(a, b, base),
        } as unknown as Deployments,
        log: () => undefined,
        installWait,
      }),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const mac = '52:54:00:12:34:56';
    const ask = () => {
      const req = request(
        `https://127.0.0.1:${(server.address() as AddressInfo).port}/install/answer`,
        {
          method: 'POST',
          ca: cert.cert,
          headers: { authorization: `Bearer ${auto.state().token}` },
        },
      );
      const answer = new Promise<string>((resolve, reject) => {
        req.on('error', reject);
        req.on('response', (res) => {
          let body = '';
          res.on('data', (c: Buffer) => (body += c.toString()));
          res.on('end', () => resolve(body));
        });
      });
      req.end(JSON.stringify({ network_interfaces: [{ link: 'ens18', mac }] }));
      return { req, answer };
    };
    const listed = () => vi.waitFor(() => expect(auto.state().machines).toHaveLength(1), 4000);
    const assign = () =>
      auto.assign(
        auto.state().machines[0]!.id,
        allNodes(project.config)[0]!.index,
        mac,
        { property: 'list', pattern: 'sda sdb' },
        serializeProject(project),
      );
    const stop = () => {
      server.closeAllConnections();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    };
    return { auto, ask, listed, assign, stop };
  };

  it('gets its answer in the same request when someone assigns it meanwhile', async () => {
    const s = await setup(20_000);
    const { answer } = s.ask();
    await s.listed();
    s.assign();
    expect(await answer).toContain('disk-list = ["sda", "sdb"]');
    expect(s.auto.state().machines[0]!.answeredAt).not.toBeNull();
    s.stop();
  });

  it('says that taking a machine back does not stop what it installs', async () => {
    const s = await setup(20_000);
    const { answer } = s.ask();
    await s.listed();
    s.assign();
    await answer;
    const id = s.auto.state().machines[0]!.id;
    const server = s.auto.state().machines[0]!.assigned!.server;
    s.auto.release(id);
    expect(s.auto.state().machines[0]).toMatchObject({ assigned: null, goesOn: server });
    // Assigned again, but only the machine itself knows when it is through: when it asks.
    s.assign();
    expect(s.auto.state().machines[0]!.goesOn).toBe(server);
    await s.ask().answer;
    expect(s.auto.state().machines[0]!.goesOn).toBeUndefined();
    s.stop();
  });

  it('keeps the answer for the next time when it is gone', async () => {
    const s = await setup(20_000);
    const { req, answer } = s.ask();
    await s.listed();
    req.destroy();
    await expect(answer).rejects.toThrow();
    // The service hears of it; only then somebody assigns the machine.
    await new Promise((r) => setTimeout(r, 200));
    s.assign();
    await new Promise((r) => setTimeout(r, 1200));
    expect(s.auto.state().machines[0]!.answeredAt).toBeNull();
    expect(await s.ask().answer).toContain('disk-list = ["sda", "sdb"]');
    s.stop();
  });

  it('can never install anything with the answer to wait', () => {
    const text = waitAnswer(againText({}));
    // Restarting is only noted when the file can be read: every line that is required is there.
    for (const line of [
      'reboot-on-error = true',
      'keyboard = "en-us"',
      'fqdn = "waits.home.arpa"',
      'mailto = "root@home.arpa"',
      'source = "from-dhcp"',
      'filesystem = "ext4"',
    ])
      expect(text.split('\n')).toContain(line);
    // Four things of which each one stops it before a disk is touched.
    const country = /^country = (".*")$/m.exec(text)![1]!;
    expect(INSTALL_COUNTRIES).not.toContain(JSON.parse(country));
    expect(INSTALL_ZONES).not.toContain(/^timezone = "(.*)"$/m.exec(text)![1]);
    expect(text).not.toMatch(/password/);
    expect(text).toContain('disk-list = ["strataprox-waits"]');
    expect(text).not.toMatch(/filter|zfs|webhook|first-boot/);
    expect(text).toMatch(/^[\x20-\x7e\n]+$/);
  });
});

describe('what the installer shows without an answer', () => {
  it('says what to do next for a machine whose assignment ran out', () => {
    const text = waitingText({ assigned: { server: 0 }, answeredAt: null }, 120);
    expect(text).toContain('ran out (it is kept for 120 minutes)');
    expect(text).toMatch(/^[\x20-\x7e\n]+$/);
  });
});

describe('the boot disks in the answer', () => {
  it('takes device names, a mirror only with two', () => {
    expect(diskNames('sda, sdb  nvme0n1')).toEqual(['sda', 'sdb', 'nvme0n1']);
    expect(diskNames('sda sda')).toBeNull();
    expect(bootDisksOk({ property: 'list', pattern: 'sda' })).toBe(true);
    expect(bootDisksOk({ property: 'list', pattern: 'sda' }, true)).toBe(false);
    expect(bootDisksOk({ property: 'list', pattern: 'sda sdb' }, true)).toBe(true);
    expect(bootDisksOk({ property: 'ID_MODEL', pattern: '**' })).toBe(false);
    const answer = fetchedAnswer(createDefaultProject().config, 0, {
      passwordHash: '$6$x$y',
      managementMac: '52:54:00:12:34:56',
      bootDisks: { property: 'list', pattern: 'sda sdb' },
      base: 'https://192.0.2.5:8443',
      fingerprint: 'AB:CD',
      reportToken: 'r',
      firstBootToken: 'f',
    });
    expect(answer).toContain('disk-list = ["sda", "sdb"]');
    expect(answer).not.toMatch(/filter\.ID_(SERIAL|MODEL)/);
    expect([sizeOf(480103981056), sizeOf(1920383410176), sizeOf(8e9), sizeOf('x')]).toEqual([
      '480 GB',
      '1.9 TB',
      '8 GB',
      '',
    ]);
  });
});

describe('the examples for the boot disks', () => {
  it('fit a VM or a server, and the plan', () => {
    expect(isQemu({ vendor: '', model: 'Standard PC (Q35 + ICH9, 2009)' })).toBe(true);
    expect(isQemu({ vendor: 'Dell Inc.', model: 'PowerEdge R650' })).toBe(false);
    expect(diskExamples('list', true, true)).toEqual(['sda sdb', 'vda vdb']);
    expect(diskExamples('list', false, false)).toEqual(['sda', 'nvme0n1']);
    expect(diskExamples('ID_MODEL', true, true)).toEqual(['QEMU_HARDDISK']);
    // Every example can be assigned as it is.
    for (const property of ['list', 'ID_MODEL', 'ID_SERIAL'] as const)
      for (const qemu of [true, false])
        for (const mirror of [true, false])
          for (const pattern of diskExamples(property, qemu, mirror))
            expect(bootDisksOk({ property, pattern }, mirror)).toBe(true);
  });
});

/// <reference types="node" />
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readApp } from '../service/app.ts';
import { ANSWER_FOR, AutoInstall } from '../service/autoInstall.ts';
import { sha512Crypt } from '../service/crypt.ts';
import type { Deployments } from '../service/deployments.ts';
import { Login } from '../service/login.ts';
import { Projects } from '../service/projects.ts';
import { createListener } from '../service/server.ts';
import { Servers } from '../service/servers.ts';
import { certificate } from '../service/tls.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';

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
  const auto = new AutoInstall(
    data,
    {
      createdAt: () => deployment,
      servers: () =>
        allNodes(project.config).map((n) => ({ index: n.index, hostname: n.hostname })),
      project: (given) => given,
      pin: (index, key) => pinned.push([index, key]),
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
      network_interfaces: macs.map((mac, i) => ({ link: i === 0, mac })),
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
        projects: new Projects(data, () => {}),
        deployments: {
          answer: (a: string, b: string, base: string) => auto.answer(a, b, base),
          report: (b: string) => auto.report(b),
          firstBoot: (t: string) => auto.firstBoot(t),
        } as unknown as Deployments,
        log: (l) => logs.push(l),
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
    expect((await installer(info(MACS), 'Bearer strataprox:wrong')).status).toBe(401);
    expect((await installer(info(MACS), '')).status).toBe(401);
    expect(auto.state().machines).toEqual([]);
    expect((await installer('{"no":"interfaces"}')).status).toBe(400);
    expect((await installer()).status).toBe(404);
    expect(auto.state().machines).toEqual([
      expect.objectContaining({
        serial: 'SN-4711',
        vendor: 'Dell Inc.',
        model: 'R660',
        nics: [
          { mac: MACS[0], link: true },
          { mac: MACS[1], link: false },
        ],
        assigned: null,
      }),
    ]);
    // The same machine again is the same entry; a placeholder serial is none.
    await installer();
    await installer(info(['52:54:00:aa:bb:cc'], 'To be filled by O.E.M.'));
    expect(auto.state().machines.map((m) => m.serial)).toEqual(['SN-4711', '']);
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
    // Once.
    expect((await installer()).status).toBe(404);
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
          [0, { size: 1, 'is-bootdisk': true, 'udev-properties': { ID_SERIAL: 'Samsung_SSD_1' } }],
        ].map(([, d]) => d),
        token,
      });
    expect((await ask('POST', '/install/done', report('wrong'))).status).toBe(404);
    expect(pinned).toEqual([]);
    expect((await ask('POST', '/install/done', report(reportToken))).status).toBe(204);
    expect(pinned).toEqual([[first!.index, key]]);
    expect(auto.state().machines[0]!.reported).toMatchObject({ bootDisks: ['Samsung_SSD_1'] });

    expect((await ask('GET', '/install/first-boot/wrongwrongwrongwrong')).status).toBe(404);
    const script = await ask('GET', bootUrl);
    expect(script.status).toBe(200);
    expect(script.body).toMatch(/^#!\/bin\/bash\n/);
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

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  checkCommands,
  repairCommands,
  suggestedChoice,
  upsBlocks,
  upsServers,
  validUpsName,
  watchCommand,
  type UpsChoice,
  type UpsServer,
} from '../src/engine/upsGuide.ts';
import { LOCALES } from '../src/i18n/types.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster } from './clusterFixture.ts';

const server = (n: number, more: Partial<UpsServer> = {}): UpsServer => ({
  host: `pve${n}`,
  ip: `10.10.10.1${n}`,
  works: null,
  usb: [],
  apcupsd: false,
  ...more,
});
const servers = [server(1), server(2, { apcupsd: true }), server(3)];
const choice: UpsChoice = {
  connection: 'usb',
  kind: 'ups',
  name: 'ups1',
  at: 'pve1',
  on: ['pve1', 'pve2', 'pve3'],
  address: '',
  device: 'synology',
};

const boxes: string[] = [];
afterEach(() => boxes.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Servers as folders; programs that change a system only write down how they were called. */
function cluster() {
  const root = mkdtempSync(join(tmpdir(), 'ups-'));
  boxes.push(root);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const tool = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  for (const c of ['systemctl', 'udevadm', 'chown', 'chmod', 'ss', 'journalctl'])
    tool(c, `echo "$BOX ${c} $*" >> "${root}/log"`);
  // Installing creates the folder, as the package does.
  tool('apt-get', `echo "$BOX apt-get $*" >> "${root}/log"; mkdir -p "${root}/$BOX/etc/nut"`);
  tool('sleep', ':');
  tool('hostname', 'echo "$BOX"');
  tool('upsc', 'echo OL');
  // GNU's `-i`, also on a Mac.
  tool(
    'sed',
    `if [ "$1" = -i ]; then T=$(/usr/bin/mktemp); /usr/bin/env PATH=/usr/bin:/bin sed "$2" "$3" > "$T" && cat "$T" > "$3"; else PATH=/usr/bin:/bin sed "$@"; fi`,
  );
  tool('md5sum', `openssl md5 -r`);
  tool(
    'ssh',
    `n=\${1##*.1}; export BOX="pve$n"; echo "$BOX ssh" >> "${root}/log"; /usr/bin/env PATH=/usr/bin:/bin sed "s#${root}/pve1/#${root}/pve$n/#g" | bash -s`,
  );
  for (const n of [1, 2, 3])
    for (const d of ['etc/udev/rules.d', 'root'])
      mkdirSync(join(root, `pve${n}`, d), { recursive: true });
  const at = (box: string, path: string) => join(root, box, path);
  return {
    run(box: string, code: string, typed = 's3cret') {
      const here = code
        .replaceAll('/etc/', `${root}/${box}/etc/`)
        .replaceAll('/root/', `${root}/${box}/root/`)
        .replaceAll('</dev/tty', `<<<'${typed}'`);
      const r = spawnSync('bash', ['-c', here], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BOX: box },
      });
      return { status: r.status, out: r.stdout, err: r.stderr };
    },
    has: (box: string, path: string) => existsSync(at(box, path)),
    read: (box: string, path: string) => readFileSync(at(box, path), 'utf8'),
    write(box: string, path: string, text: string) {
      mkdirSync(join(at(box, path), '..'), { recursive: true });
      writeFileSync(at(box, path), text);
    },
    backups: (box: string) => readdirSync(at(box, 'root')),
    log: () => (existsSync(join(root, 'log')) ? readFileSync(join(root, 'log'), 'utf8') : ''),
  };
}
const block = (id: string, c = choice, list = servers) =>
  upsBlocks(c, list, 'en').find((b) => b.id === id)!.code;

describe('UPS on a USB cable', () => {
  it('sets up the server with the cable, then the others with one login', () => {
    const c = cluster();
    const first = c.run('pve1', block('setup'));
    expect(first.err).toBe('');
    expect(first.out.trim()).toBe('OL');
    expect(c.read('pve1', 'etc/nut/ups.conf')).toContain('[ups1]\n  driver = usbhid-ups');
    expect(c.read('pve1', 'etc/nut/ups.conf')).toContain('override.battery.charge.low = 20');
    const own = /password = (\w{32})/.exec(c.read('pve1', 'etc/nut/upsd.users'))![1];
    expect(c.read('pve1', 'etc/nut/upsmon.conf')).toContain(
      `MONITOR ups1@localhost 1 upsadmin ${own} primary`,
    );

    const others = c.run('pve1', block('others'));
    expect(others.err).toBe('');
    const users = c.read('pve1', 'etc/nut/upsd.users');
    const shared = /\[upsclient\]\n {2}password = (\w{32})\n {2}upsmon secondary/.exec(users)![1];
    expect(shared).not.toBe(own);
    for (const box of ['pve2', 'pve3']) {
      expect(c.read(box, 'etc/nut/upsmon.conf')).toBe(
        `MONITOR ups1@10.10.10.11 1 upsclient ${shared} secondary\nMINSUPPLIES 1\nSHUTDOWNCMD "/sbin/shutdown -h now"\n`,
      );
      expect(c.read(box, 'etc/nut/nut.conf')).toBe('MODE=netclient\n');
    }
    // Only where it runs.
    expect(c.log()).toContain('pve2 systemctl disable --now apcupsd');
    expect(c.log()).not.toContain('pve3 systemctl disable --now apcupsd');
    expect(c.read('pve1', 'etc/nut/upsd.conf')).toBe(
      'LISTEN 127.0.0.1 3493\nLISTEN 10.10.10.11 3493\n',
    );
    // No password on the screen.
    for (const p of [own!, shared!]) expect(first.out + others.out).not.toContain(p);

    // A second run changes neither the login nor the addresses.
    c.run('pve1', block('others'));
    expect(c.read('pve1', 'etc/nut/upsd.users')).toBe(users);
    expect(c.read('pve1', 'etc/nut/upsd.conf').match(/LISTEN/g)).toHaveLength(2);
  });

  it('changes nothing on the wrong server or where NUT is set up', () => {
    const c = cluster();
    const all = [
      ...upsBlocks(choice, servers, 'en').map((b) => b.code),
      ...Object.entries(repairCommands(choice, servers, 'en'))
        .filter(([k]) => !['apcupsd', 'old', 'silent', 'refused'].includes(k))
        .map(([, code]) => code),
    ];
    for (const code of all) {
      const r = c.run('pve3', code);
      expect(r.status).toBe(1);
      expect(r.out).toContain('Wrong server: run this on pve1.');
    }
    // The others need the first one.
    expect(c.run('pve1', block('others')).out).toContain('NUT does not know ups1 here yet');
    c.write('pve1', 'etc/nut/ups.conf', '[old]\n  driver = usbhid-ups\n');
    expect(c.run('pve1', block('setup')).out).toContain('NUT already knows a UPS here');
    expect(c.read('pve1', 'etc/nut/ups.conf')).toContain('[old]');
    expect(c.log()).toBe('');
  });

  it('keeps what others use in an existing setup', () => {
    const c = cluster();
    c.write('pve1', 'etc/nut/ups.conf', '[ups1]\n  driver = usbhid-ups\n');
    c.write('pve1', 'etc/nut/nut.conf', 'MODE=standalone\n');
    c.write('pve1', 'etc/nut/upsd.conf', 'LISTEN 0.0.0.0 3493\n');
    c.write('pve1', 'etc/nut/upsd.users', '[dashboard]\n  password = keep\n');
    c.write('pve1', 'etc/nut/upsmon.conf', 'POWERDOWNFLAG /etc/killpower\n');
    expect(c.run('pve1', block('others')).err).toBe('');
    expect(c.read('pve1', 'etc/nut/upsd.users')).toMatch(/^\[dashboard\]\n {2}password = keep\n/);
    expect(c.read('pve1', 'etc/nut/upsd.conf')).toBe('LISTEN 0.0.0.0 3493\n');
    expect(c.read('pve1', 'etc/nut/nut.conf')).toBe('MODE=netserver\n');
    expect(c.read('pve1', 'etc/nut/upsmon.conf')).toMatch(/^# POWERDOWNFLAG/);
    expect(c.backups('pve1')).toHaveLength(1);
  });

  it('leaves out servers on other power and knows power stations', () => {
    const c = cluster();
    const some: UpsChoice = { ...choice, kind: 'station', name: 'ecoflow', on: ['pve3'] };
    expect(c.run('pve1', block('setup', some)).err).toBe('');
    const conf = c.read('pve1', 'etc/nut/ups.conf');
    expect(conf).toContain('subdriver = "CyberPower.*"');
    expect(conf).toContain('override.battery.charge.low = 40');
    expect(c.read('pve1', 'etc/udev/rules.d/99-ecoflow-ups.rules')).toContain(
      'ATTR{idVendor}=="3746"',
    );
    expect(block('others', some)).toContain('root@10.10.10.13');
    expect(block('others', some)).not.toContain('10.10.10.12');
    expect(upsBlocks({ ...choice, on: ['pve1'] }, servers, 'en').map((b) => b.id)).toEqual([
      'setup',
    ]);
  });
});

describe('UPS on the network', () => {
  it('is the same on every server and asks for the community there', () => {
    const c = cluster();
    const net: UpsChoice = { ...choice, connection: 'network', address: '10.10.10.40' };
    const [b, ...rest] = upsBlocks(net, servers, 'en');
    expect(rest).toEqual([]);
    expect(b!.on).toEqual(['pve1', 'pve2', 'pve3']);
    for (const box of b!.on) {
      const r = c.run(box, b!.code);
      expect(r.out).not.toContain('s3cret');
      expect(c.read(box, 'etc/nut/ups.conf')).toContain(
        'driver = snmp-ups\n  port = 10.10.10.40\n  community = "s3cret"',
      );
      expect(c.read(box, 'etc/nut/upsmon.conf')).toContain('MONITOR ups1@localhost');
    }
    expect(upsBlocks({ ...net, address: '' }, servers, 'en')[0]!.code).toContain('<UPS-IP>');
  });
});

describe('UPS on a NAS or another device', () => {
  const nas: UpsChoice = { ...choice, connection: 'device', name: 'ups', address: '10.10.10.50' };
  const code = (c: UpsChoice) => upsBlocks(c, servers, 'en')[0]!.code;

  it('connects every server with the login of the device', () => {
    const c = cluster();
    // Just Enter takes what the NAS uses.
    const r = c.run('pve2', code(nas), '');
    expect(r.err).not.toMatch(/No such file|not found/);
    expect(c.read('pve2', 'etc/nut/upsmon.conf')).toContain(
      'MONITOR ups@10.10.10.50 1 monuser "secret" secondary\n',
    );
    expect(c.read('pve2', 'etc/nut/nut.conf')).toBe('MODE=netclient\n');
    c.run('pve3', code({ ...nas, device: 'other', name: 'ups1' }), 'own');
    expect(c.read('pve3', 'etc/nut/upsmon.conf')).toContain(
      'MONITOR ups1@10.10.10.50 1 own "own" secondary\n',
    );
    expect(code({ ...nas, device: 'qnap' })).toContain('[admin]');
  });

  it('stops without a login or where the UPS is set up in another way', () => {
    const c = cluster();
    expect(c.run('pve2', code({ ...nas, device: 'other' }), '').out).toContain('is missing');
    c.write('pve1', 'etc/nut/ups.conf', '[ups1]\n');
    expect(c.run('pve1', code(nas), '').out).toContain('NUT already knows a UPS here');
    expect(c.has('pve1', 'etc/nut/upsmon.conf')).toBe(false);
    expect(c.log()).toBe('');
    expect(checkCommands(nas)).toContain('upsc ups@10.10.10.50');
    expect(checkCommands(nas)).not.toContain('nut-server');
  });
});

describe('UPS repairs', () => {
  it('gives a refused login a new password in both files', () => {
    const c = cluster();
    c.write(
      'pve1',
      'etc/nut/upsd.users',
      '[upsadmin]\n  password = "a b#1"\n  upsmon master\n\n[other]\npassword = keep\n',
    );
    c.write(
      'pve1',
      'etc/nut/upsmon.conf',
      'MONITOR ups1@localhost 1 upsadmin "x y" master\nMONITOR else@10.0.0.9 1 u p slave\n',
    );
    const r = c.run('pve1', repairCommands(choice, servers, 'en').denied);
    expect(r.err).toBe('');
    const users = c.read('pve1', 'etc/nut/upsd.users');
    const p = /^\[upsadmin\]\n {2}password = (\w{32})\n {2}upsmon master\n/.exec(users)![1];
    expect(users).toContain('[other]\npassword = keep');
    expect(users).not.toContain('a b#1');
    expect(c.read('pve1', 'etc/nut/upsmon.conf')).toBe(
      `MONITOR ups1@localhost 1 upsadmin ${p} master\nMONITOR else@10.0.0.9 1 u p slave\n`,
    );
    c.write('pve1', 'etc/nut/upsd.users', '[other]\npassword = keep\n');
    expect(c.run('pve1', repairCommands(choice, servers, 'en').denied).out).toContain(
      'No matching login',
    );
    expect(c.read('pve1', 'etc/nut/upsd.users')).toBe('[other]\npassword = keep\n');
  });

  it('checks without showing a password', () => {
    const c = cluster();
    c.write('pve1', 'etc/nut/upsmon.conf', 'MONITOR ups1@localhost 1 upsadmin "se cret" master\n');
    const { out } = c.run('pve1', checkCommands(choice));
    expect(out).toContain('MONITOR ups1@localhost 1 upsadmin *** master');
    expect(out).not.toMatch(/se|cret/);
  });

  it('removes the second driver that NUT named by a checksum', () => {
    const c = cluster();
    c.run('pve1', repairCommands(choice, servers, 'en').twice);
    const md5 = createHash('md5').update('ups1\n').digest('hex');
    expect(c.log()).toContain(`systemctl disable --now nut-driver@MD5_${md5}`);
    expect(c.log()).toContain('systemctl enable nut-driver@ups1');
  });

  it('can be pasted into an interactive shell', () => {
    for (const locale of LOCALES)
      for (const connection of ['usb', 'network', 'device'] as const) {
        const c = { ...choice, connection, address: '10.10.10.50' };
        for (const code of [
          ...upsBlocks(c, servers, locale).map((b) => b.code),
          ...Object.values(repairCommands(c, servers, locale)),
          checkCommands(c),
          watchCommand(c),
        ]) {
          // bash replaces `!word` with an earlier command, also in a here-document.
          expect(code).not.toMatch(/!\S/);
          const r = spawnSync('bash', ['-n', '-c', code], { encoding: 'utf8' });
          expect(r.stderr).toBe('');
        }
      }
  });

  it('only takes names that are safe in a command', () => {
    expect(validUpsName('ecoflow')).toBe(true);
    for (const bad of ['', 'a b', 'x;reboot', '$(id)', '-x', "a'b"])
      expect(validUpsName(bad)).toBe(false);
  });
});

describe('the UPS page for a read cluster', () => {
  const read = (host?: string) => {
    const r = importCluster(
      fakeCluster((s, i) => {
        if (host && i === 1) s.system.hostname = host;
        s.operations.ups =
          i === 1
            ? {
                usb: [{ maker: 'EcoFlow', product: 'EF-UPS-RIVER 3 Plus' }],
                nut: { active: 'active', monitors: [{ ups: 'eco@localhost', status: 'OL' }] },
                apcupsd: null,
                other: false,
              }
            : {
                usb: [],
                nut: null,
                apcupsd: i === 2 ? { active: 'active', status: 'COMMLOST' } : null,
                other: false,
              };
      }),
      newProject(),
    );
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };

  it('fills in what the servers told', () => {
    const p = read();
    const list = upsServers(p.config, planNetwork(p.config), p.servers);
    const c = suggestedChoice(p.config, list, Object.values(p.servers));
    const cable = list.find((s) => s.usb.length > 0)!;
    expect(c).toMatchObject({ connection: 'usb', kind: 'station', name: 'eco', at: cable.host });
    expect(c.on).toHaveLength(list.length);
    expect(list.every((s) => /^\d+\.\d+\.\d+\.\d+$/.test(s.ip))).toBe(true);
    expect(upsBlocks(c, list, 'en').map((b) => b.done)).toEqual([true, false]);
    expect(list.filter((s) => s.apcupsd)).toHaveLength(1);
  });

  it('is linked from the findings about the UPS', () => {
    const p = read();
    const { findings } = evaluate(p.config, {}, undefined, 'en', p.servers);
    expect(findings.filter((f) => f.guide === 'ups').map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['live.ups']),
    );
  });
});

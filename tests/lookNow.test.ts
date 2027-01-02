// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { mayAsk } from '../service/roles.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { LOOK_PART } from '../src/engine/lookScript.ts';
import { judgeLook, osdSpeeds, readLook, slowOsds, type LookLine } from '../src/engine/lookNow.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = '2026-12-26T22:40:00Z';
const SECONDS = Date.parse(NOW) / 1000;
type Server = Record<string, unknown>;
const calm = { cpu: 0.2, cores: 32, memTotalKb: 128 * 2 ** 20, memFreeKb: 60 * 2 ** 20, swapPerSecond: 0, disks: [], stuck: [] }; // prettier-ignore
const server = (host: string, more: Server = {}): Server => ({
  ...{ strataprox: 'look', host, at: NOW, sample: calm, tasks: [], storages: [], log: '' },
  ...{ zpool: null, ...more },
});
const main = (more: Server = {}): Server =>
  server('pve1', {
    cluster: [
      { type: 'cluster', name: 'lab', quorate: 1 },
      ...['pve1', 'pve2', 'pve3'].map((name) => ({ type: 'node', name, online: 1 })),
    ],
    ...{ ha: 'quorum OK\nmaster pve1 (active)\nservice vm:100 (pve1, started)', guests: [] },
    ...{ ceph: null, osdPerf: null, osdTree: null, ...more },
  });
const text = (...all: Server[]) => all.map((s) => JSON.stringify(s)).join('\n');
const judge = (...all: Server[]) => judgeLook(text(...all), 'en')!.lines;
const bad = (lines: LookLine[]) => lines.filter((l) => l.state === 'bad').map((l) => l.text);

describe('the live look, judged', () => {
  it('finds nothing wrong where all is well', () => {
    const storages = [{ storage: 'local', enabled: 1, active: 1, used: 10, total: 100, shared: 0 }];
    const lines = judge(main({ storages }), server('pve2', { storages }), server('pve3', { storages })); // prettier-ignore
    expect(lines.every((l) => l.state === 'good')).toBe(true);
    expect(lines.map((l) => l.topic)).toEqual(['servers', 'quorum', 'disks', 'load', 'storages']);
  });

  it('tells a server that is off from one that only does not answer', () => {
    const cluster = [
      { type: 'cluster', quorate: 1 },
      { type: 'node', name: 'pve1', online: 1 },
      { type: 'node', name: 'pve2', online: 0 },
      { type: 'node', name: 'pve3', online: 1 },
    ];
    const silent = (host: string) => ({ strataprox: 'look', host, silent: true });
    const lines = judge(main({ cluster }), silent('pve2'), silent('pve3'));
    expect(bad(lines)).toEqual(['Off or not reachable for the cluster: pve2']);
    expect(lines.find((l) => l.state === 'unknown')!.text).toContain('pve3');
    expect(bad(judge(main({ cluster: [{ type: 'cluster', quorate: 0 }] })))).toEqual([
      'The cluster has no majority: nothing can be started or changed.',
    ]);
  });

  it('names who is short of what, with what to do', () => {
    const sample = { ...calm, cpu: 0.97, memFreeKb: 2 * 2 ** 20, swapPerSecond: 20 * 1024 };
    const disks = [
      { name: 'sda', rotational: false, perSecond: 200, ms: 95, busy: 1 },
      // Slow, but so little to do that it says nothing; and a hard disk may take its time.
      { name: 'sdb', rotational: false, perSecond: 0.3, ms: 400, busy: 0 },
      { name: 'sdc', rotational: true, perSecond: 90, ms: 60, busy: 0.9 },
    ];
    const lines = judge(main(), server('pve2', { sample: { ...sample, disks, stuck: ['kvm'] } }));
    expect(bad(lines)).toEqual([
      // The likelier cause first.
      'pve2: the disk sda takes 95 ms for each read or write.',
      'pve2: these hang and wait for a disk: kvm.',
      'pve2: the CPU is 97 % busy.',
      'pve2: only 2 GB of RAM are free.',
      'pve2 moves 20 MB a second between RAM and swap, so it has too little RAM.',
    ]);
    expect(lines.filter((l) => l.state === 'bad').every((l) => l.todo)).toBe(true);
  });

  it('says what runs just now, and since when', () => {
    const tasks = [
      { type: 'vzdump', id: '', since: SECONDS - 600 },
      { type: 'vncproxy', id: '100', since: SECONDS },
    ];
    const lines = judge(main({ tasks }));
    expect(lines.filter((l) => l.state === 'now').map((l) => l.text)).toEqual([
      'A backup runs on pve1, for 10 min.',
    ]);
  });

  it('knows a storage that is gone, full or silent', () => {
    const s = (storage: string, more: object) => ({ storage, enabled: 1, active: 1, shared: 1, used: 1, total: 100, ...more }); // prettier-ignore
    const storages = [s('nfs', { active: 0 }), s('pool', { used: 91 }), s('off', { enabled: 0, active: 0 })]; // prettier-ignore
    const lines = judge(main({ storages }), server('pve2', { storages: [s('pool', { used: 91 })] }), server('pve3', { storages: null })); // prettier-ignore
    // A shared one that is full is said once.
    expect(bad(lines)).toEqual(['pve1: the storage nfs is not there.', 'The storage pool is 91 % full.']); // prettier-ignore
    expect(lines.find((l) => l.state === 'unknown')!.text).toContain('pve3');
  });

  it('reads Ceph and ZFS', () => {
    const tree = {
      nodes: [
        { id: -2, type: 'host', name: 'pve2~nvme', children: [0, 1, 2, 3] },
        ...[0, 1, 2, 3].map((id) => ({ id, type: 'osd', device_class: 'nvme' })),
      ],
    };
    const infos = [2, 3, 240, 2].map((ms, id) => ({ id, perf_stats: { commit_latency_ms: ms, apply_latency_ms: ms } })); // prettier-ignore
    const osdPerf = { osdstats: { osd_perf_infos: infos } };
    const ceph = {
      health: { status: 'HEALTH_WARN', checks: { SLOW_OPS: { summary: { message: '4 slow ops' } } } }, // prettier-ignore
      pgmap: { degraded_ratio: 0.031, pgs_by_state: [{ state_name: 'active+recovering', count: 3 }] }, // prettier-ignore
    };
    const zpool = '  pool: rpool\n state: DEGRADED\n  scan: resilver in progress since Fri\nerrors: No known data errors\n  pool: tank\n state: ONLINE\n  scan: scrub repaired 0B in 01:00:00 with 0 errors\nerrors: No known data errors'; // prettier-ignore
    const lines = judge(main({ ceph, osdPerf, osdTree: tree, zpool }));
    expect(bad(lines)).toEqual([
      'pve1: the ZFS pool rpool has a problem (DEGRADED).',
      'Ceph reports HEALTH_WARN.',
      'Disk osd.2 on pve2 takes 240 ms, the others about 2.',
    ]);
    expect(lines.find((l) => l.details?.includes('4 slow ops'))).toBeDefined();
    expect(lines.filter((l) => l.state === 'now').map((l) => l.topic)).toEqual(['zfs', 'ceph']);
    // Older releases of Ceph have the list at the top; two disks do not tell which is the odd one.
    expect(osdSpeeds({ osd_perf_infos: infos }, tree)).toHaveLength(4);
    expect(slowOsds(osdSpeeds({ osd_perf_infos: infos.slice(1, 3) }, tree))).toEqual([]);
    expect(osdSpeeds('nonsense', null)).toEqual([]);
  });

  it('finds the guest that takes everything, and says how each is', () => {
    const guests = [
      { vmid: 101, name: 'erp', node: 'pve1', status: 'running', cpu: 0.98, maxcpu: 24 },
      { vmid: 102, name: 'web', node: 'pve1', status: 'stopped', cpu: 0, maxcpu: 8 },
      { vmid: 9000, name: 'tmpl', node: 'pve1', status: 'stopped', template: 1 },
    ];
    const r = judgeLook(text(main({ guests })), 'en')!;
    expect(r.lines.find((l) => l.topic === 'guests')).toMatchObject({ guest: 101, state: 'bad' });
    expect(r.guests).toEqual([
      { id: 101, node: 'pve1', running: true, cpu: 0.98 },
      { id: 102, node: 'pve1', running: false, cpu: 0 },
    ]);
  });

  it('is in both languages, and never stumbles over a strange answer', () => {
    expect(judgeLook('This key can only read.', 'en')).toBeNull();
    expect(readLook('[]\n{"strataprox":"collector","host":"a"}')).toBeNull();
    for (const locale of ['en', 'de'] as const)
      for (const odd of [
        {},
        {
          sample: 'x',
          tasks: 5,
          storages: {},
          zpool: 3,
          log: null,
          cluster: 'no',
          guests: 1,
          ceph: [],
          ha: 2,
        },
      ]) {
        // prettier-ignore
        const r = judgeLook(text({ strataprox: 'look', host: 'a', ...odd }), locale)!;
        expect(JSON.stringify(r)).not.toMatch(/undefined|NaN/);
      }
  });

  it('may be asked by whoever may have servers read, not by who only looks', () => {
    // What a member may do with this server, the scope says.
    expect(mayAsk('member', false, '/api/servers/0123456789abcdef/look')).toBe(true);
    expect(mayAsk('member', false, '/api/servers/look')).toBe(false);
  });
});

describe('the script of the live look', SCRIPT_TEST, () => {
  const root = mkdtempSync(join(tmpdir(), 'strataprox-look-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const tool = (name: string, body: string) => {
    put(`bin/${name}`, `#!/bin/bash\n${body}\n`);
    chmodSync(join(root, 'bin', name), 0o755);
  };
  put('proc/stat', 'cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 0 0 0\ncpu1 1 0 0 0\n');
  put('proc/meminfo', 'MemTotal: 1000 kB\nMemAvailable: 400 kB\nSwapTotal: 100 kB\nSwapFree: 60 kB\n'); // prettier-ignore
  put('proc/vmstat', 'pswpin 5\npswpout 6\n');
  put('proc/diskstats', '   8 0 sda 10 0 80 50 10 0 80 50 0 90 100\n   8 1 sda1 1 0 1 1 1 0 1 1 0 1 1\n 230 0 zd0 1 0 1 1 1 0 1 1 0 1 1\n'); // prettier-ignore
  put('proc/77/stat', '77 (kvm (x)) D 1 1');
  put('proc/78/stat', '78 (bash) S 1 1');
  put('sys/block/sda/queue/rotational', '1\n');
  tool('hostname', 'echo "${FAKE_HOST:-pve1}"');
  tool('timeout', 'shift; exec "$@"');
  tool('journalctl', "echo 'blk_update_request: I/O error, dev sda'; echo 'blk_update_request: I/O error, dev sda'; echo 'S3cret of somebody'"); // prettier-ignore
  tool('zpool', "printf '  pool: rpool\\n state: ONLINE\\n  scan: none requested\\nconfig:\\n  S3cret\\nerrors: No known data errors\\n'"); // prettier-ignore
  tool('ha-manager', 'echo quorum OK');
  tool('ssh', 'for a; do case "$a" in root@*) at=${a#root@} ;; esac; done; [ "$at" != 192.0.2.13 ] || exit 255; FAKE_HOST=pve2 exec bash -s -- --look'); // prettier-ignore
  tool(
    'pvesh',
    `case "$2" in
  /cluster/status) echo '[{"type":"cluster","name":"lab","quorate":1},{"type":"node","name":"pve1","local":1,"online":1,"ip":"192.0.2.11"},{"type":"node","name":"pve2","online":1,"ip":"192.0.2.12"},{"type":"node","name":"pve3","online":0,"ip":"192.0.2.13"}]' ;;
  */tasks) echo '[{"type":"vzdump","id":"","user":"S3cret@pam","upid":"UPID:S3cret","starttime":1}]' ;;
  */storage) [ "$FAKE_HOST" != pve2 ] || exit 1; echo '[{"storage":"local","enabled":1,"active":1,"used":1,"total":10}]' ;;
  *) echo '[]' ;;
esac`,
  );
  const file = join(root, 'collect.sh');
  writeFileSync(file, COLLECTOR_SCRIPT);
  const look = (...args: string[]) => {
    const env = { PATH: `${join(root, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin`, STRATAPROX_ROOT: root, STRATAPROX_SYS: join(root, 'sys'), STRATAPROX_LOOK_PAUSE: '0.01' }; // prettier-ignore
    const r = spawnSync('bash', [file, ...args], { encoding: 'utf8', env, timeout: 25_000 });
    return { ...r, servers: readLook(r.stdout) ?? [] };
  };

  it('asks all servers at once, and goes on without the one that is gone', () => {
    const r = look('--look-all');
    expect(r.status).toBe(0);
    expect(r.servers.map((s) => [s.host, s.silent === true])).toEqual([
      ['pve1', false],
      ['pve2', false],
      ['pve3', true],
    ]);
    // Only one asks what is the same for all.
    expect(r.servers.map((s) => 'cluster' in s)).toEqual([true, false, false]);
    expect(r.servers[0]!.sample).toMatchObject({
      ...{ cores: 2, memTotalKb: 1000, memFreeKb: 400, swapUsedKb: 40, swapPerSecond: 0 },
      disks: [{ name: 'sda', rotational: true, ms: null }],
      stuck: ['kvm (x)'],
    });
    const lines = judgeLook(r.stdout, 'en')!.lines.map((l) => l.text);
    expect(lines).toContain('Off or not reachable for the cluster: pve3');
    expect(lines).toContain('The storages gave no answer in time: pve2');
    expect(lines.some((l) => l.startsWith('A backup runs on pve1'))).toBe(true);
  });

  it('prints nothing about people, and of the log only what is about disks, links and memory', () => {
    const r = look('--look-all');
    expect(r.stdout + r.stderr).not.toContain('S3cret');
    expect(String(r.servers[0]!.log).trim()).toMatch(/^2 blk_update_request: I\/O error, dev sda$/);
  });

  it('changes nothing', () => {
    // Its own files in the temporary folder aside, there is no command that writes or steers.
    expect(LOOK_PART).not.toMatch(/\b(systemctl|qm|pct|kill|reboot|shutdown|mv|cp|tee|sed -i|set|create|delete|start|stop)\s+[-"$\w]/); // prettier-ignore
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { accessSection, firewallOff } from '../src/engine/accessRestore.ts';
import { isAdmin, keptAccess, ruleCount, whoMay } from '../src/engine/accessState.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { rebuildFrom } from '../src/engine/rebuild.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import type { AccessFacts, KeptAccess } from '../src/model/accessFacts.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const ACCESS: AccessFacts = {
  users: [
    { id: 'root@pam', on: true, until: 0 },
    { id: 'bob@pve', on: true, until: 0 },
    { id: 'eve@corp', on: false, until: 1790000000 },
    { id: 'max@pam', on: true, until: 0 },
  ],
  groups: [{ id: 'ops', users: ['bob@pve', 'eve@corp'] }],
  roles: [{ id: 'VMstart', privs: ['VM.Audit', 'VM.PowerMgmt'] }],
  acl: [
    { path: '/', who: '@ops', role: 'Administrator', down: true },
    { path: '/pool/web', who: 'max@pam', role: 'VMstart', down: false },
    { path: '/vms', who: 'bob@pve!mon', role: 'PVEAuditor', down: true },
  ],
  pools: [{ id: 'web', storages: [] }],
  tokens: [
    { id: 'bob@pve!mon', privsep: true },
    { id: 'root@pam!all', privsep: false },
  ],
  realms: [
    { id: 'corp', type: 'ldap', options: [{ key: 'server1', value: 'ldap.example.com' }, { key: 'bind_dn', value: "cn=it's me,dc=x" }] }, // prettier-ignore
  ],
};

describe('what the collector reads', SCRIPT_TEST, () => {
  it(
    'is who may do what and the rules, without notes, addresses, factors and keys',
    SCRIPT_TEST,
    () => {
      const text = runCollectorSandbox(undefined, { cluster: true });
      const f = factsOf(JSON.parse(text));
      expect(text).not.toContain('S3cret');
      if (!f.access) throw new Error('no access read');
      expect(f.access.users.map((u) => [u.id, u.on])).toContainEqual(['gone@pve', false]);
      expect(f.access.groups).toContainEqual({ id: 'admins', users: ['alice@pve', 'gone@pve'] });
      expect(f.access.roles).toEqual([{ id: 'VMstart', privs: ['VM.Audit', 'VM.PowerMgmt'] }]);
      expect(f.access.pools).toEqual([{ id: 'web', storages: ['ceph'] }]);
      expect(f.access.tokens).toEqual([{ id: 'alice@pve!mon', privsep: true }]);
      expect(f.access.acl).toContainEqual({ path: '/pool/web', who: '@readers', role: 'VMstart', down: false }); // prettier-ignore
      expect(f.access.realms.map((r) => [r.id, r.options.map((o) => o.key)])).toEqual([
        ['corp', ['server1', 'base_dn', 'bind_dn']],
        ['sso', ['issuer-url', 'client-id']],
      ]);
      expect(f.firewallRules!.host).toBe('[OPTIONS]\nenable: 1\n[RULES]\nIN ACCEPT -source 192.0.2.9'); // prettier-ignore
      expect(f.firewallRules!.cluster).toContain('[IPSET management]\n10.10.10.0/24\n');
      expect(f.firewallRules!.guests).toEqual([
        { id: 100, text: '[OPTIONS]\nenable: 1\n[RULES]\nIN HTTPS(ACCEPT) -log nolog\n|IN SSH(ACCEPT) -source +management' }, // prettier-ignore
      ]);
      expect(ruleCount(f.firewallRules!.guests[0]!.text)).toBe(2);
    },
  );

  it('drops names that are none, and files that are too long', () => {
    const root = fakeCluster()[0]!;
    root.cluster.access = { users: [{ id: "a'; reboot; '@pve", on: 1 }, { id: 'ok@pve', on: 1 }], groups: [{ id: '$(id)', users: [] }], roles: [], acl: [{ path: '/', who: ['@x;y', 'ok@pve'], roles: ['A B', 'PVEAdmin'], down: 1 }], pools: [], tokens: [], realms: [] }; // prettier-ignore
    root.cluster.firewallRules = { cluster: 'x', host: '', guests: { 100: 'y'.repeat(30_000) } };
    const f = factsOf(root as never);
    expect(f.access).toMatchObject({ users: [{ id: 'ok@pve' }], groups: [], acl: [{ who: 'ok@pve', role: 'PVEAdmin' }] }); // prettier-ignore
    expect(f.firewallRules).toEqual({ cluster: 'x', host: '', guests: [], left: ['100.fw'] });
  });
});

describe('who may do what', () => {
  it('counts groups, tokens with rights of their own and those without', () => {
    const who = Object.fromEntries(whoMay(ACCESS).map((w) => [w.id, w]));
    expect(who['bob@pve']!.may).toEqual([{ role: 'Administrator', path: '/', group: 'ops' }]);
    expect(who['bob@pve!mon']!.may).toEqual([{ role: 'PVEAuditor', path: '/vms', group: '' }]);
    expect(isAdmin(who['root@pam!all']!)).toBe(true);
    // Switched off.
    expect(isAdmin(who['eve@corp']!)).toBe(false);
  });
});

describe('what is kept', () => {
  const read = () => {
    const raw = fakeCluster((s: Raw, i: number) => {
      s.cluster = { ...s.cluster, access: { ...ACCESS, acl: [] } };
      s.cluster.firewallRules = { cluster: '[RULES]\nIN ACCEPT\n', host: i === 1 ? 'x\n' : '', guests: { [100 + i]: 'g\n' } }; // prettier-ignore
    });
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };

  it('is put together from all servers and goes into the project that sets it up again', () => {
    const p = read();
    const kept = keptAccess(p.servers)!;
    expect(kept.rules).toMatchObject({ hosts: [{ host: 'pve2', text: 'x' }], guests: [{ id: 100 }, { id: 101 }, { id: 102 }] }); // prettier-ignore
    const { project } = rebuildFrom(p, { servers: p.servers, at: '2026-12-22T01:30:00Z' }, { name: 'again' }); // prettier-ignore
    expect(ProjectDataSchema.parse(project).rebuild!.kept).toEqual(kept);
    expect(keptAccess({})).toBeNull();
  });

  it('never goes into a link', () => {
    for (const guests of [true, false]) {
      const link = JSON.stringify(sharedProject(read(), { servers: true, guests, names: true }));
      expect(link).not.toContain('firewallRules');
      expect(link).not.toContain('bob@pve');
    }
  });
});

describe('the script that puts it back', SCRIPT_TEST, () => {
  let root = '';
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const kept: KeptAccess = {
    access: ACCESS,
    rules: {
      cluster: "[OPTIONS]\nenable: 1\n[RULES]\nIN ACCEPT -source it's\n",
      hosts: [
        { host: 'pve1', text: '[OPTIONS]\nenable: 1\n' },
        { host: 'gone', text: 'x\n' },
      ],
      guests: [
        { id: 100, text: 'hundred\n' },
        { id: 101, text: 'missing\n' },
      ],
      left: [],
    },
  };
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const start = () => {
    root = mkdtempSync(join(tmpdir(), 'spx-access-'));
    put('etc/pve/user.cfg', 'user:root@pam:1:0::::::\nuser:max@pam:1:0::::::\nacl:0:/pool/web:max@pam:VMstart:\n'); // prettier-ignore
    put('etc/pve/nodes/pve1/qemu-server/100.conf', '');
    put('etc/pve/firewall/cluster.fw', '[OPTIONS]\nenable: 0\n');
    put('root/.keep', '');
    put('log', '');
    put('bin/pveum', `#!/bin/bash\nprintf '%s|' "$@" >> "${root}/log"; echo >> "${root}/log"\n`);
    chmodSync(join(root, 'bin/pveum'), 0o755);
  };
  const run = (apply: boolean, locale: 'en' | 'de' = 'en') => {
    const code = [
      'set -euo pipefail',
      `APPLY=${apply ? 1 : 0} CHANGES=0`,
      `msg() { local f="$1"; shift; printf "$f\\n" "$@"; }`,
      `section() { printf '== %s ==\\n' "$1"; }`,
      'confirm() { return 0; }',
      `is_there() { [ -e "$STRATAPROX_ROOT/etc/pve/nodes/pve1/qemu-server/$1.conf" ]; }`,
      ...accessSection(kept, ['pve1', 'pve2'], locale),
      'echo "changes $CHANGES"',
    ].join('\n');
    const r = spawnSync('bash', ['-c', code], {
      encoding: 'utf8',
      env: { PATH: `${join(root, 'bin')}:/usr/bin:/bin`, STRATAPROX_ROOT: root },
    });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    return r.stdout;
  };
  const file = (path: string) => readFileSync(join(root, path), 'utf8');

  it('shows everything first and changes nothing', () => {
    start();
    const out = run(false);
    expect(file('log')).toBe('');
    expect(file('etc/pve/firewall/cluster.fw')).toBe('[OPTIONS]\nenable: 0\n');
    expect(out).toContain('> pveum role add VMstart --privs VM.Audit,VM.PowerMgmt');
    expect(out).toContain('> /etc/pve/firewall/cluster.fw');
    expect(out).toContain('!   pveum passwd bob@pve');
    expect(out).toContain('!   pveum user token add bob@pve mon --privsep 1');
    expect(run(false, 'de')).toContain('Firewall-Regeln und Rechte');
  });

  it('adds what is missing, with the firewall off, and never touches a file of someone else', () => {
    start();
    put('etc/pve/nodes/pve1/host.fw', 'mine\n');
    const out = run(true);
    expect(file('log').trim().split('\n')).toEqual([
      "realm|add|corp|--type|ldap|--server1|ldap.example.com|--bind_dn|cn=it's me,dc=x|",
      'role|add|VMstart|--privs|VM.Audit,VM.PowerMgmt|',
      'group|add|ops|',
      'user|add|bob@pve|--enable|1|',
      'user|modify|bob@pve|--groups|ops|--append|1|',
      'user|add|eve@corp|--enable|0|--expire|1790000000|',
      'user|modify|eve@corp|--groups|ops|--append|1|',
      'pool|add|web|',
      'acl|modify|/|--groups|ops|--roles|Administrator|--propagate|1|',
    ]);
    expect(file('etc/pve/firewall/cluster.fw')).toBe("[OPTIONS]\nenable: 0\n[RULES]\nIN ACCEPT -source it's\n"); // prettier-ignore
    expect(file('root/strataprox-cluster.fw.before')).toBe('[OPTIONS]\nenable: 0\n');
    expect(file('etc/pve/firewall/100.fw')).toBe('hundred\n');
    // Its guest did not come back, and that server is no longer there.
    expect(out).not.toMatch(/101\.fw|gone/);
    expect(file('etc/pve/nodes/pve1/host.fw')).toBe('mine\n');
    expect(out).toContain('changes 11');
  });

  it('leaves a firewall that is on alone', () => {
    start();
    put('etc/pve/firewall/cluster.fw', '[OPTIONS]\n\nenable: 1\n');
    expect(run(true)).toContain('= /etc/pve/firewall/cluster.fw is there already');
    expect(file('etc/pve/firewall/cluster.fw')).toBe('[OPTIONS]\n\nenable: 1\n');
    expect(firewallOff('enable: 1\nlog: 1\n')).toBe('enable: 0\nlog: 1\n');
  });

  it('runs nothing a project file smuggles in', () => {
    start();
    const bad = "x'; touch HACKED; '$(touch HACKED)`touch HACKED`";
    const evil: KeptAccess = {
      access: { ...ACCESS, users: [{ id: bad, on: true, until: 0 }], groups: [{ id: bad, users: [bad] }], pools: [{ id: bad, storages: [] }], realms: [{ id: bad, type: bad, options: [{ key: bad, value: bad }] }] }, // prettier-ignore
      rules: {
        cluster: `${bad}\nSTRATAPROX`,
        hosts: [],
        guests: [{ id: 100, text: bad }],
        left: [],
      },
    };
    const code = ['set -u', 'APPLY=1 CHANGES=0', 'msg() { :; }; section() { :; }; confirm() { :; }; is_there() { :; }', ...accessSection(evil, ['pve1'], 'en')].join('\n'); // prettier-ignore
    execFileSync('bash', ['-c', code], {
      cwd: root,
      env: { PATH: `${join(root, 'bin')}:/usr/bin:/bin`, STRATAPROX_ROOT: root },
      stdio: 'ignore',
    });
    expect(() => file('HACKED')).toThrow();
    expect(file('log')).toContain(bad);
  });
});

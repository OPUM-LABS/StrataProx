// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { ProjectConfigSchema, SecuritySchema } from '../src/model/schema.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const step = (c: ProjectConfig, id: string) =>
  generateChecklist(c, planNetwork(c)).find((s) => s.id === id)!;

describe('admin users and 2FA', () => {
  it('creates one named account per admin in a group with the Administrator role', () => {
    const c = cleanConfig({ security: { admins: ['alice', 'bob.smith'] } });
    const cmds = step(c, 'security.admins').commands!.split('\n');
    expect(cmds).toContain('pveum acl modify / --groups admins --roles Administrator');
    expect(cmds).toContain('pveum user add alice@pve --groups admins');
    expect(cmds).toContain('pveum user add bob.smith@pve --groups admins');
    expect(cmds.filter((l) => l.startsWith('pveum passwd'))).toHaveLength(2);
  });

  it('never writes a password', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const text = generateChecklist(c, planNetwork(c))
        .map((x) => x.commands ?? '')
        .join('\n');
      // `--password` only ever asks (followed by another option, a comment or the end).
      expect(text, s.id).not.toMatch(/--password(?!\s+--|\s+#|\s*$)/m);
      expect(text, s.id).not.toMatch(/pveum passwd \S+\s+[^#\s]/);
    }
  });

  it('uses placeholders when no admin is named', () => {
    const c = cleanConfig({ security: { admins: [] } });
    expect(step(c, 'security.admins').commands).toContain('pveum user add <ADMIN>@pve');
  });

  it('takes accounts from a directory realm without setting passwords', () => {
    const c = cleanConfig({ security: { admins: ['alice'], realm: 'corp' } });
    const cmds = step(c, 'security.admins').commands!;
    expect(cmds).toContain('pveum user add alice@corp --groups admins');
    expect(cmds).not.toContain('pveum passwd');
    expect(cmds).toMatch(/^# .*corp/);
    expect(step(c, 'security.admins').detail).toContain('directory');
  });

  it('refuses the pam realm and odd user names', () => {
    expect(SecuritySchema.shape.realm.safeParse('pam').success).toBe(false);
    expect(SecuritySchema.shape.admins.safeParse(['alice', 'bob smith']).success).toBe(false);
    expect(SecuritySchema.shape.admins.safeParse(['alice@pve']).success).toBe(false);
  });

  it('asks every admin and root for a second factor', () => {
    const s = step(cleanConfig(), 'security.2fa');
    expect(s.detail).toContain('root@pam');
    expect(s.commands).toContain('pvesh get /access/tfa');
  });

  it('sets the users up before the firewall, in the cluster stage', () => {
    const c = cleanConfig({ security: { admins: ['alice'] } });
    const ids = buildDeploymentPlan(c, planNetwork(c)).cluster.map((s) => s.id);
    expect(ids).toContain('security.admins');
    expect(ids.indexOf('security.admins')).toBeLessThan(ids.indexOf('security.firewall'));
    // It needs people who have signed in, so it comes after the deployment.
    expect(ids).not.toContain('security.2fa');
    const { operate } = buildDeploymentPlan(c, planNetwork(c));
    expect(operate.map((s) => s.id)).toContain('security.2fa');
  });

  it('backs up with a PBS token limited to the datastore', () => {
    const cmds = step(cleanConfig(), 'backup.pbs-connect').commands!;
    expect(cmds).toContain(
      "proxmox-backup-manager acl update /datastore/store1 DatastoreBackup --auth-id 'pve@pbs!cluster'",
    );
    expect(cmds).toContain("--username 'pve@pbs!cluster'");
    expect(cmds).not.toMatch(/root@pam|Admin\b/);
  });
});

describe('only-root rule', () => {
  it('warns when nobody but root is planned, and not once an admin is named', () => {
    const none = evaluate(cleanConfig({ security: { admins: [] } }));
    const f = none.findings.find((x) => x.ruleId === 'operations.only-root');
    expect(f?.severity).toBe('warning');
    expect(f?.field).toBe('security.admins');
    expect(evaluate(cleanConfig()).findings.map((x) => x.ruleId)).not.toContain(
      'operations.only-root',
    );
  });

  it('fires for a new project, and older projects load without admins', () => {
    expect(evaluate(createDefaultConfig()).findings.map((x) => x.ruleId)).toContain(
      'operations.only-root',
    );
    const old = structuredClone(createDefaultConfig()) as Partial<ProjectConfig>;
    delete old.security;
    expect(ProjectConfigSchema.parse(old).security).toEqual({
      admins: [],
      realm: 'pve',
      adminSources: [],
      sshKeysOnly: false,
      syslogServer: '',
      certificate: 'self-signed',
      osdEncryption: false,
    });
    // A project saved with item 3 only (admin sources, no admins yet).
    const partial = { ...createDefaultConfig(), security: { adminSources: ['10.0.0.0/8'] } };
    expect(ProjectConfigSchema.parse(partial).security.realm).toBe('pve');
  });
});

describe('hardening', () => {
  const ids = (c: ProjectConfig) => generateChecklist(c, planNetwork(c)).map((s) => s.id);
  const rules = (c: ProjectConfig) =>
    evaluate(c)
      .findings.map((f) => `${f.ruleId}:${f.severity}`)
      .join(' ');
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 't', startedAt: '2026-01-01T00:00:00.000Z', before });

  it('plans nothing that is not chosen', () => {
    const plan = ids(cleanConfig());
    for (const id of ['security.ssh', 'security.syslog', 'security.certificate'])
      expect(plan).not.toContain(id);
    expect(step(cleanConfig(), 'storage.ceph-osd').commands).not.toContain('--encrypted');
  });

  it('tests the key before passwords go, and keeps root with a key for the cluster', () => {
    const lines = step(
      cleanConfig({ security: { sshKeysOnly: true } }),
      'security.ssh',
    ).commands!.split('\n');
    expect(lines[0]).toContain('ssh-copy-id root@10.10.10.11');
    // Windows has no ssh-copy-id: what does the same there stands in the text, not among these.
    expect(lines.join()).not.toMatch(/Windows|PowerShell|Get-Content/);
    expect(step(cleanConfig({ security: { sshKeysOnly: true } }), 'security.ssh').detail).toContain('Get-Content'); // prettier-ignore
    expect(lines[1]).toContain('BatchMode=yes');
    expect(lines[2]).toContain('PermitRootLogin prohibit-password');
    // A broken file must never be loaded.
    expect(lines[2]).toMatch(/sshd -t && systemctl reload ssh/);
  });

  it('sends the logs to the given server', () => {
    const c = cleanConfig({ security: { syslogServer: '10.10.10.8' } });
    expect(step(c, 'security.syslog').commands).toContain('target="10.10.10.8" port="514"');
    expect(SecuritySchema.safeParse({ adminSources: [], syslogServer: 'x"; rm' }).success).toBe(
      false,
    );
  });

  it('orders or uploads a certificate for the full name of each server', () => {
    const at = (certificate: 'acme' | 'custom') =>
      step(cleanConfig({ security: { certificate } }), 'security.certificate').commands!;
    expect(at('acme')).toContain('--acmedomain0 "$(hostname -f),plugin=dns1"');
    expect(at('custom')).toContain('pvenode cert set');
    expect(at('custom')).not.toContain('acme');
  });

  it('writes shell lines bash accepts', () => {
    const c = cleanConfig({
      security: { sshKeysOnly: true, syslogServer: '10.10.10.8', certificate: 'acme' },
    });
    for (const id of ['security.ssh', 'security.syslog', 'security.certificate', 'security.pbs']) {
      const cmds = step(c, id).commands!.replace(/<([A-Z-]+)>/g, '$1');
      expect(spawnSync('bash', ['-n'], { input: cmds }).stderr.toString(), id).toBe('');
    }
  });

  it('encrypts new OSDs wherever they are created', () => {
    const c = cleanConfig({ security: { osdEncryption: true } });
    expect(step(c, 'storage.ceph-osd').commands).toContain('/dev/<disk> --encrypted 1');
    const more = structuredClone(c);
    more.cluster.nodeCount = 4;
    const osd = JSON.stringify(change(c, more)).match(/pveceph osd create \/dev\/<disk>[^#]*/g)!;
    expect(osd.length).toBeGreaterThan(0);
    for (const line of osd) expect(line).toContain('--encrypted 1');
    // Existing disks are not converted in place: named, not planned.
    expect(diffProjects(cleanConfig(), c).unplanned).toContain('osdEncryption');
  });

  it('checks that the cluster cannot delete its backups, only with PBS', () => {
    expect(step(cleanConfig(), 'security.pbs').commands).toContain("'pve@pbs!cluster'");
    expect(step(cleanConfig({ backup: { pbsPlacement: 'vm' } }), 'security.pbs').detail).toContain(
      'VM in the cluster',
    );
    expect(ids(cleanConfig({ backup: { solution: 'veeam' } }))).not.toContain('security.pbs');
  });

  it('switches settings on and off on a running cluster, and secures an added server', () => {
    const on = cleanConfig({
      security: { sshKeysOnly: true, syslogServer: '10.10.10.8', certificate: 'acme' },
    });
    const steps = (p: ReturnType<typeof change>) => p.change.map((s) => s.id);
    expect(steps(change(cleanConfig(), on))).toEqual([
      'change.update.security.ssh',
      'change.update.security.syslog',
      'change.update.security.certificate',
    ]);
    expect(steps(change(on, cleanConfig()))).toEqual([
      'change.setting.sshOff',
      'change.setting.syslogOff',
      'change.setting.acmeOff',
      'change.setting.certificateOff',
    ]);
    const more = structuredClone(on);
    more.cluster.nodeCount = 4;
    more.cluster.qdevice = 'none';
    const secure = change(on, more).change.find((s) => s.id === 'change.add.pve4.security')!;
    for (const part of ['sshd -t', '10.10.10.8', 'acme cert order'])
      expect(secure.commands).toContain(part);
  });

  it('moves the logs to another server with lines that work on their own', () => {
    const at = (syslogServer: string) => cleanConfig({ security: { syslogServer } });
    const s = change(at('10.10.10.8'), at('10.10.10.9')).change[0]!;
    expect(s.commands).toMatch(/^printf .*10\.10\.10\.9.*systemctl restart rsyslog/);
  });

  it('judges encryption, admin sources, the domain and SSH', () => {
    expect(rules(cleanConfig())).toContain('security.ssh-passwords:info');
    expect(rules(cleanConfig({ security: { sshKeysOnly: true } }))).not.toContain('security.');
    for (const offsiteCopy of [true, false])
      expect(rules(cleanConfig({ backup: { encrypt: false, offsiteCopy } }))).toContain(
        'backup.unencrypted:info',
      );
    const from = (s: string) => rules(cleanConfig({ security: { adminSources: [s] } }));
    expect(from('0.0.0.0/0')).toContain('security.wide-sources:warning');
    expect(from('10.0.0.0/16')).not.toContain('wide-sources');
    expect(from('192.0.2.7')).not.toContain('wide-sources');
    const acme = (domain: string) =>
      rules(
        cleanConfig({ security: { certificate: 'acme' }, network: { addressing: { domain } } }),
      );
    expect(acme('home.arpa')).toContain('security.acme-domain:warning');
    expect(acme('pve.firma.ch')).not.toContain('acme-domain');
  });

  it('names the security in the summary', () => {
    const c = cleanConfig({ security: { sshKeysOnly: true } });
    const facts = summaryFacts(c, planNetwork(c)).flatMap((g) => g.facts);
    expect(facts.find(([l]) => l === 'Security')?.[1]).toBe(
      'encrypted backups, SSH with keys only',
    );
  });
});

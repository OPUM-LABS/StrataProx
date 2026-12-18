import { describe, expect, it } from 'vitest';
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
    expect(ids.indexOf('security.admins')).toBeLessThan(ids.indexOf('security.2fa'));
    expect(ids.indexOf('security.2fa')).toBeLessThan(ids.indexOf('security.firewall'));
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
    });
    // A project saved with item 3 only (admin sources, no admins yet).
    const partial = { ...createDefaultConfig(), security: { adminSources: ['10.0.0.0/8'] } };
    expect(ProjectConfigSchema.parse(partial).security.realm).toBe('pve');
  });
});

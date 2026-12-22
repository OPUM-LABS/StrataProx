import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { NOTIFY_CFG, NOTIFY_PRIV, renderNotifications } from '../src/engine/notifications.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import {
  DEFAULT_NOTIFICATIONS,
  GotifyUrlSchema,
  MailServerSchema,
  ProjectConfigSchema,
} from '../src/model/schema.ts';
import type { NotificationsConfig, ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const withAlerts = (
  n: Partial<NotificationsConfig>,
  patch: (c: ProjectConfig) => void = () => {},
) => {
  const c = cleanConfig();
  c.notifications = { ...c.notifications, ...n };
  patch(c);
  return c;
};
const step = (c: ProjectConfig, id: string) =>
  generateChecklist(c, planNetwork(c)).find((s) => s.id === id);
const findings = (c: ProjectConfig) => evaluate(c).findings.map((f) => [f.ruleId, f.severity]);

describe('notifications', () => {
  it('mails failed backups, fencing and replication errors, and pending updates', () => {
    const f = renderNotifications(withAlerts({ mailto: 'ops@example.com' }))!;
    expect(f.cfg).toMatch(/^smtp: strataprox\n\tcomment .+\n\tserver <SMTP-SERVER>\n/);
    expect(f.cfg).toContain('\tmailto ops@example.com\n');
    expect(f.cfg).toContain('\tmode starttls\n');
    expect(f.cfg).toContain(
      'matcher: strataprox-errors\n\tcomment failed backups, fencing, failed replication\n\tmatch-field exact:type=vzdump,fencing,replication\n\tmatch-severity error\n\tmode all\n\ttarget strataprox\n',
    );
    expect(f.cfg).toContain('match-field exact:type=package-updates');
    // The password only ever goes to the root-only file, as a placeholder.
    expect(f.cfg).not.toContain('password');
    expect(f.priv).toBe('smtp: strataprox\n\tpassword <SMTP-PASSWORD>\n');
  });

  it('leaves the updates out when not wanted, and uses a placeholder without an address', () => {
    const f = renderNotifications(withAlerts({ updates: false, mailto: '' }))!;
    expect(f.cfg).not.toContain('package-updates');
    expect(f.cfg).toContain('\tmailto <ALERT-ADDRESS>\n');
  });

  it('keeps the Gotify token in the priv file, and writes only matchers for a webhook', () => {
    const g = renderNotifications(withAlerts({ channel: 'gotify' }))!;
    expect(g.cfg).toMatch(/^gotify: strataprox\n/);
    expect(g.priv).toBe('gotify: strataprox\n\ttoken <GOTIFY-TOKEN>\n');
    const w = renderNotifications(withAlerts({ channel: 'webhook' }))!;
    expect(w.cfg).toMatch(/^matcher: /);
    expect(w.priv).toBeNull();
    expect(step(withAlerts({ channel: 'webhook' }), 'alerts.target')!.commands).toContain(
      'Webhook: name strataprox',
    );
    expect(renderNotifications(withAlerts({ channel: 'none' }))).toBeNull();
  });

  it('puts the servers of the design into the entries', () => {
    const mail = withAlerts({ smtpServer: 'mail.example.com' });
    expect(renderNotifications(mail)!.cfg).toContain('\tserver mail.example.com\n');
    expect(step(mail, 'alerts.ceph')!.commands).toContain('smtp_host mail.example.com');
    const push = withAlerts({ channel: 'gotify', gotifyUrl: 'https://gotify.example.com' });
    expect(renderNotifications(push)!.cfg).toContain('\tserver https://gotify.example.com\n');
  });

  it('takes addresses that are safe in a command, and no secret in them', () => {
    const url = (u: string) => GotifyUrlSchema.safeParse(u).success;
    for (const ok of [
      '',
      'https://gotify.example.com',
      'http://192.0.2.5:8080',
      'https://example.com/push',
    ])
      expect(url(ok), ok).toBe(true);
    for (const no of [
      'gotify.example.com',
      'https://a.b/',
      'https://u:p@a.b',
      'https://a.b?token=x',
      "https://a.b';reboot'",
    ])
      // prettier-ignore
      expect(url(no), no).toBe(false);
    const host = (h: string) => MailServerSchema.safeParse(h).success;
    expect([host('mail.example.com'), host('192.0.2.5'), host('')]).toEqual([true, true, true]);
    expect([host('mail.example.com:587'), host('-x'), host('a b')]).toEqual([false, false, false]);
  });

  it('is a cluster-stage step with both files and a test message', () => {
    const c = withAlerts({});
    const s = buildDeploymentPlan(c, planNetwork(c)).cluster.find((x) => x.id === 'alerts.target')!;
    expect(s.files.map((f) => f.name)).toEqual([
      `${NOTIFY_CFG} (add to the end)`,
      `${NOTIFY_PRIV} (add to the end)`,
    ]);
    expect(s.commands).toContain('pvesh create /cluster/notifications/targets/strataprox/test');
    expect(step(withAlerts({ channel: 'none' }), 'alerts.target')).toBeUndefined();
  });

  it('mails Ceph’s health with the alerts module over SSL', () => {
    const cmds = step(withAlerts({ mailto: 'ops@example.com' }), 'alerts.ceph')!.commands!;
    expect(cmds).toContain('ceph mgr module enable alerts');
    expect(cmds).toContain('ceph config set mgr mgr/alerts/smtp_port 465');
    expect(cmds).toContain('ceph config set mgr mgr/alerts/smtp_ssl true');
    expect(cmds).toContain('ceph config set mgr mgr/alerts/smtp_destination ops@example.com');
    expect(cmds).toContain('ceph alerts send');
    expect(
      step(
        withAlerts({}, (c) => (c.storage.primary = 'zfs-replication')),
        'alerts.ceph',
      ),
    ).toBeUndefined();
    expect(step(withAlerts({ channel: 'gotify' }), 'alerts.ceph')).toBeUndefined();
  });
});

describe('notification rules', () => {
  it('warns when nobody would hear about a failed backup', () => {
    expect(findings(withAlerts({ channel: 'none' }))).toContainEqual([
      'operations.no-alerts',
      'warning',
    ]);
    expect(findings(withAlerts({})).map((f) => f[0])).not.toContain('operations.no-alerts');
  });

  it('notes that Ceph’s health is not sent with Gotify or a webhook', () => {
    expect(findings(withAlerts({ channel: 'webhook' }))).toContainEqual([
      'operations.ceph-alerts',
      'info',
    ]);
    expect(findings(withAlerts({})).map((f) => f[0])).not.toContain('operations.ceph-alerts');
  });

  it('older projects load with mail notifications', () => {
    const old = structuredClone(createDefaultConfig()) as Partial<ProjectConfig>;
    delete old.notifications;
    expect(ProjectConfigSchema.parse(old).notifications).toEqual(DEFAULT_NOTIFICATIONS);
  });
});

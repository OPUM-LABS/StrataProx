// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  channelsOf,
  goneTargets,
  NOTIFY_CFG,
  NOTIFY_PRIV,
  readNotifications,
  renderNotifications,
  withChannels,
} from '../src/engine/notifications.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { diffSettings } from '../src/engine/settingsChange.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';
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

describe('several ways at once', () => {
  const both = { channel: 'smtp', more: ['gotify', 'webhook'] } as const;
  const n = (more: Partial<NotificationsConfig> = {}) =>
    withAlerts({ ...both, more: [...both.more], mailto: 'ops@example.com', ...more });

  it('writes a target for each, and rules that send to all of them', () => {
    const f = renderNotifications(n())!;
    expect(f.cfg).toContain('smtp: strataprox\n');
    expect(f.cfg).toContain('gotify: strataprox-gotify\n');
    expect(f.cfg).not.toContain('webhook:');
    const targets =
      '\ttarget strataprox\n\ttarget strataprox-gotify\n\ttarget strataprox-webhook\n';
    expect(f.matchers.split(targets)).toHaveLength(4);
    // Mails to root have no severity: a dying disk is told by them.
    expect(f.matchers).toContain('match-field exact:type=system-mail\n\ttarget');
    expect(f.priv).toBe(
      'smtp: strataprox\n\tpassword <SMTP-PASSWORD>\n\ngotify: strataprox-gotify\n\ttoken <GOTIFY-TOKEN>\n',
    );
    const { commands } = step(n(), 'alerts.target')!;
    expect(commands).toContain('Webhook: name strataprox-webhook');
    expect(commands!.match(/targets\/strataprox[a-z-]*\/test/g)).toHaveLength(3);
    // Mail is among them, so Ceph's health is sent.
    expect(step(n(), 'alerts.ceph')).toBeDefined();
    expect(findings(n()).map((x) => x[0])).not.toContain('operations.ceph-alerts');
  });

  it('keeps the leading way while others come and go', () => {
    const start = { ...DEFAULT_NOTIFICATIONS };
    const more = withChannels(start, ['smtp', 'gotify']);
    expect(more).toMatchObject({ channel: 'smtp', more: ['gotify'] });
    expect(withChannels(more, ['smtp'])).toEqual(start);
    expect(withChannels(more, ['gotify'])).toEqual({ ...start, channel: 'gotify' });
    const none = withChannels(more, []);
    expect([none.channel, none.more]).toEqual(['none', undefined]);
    expect(channelsOf({ notifications: more })).toEqual(['smtp', 'gotify']);
  });

  it('removes only what is no longer planned', () => {
    const before = n();
    const after = n({ more: ['webhook'] });
    expect(goneTargets(before, after)).toEqual(['gotify/strataprox-gotify']);
    expect(diffSettings(before, after).changes).toContain('alertsFewer');
    expect(diffSettings(before, n({ channel: 'none', more: undefined })).changes).toContain(
      'alertsOff',
    );
    expect(diffSettings(after, before).changes).not.toContain('alertsFewer');
  });
});

describe('the notifications of a running cluster', () => {
  const smtp = (name: string, more = '') =>
    `smtp: ${name}\n\tserver mail.example.com\n\tmailto it@example.com\n${more}\n`;
  const rule = (name: string, targets: string[], more = '') =>
    `matcher: ${name}\n${more}${targets.map((t) => `\ttarget ${t}\n`).join('')}\n`;

  it('are what some rule sends to', () => {
    expect(readNotifications('')).toMatchObject({ channels: [], updates: false, others: [] });
    const read = readNotifications(
      smtp('mail') +
        'gotify: push\n\tserver https://gotify.example.com/\n\nwebhook: chat\n\n' +
        smtp('old') +
        rule('default-matcher', ['mail', 'push', 'chat']),
    );
    expect(read).toMatchObject({
      channels: ['smtp', 'gotify', 'webhook'],
      mailto: ['it@example.com'],
      smtpServer: 'mail.example.com',
      gotifyUrl: 'https://gotify.example.com',
      updates: true,
      failures: true,
      others: [{ kind: 'smtp', name: 'old', why: 'unused' }],
    });
  });

  it('leave out what is switched off, and know what the rules pass on', () => {
    expect(
      readNotifications(smtp('mail', '\tdisable 1\n') + rule('default-matcher', ['mail'])).channels,
    ).toEqual([]);
    expect(
      readNotifications(smtp('mail') + rule('mine', ['mail'], '\tdisable true\n')).channels,
    ).toEqual([]);
    const only = (more: string) => {
      const { updates, failures } = readNotifications(smtp('mail') + rule('mine', ['mail'], more));
      return [updates, failures];
    };
    expect(only('')).toEqual([true, true]);
    expect(only('\tmatch-severity error\n')).toEqual([false, true]);
    expect(only('\tmatch-field exact:type=package-updates,fencing\n')).toEqual([true, false]);
    expect(only('\tmatch-field regex:type=^vz\n')).toEqual([false, true]);
    expect(only('\tmode any\n\tmatch-severity info\n\tmatch-field exact:type=vzdump\n')).toEqual([
      true,
      true,
    ]);
    expect(only('\tinvert-match 1\n\tmatch-field exact:type=vzdump\n')).toEqual([true, false]);
  });

  const imported = (cfg: string | null | undefined) => {
    const raw = fakeCluster();
    for (const r of raw) if (cfg !== undefined) r.cluster.notifications = cfg;
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const texts = (state: string) =>
      r.lines.filter((l) => l.state === state).map((l) => l.text).join('\n'); // prettier-ignore
    return { n: r.project.config.notifications, unread: r.project.config.meta.unread!, texts };
  };

  it('come into the design with an import', () => {
    const { n, unread, texts } = imported(
      smtp('mail', '\tmailto boss@example.com\n') +
        'gotify: push\n\tserver https://gotify.example.com\n\n' +
        rule('default-matcher', ['mail', 'push']),
    );
    expect(n).toEqual({
      channel: 'smtp',
      more: ['gotify'],
      mailto: 'it@example.com',
      mailtoMore: ['boss@example.com'],
      smtpServer: 'mail.example.com',
      gotifyUrl: 'https://gotify.example.com',
      updates: true,
    });
    expect(unread).not.toContain('operations.no-alerts');
    expect(texts('found')).toContain(
      'Notifications: mail to it@example.com over mail.example.com + Gotify (https://gotify.example.com)',
    );
    expect(texts('found')).toContain('boss@example.com');
    expect(texts('missing')).not.toContain('notifications');
  });

  it('are none when only the built-in mail is there, and open with an older script', () => {
    const none = imported('');
    expect(none.n.channel).toBe('none');
    expect(none.texts('found')).toContain('only the built-in mail to root');
    const old = imported(undefined);
    expect(old.unread).toContain('operations.no-alerts');
    expect(old.texts('missing')).toContain('certificates, notifications');
    expect(imported(null).unread).toContain('operations.no-alerts');
  });

  it('say what the design has no place for', () => {
    const { n, texts } = imported(
      'smtp: mail\n\tserver mail.example.com\n\tmailto-user admin@pam\n\n' +
        'sendmail: own\n\tmailto it@example.com\n\n' +
        smtp('second') +
        rule('mine', ['mail', 'second', 'own'], '\tmatch-severity info\n'),
    );
    expect(n.mailto).toBe('');
    expect(texts('missing')).toContain('the user admin@pam');
    expect(texts('unclear')).toContain('No notification rule tells about failed backups');
    expect(texts('unclear')).toContain('without a mail server, to it@example.com');
    expect(texts('unclear')).toContain('second (smtp)');
  });
});

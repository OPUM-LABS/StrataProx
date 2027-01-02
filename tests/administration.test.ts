// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { renderClusterScript } from '../src/engine/clusterScript.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { firewallPlan } from '../src/engine/firewall.ts';
import { metricsCommand } from '../src/engine/monitoring.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  failureMail,
  renderNotifications,
  targetsOf,
  withNewTarget,
  withoutTarget,
  withTarget,
} from '../src/engine/notifications.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import {
  directoriesOf,
  hasAdmin,
  peopleOf,
  sourcesOf,
  withoutPerson,
  withoutSource,
  withPeople,
  withPersonAs,
  withSource,
  type Person,
} from '../src/model/people.ts';
import { ProjectConfigSchema, type ProjectConfig, type ReportLevel } from '../src/model/schema.ts';

const all = (name: string, realm = 'pve'): Person => ({ name, realm, role: 'all' });
const design = (people: Person[] = [all('alice'), all('bob')]): ProjectConfig => {
  const c = createDefaultConfig();
  c.cluster.nodeCount = 3;
  return withPeople(c, people);
};
const script = (c: ProjectConfig) => renderClusterScript(c, planNetwork(c))!.code;
const step = (c: ProjectConfig, id: string) =>
  buildDeploymentPlan(c, planNetwork(c)).cluster.find((s) => s.id === id);
const change = (before: ProjectConfig, after: ProjectConfig) =>
  buildChangePlan(after, { name: 'x', before, startedAt: '2026-12-27T10:00:00Z' }, 'en');
const lines = (before: ProjectConfig, after: ProjectConfig) =>
  JSON.stringify(change(before, after)).split(/\\n|"/);

describe('who has access', () => {
  it('reads a project from before: everybody with every right, from the one realm', () => {
    const c = createDefaultConfig();
    c.security = { ...c.security, admins: ['alice', 'bob'], realm: 'corp' };
    expect(peopleOf(c)).toEqual([all('alice', 'corp'), all('bob', 'corp')]);
    expect(withPeople(c, peopleOf(c)).security).toEqual(c.security);
  });

  it('says of a person only what differs, and forgets it with them', () => {
    const c = withPersonAs(design(), 'bob', { role: 'look', realm: 'corp' });
    expect(c.security.about).toEqual({ bob: { role: 'look', realm: 'corp' } });
    expect(ProjectConfigSchema.parse(c)).toEqual(c);
    expect(directoriesOf(c)).toEqual(['corp']);
    expect(withPersonAs(c, 'bob', { name: 'rob' }).security.about).toHaveProperty('rob');
    expect(withPersonAs(c, 'bob', { name: 'alice' })).toBe(c);
    expect(withoutPerson(c, 'bob').security).not.toHaveProperty('about');
    // All from one place: that is the realm of the design.
    const one = withPeople(c, [all('alice', 'corp'), all('bob', 'corp')]);
    expect(one.security).toMatchObject({ realm: 'corp' });
    expect(one.security).not.toHaveProperty('about');
  });

  it('gives each their group in the script, and takes nothing from who is there', () => {
    const c = withPeople(design(), [
      all('alice'),
      { name: 'bob', realm: 'pve', role: 'vms' },
      { name: 'carol', realm: 'corp', role: 'look' },
    ]);
    const s = script(c);
    expect(s).toContain('pveum acl modify / --groups admins --roles Administrator');
    expect(s).toContain('--groups vm-operators --roles PVEVMAdmin,PVEDatastoreUser,PVESDNUser');
    expect(s).toContain('--groups viewers --roles PVEAuditor');
    expect(s).toContain('pveum user add bob@pve --groups vm-operators');
    expect(s).toContain('pveum user add carol@corp --groups viewers');
    expect(s).toContain('first_password bob@pve');
    expect(s).not.toContain('first_password carol');
    // Only added, never changed or removed.
    expect(s).not.toMatch(/pveum (user (modify|delete)|acl delete|group delete)/);
    const { commands } = step(c, 'security.admins')!;
    expect(commands).toContain('pveum user add bob@pve --groups vm-operators');
    expect(commands).not.toContain('pveum passwd carol');
  });

  it('changes the group of somebody on a running cluster, and deletes who left', () => {
    const c = design();
    const less = lines(c, withPersonAs(c, 'bob', { role: 'vms' }));
    expect(less.some((l) => l.startsWith('pveum user modify bob@pve --groups vm-operators'))).toBe(true); // prettier-ignore
    expect(less.some((l) => l.startsWith('pveum user add bob'))).toBe(false);
    const gone = lines(c, withoutPerson(c, 'bob'));
    expect(gone.some((l) => l.startsWith('pveum user delete bob@pve '))).toBe(true);
    expect(gone.some((l) => l.includes('pveum passwd bob'))).toBe(false);
  });

  it('warns when nobody beside root has every right', () => {
    const ids = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);
    expect(ids(design())).not.toContain('operations.only-root');
    const look = withPeople(design(), [{ name: 'eve', realm: 'pve', role: 'look' }]);
    expect(hasAdmin(look)).toBe(false);
    expect(ids(look)).toContain('operations.only-root');
  });
});

describe('from where', () => {
  const management = '192.0.2.0/24';
  const vpn = { cidr: '198.51.100.0/28', name: 'VPN' };

  it('keeps the management network when the first other one is added', () => {
    const c = withSource(createDefaultConfig(), vpn, management);
    expect(sourcesOf(c)).toEqual([{ cidr: management, name: '' }, vpn]);
    expect(ProjectConfigSchema.parse(c)).toEqual(c);
    // Alone it is the same as no list.
    const back = withoutSource(c, vpn.cidr, management);
    expect(back.security.adminSources).toEqual([]);
    expect(back.security).not.toHaveProperty('sourceNames');
  });

  it('writes the names into the firewall file', () => {
    const c = withSource(createDefaultConfig(), vpn, management);
    const { ipsets } = firewallPlan(c, planNetwork(c), 'en');
    expect(ipsets[0]!.entries).toEqual([{ cidr: management }, { cidr: vpn.cidr, comment: 'VPN' }]);
  });
});

describe('who is told what', () => {
  const mail = (): ProjectConfig => {
    const c = design();
    c.notifications = {
      ...{ channel: 'smtp', mailto: 'team@example.com', smtpServer: 'mail.example.com' },
      ...{ gotifyUrl: '', updates: true },
    };
    return c;
  };
  const edit = (c: ProjectConfig, f: (n: ProjectConfig['notifications']) => ProjectConfig['notifications']) => ({ ...c, notifications: f(c.notifications) }); // prettier-ignore

  it('reads a project from before, and writes it back the same', () => {
    const c = mail();
    expect(targetsOf(c)).toEqual([
      { kind: 'smtp', name: 'strataprox', to: ['team@example.com'], told: 'both' },
    ]);
    expect(withTarget(c.notifications, 'strataprox', {})).toEqual(c.notifications);
    const quiet = { ...c.notifications, updates: false };
    expect(withTarget(quiet, 'strataprox', {})).toEqual(quiet);
  });

  it('sends failures and updates to different people', () => {
    let c = edit(mail(), (n) => withNewTarget(n, 'smtp'));
    c = edit(c, (n) => withTarget(n, 'strataprox-mail-2', { to: ['ops@example.com'], told: 'updates' })); // prettier-ignore
    c = edit(
      c,
      (n) =>
      withTarget(n, 'strataprox', { to: ['team@example.com', 'boss@example.com'], told: 'failures' }), // prettier-ignore
    );
    expect(ProjectConfigSchema.parse(c)).toEqual(c);
    const { cfg } = renderNotifications(c, 'en')!;
    expect(cfg).toContain('\tmailto team@example.com\n\tmailto boss@example.com\n');
    const rule = (name: string) => cfg.split('\n\n').find((x) => x.startsWith(`matcher: strataprox-${name}`))!; // prettier-ignore
    expect(rule('errors')).toMatch(/target strataprox$/);
    expect(rule('system')).toMatch(/target strataprox$/);
    expect(rule('updates').trim()).toMatch(/target strataprox-mail-2$/);
    expect(failureMail(c)!.name).toBe('strataprox');
    expect(script(c)).toContain('--mailto team@example.com --mailto boss@example.com');
    // The one that is left takes the first place.
    const left = withoutTarget(c.notifications, 'strataprox');
    expect(targetsOf({ notifications: left })).toMatchObject([
      { name: 'strataprox', to: ['ops@example.com'], told: 'updates' },
    ]);
  });

  it('says it when nobody hears about failures', () => {
    const c = edit(mail(), (n) => withTarget(n, 'strataprox', { told: 'updates' }));
    const ids = evaluate(c).findings.map((f) => f.ruleId);
    expect(ids).toContain('operations.no-alerts');
    expect(renderNotifications(c, 'en')!.cfg).not.toContain('strataprox-errors');
    expect(evaluate(mail()).findings.map((f) => f.ruleId)).not.toContain('operations.no-alerts');
  });

  it('sends no password over a line without encryption', () => {
    const c = edit(mail(), (n) => ({ ...n, smtpMode: 'insecure' }));
    const { cfg, priv } = renderNotifications(c, 'en')!;
    expect(cfg).toContain('port 25\n\tmode insecure');
    expect(cfg).not.toContain('username');
    expect(priv ?? '').not.toContain('password');
  });

  it('changes the entry of a running cluster instead of writing it twice', () => {
    const c = mail();
    const more = edit(c, (n) => withTarget(n, 'strataprox', { to: ['team@example.com', 'b@example.com'] })); // prettier-ignore
    const now = lines(c, more);
    expect(now).toContain(
      'pvesh set /cluster/notifications/endpoints/smtp/strataprox --mailto team@example.com --mailto b@example.com',
    );
    expect(now.join('\n')).not.toContain('smtp: strataprox');
    const fewer = lines(
      c,
      edit(c, (n) => withTarget(n, 'strataprox', { told: 'failures' })),
    );
    expect(fewer).toContain('pvesh delete /cluster/notifications/matchers/strataprox-updates');
  });

  it('frees a target from every rule before it goes', () => {
    const c = edit(mail(), (n) => ({ ...n, more: ['gotify'], gotifyUrl: 'https://g.example.com' }));
    const now = lines(c, mail());
    const at = (part: string) => now.findIndex((l) => l.includes(part));
    const gone = at('pvesh delete /cluster/notifications/endpoints/gotify/strataprox-gotify');
    expect(gone).toBeGreaterThan(0);
    for (const rule of ['errors', 'system', 'updates']) {
      const free = at(`pvesh set /cluster/notifications/matchers/strataprox-${rule} --target strataprox`); // prettier-ignore
      expect(free, rule).toBeGreaterThan(0);
      expect(free, rule).toBeLessThan(gone);
    }
  });
});

describe('the documents', () => {
  const text = (config: ProjectConfig, level: ReportLevel) =>
    JSON.stringify(
      buildReport(
        {
          config: {
            ...config,
            report: { ...config.report, level, chapters: { [level]: { security: true } } },
          },
          ...{ riskAcceptances: {}, checklistState: {}, servers: {} },
        },
        { locale: 'en', now: new Date('2026-12-27T12:00:00Z') },
      ),
    );
  it('say who may do what, for those who look after it only', () => {
    const c = withSource(
      withPersonAs(design(), 'bob', { role: 'look', realm: 'corp' }),
      { cidr: '198.51.100.0/28', name: 'VPN' },
      '192.0.2.0/24',
    );
    expect(text(c, 'design')).toMatch(/bob.*only look.*the directory \(corp\)/);
    expect(text(c, 'design')).toContain('VPN (198.51.100.0/28)');
    expect(text(c, 'overview')).not.toContain('the directory (corp)');
  });
});

describe('values that were placeholders', () => {
  it('names the mail and the DNS of Let’s Encrypt', () => {
    const c = design();
    c.security = { ...c.security, certificate: 'acme', acme: { email: 'it@example.com', dns: 'cf' } }; // prettier-ignore
    const text = JSON.stringify(buildDeploymentPlan(c, planNetwork(c)));
    expect(text).toContain('account register default it@example.com');
    expect(text).toContain('--api cf --data');
    expect(text).not.toContain('<DNS-PROVIDER>');
  });

  it('takes port, organisation and bucket into the metric server', () => {
    const c = design();
    c.monitoring = { system: 'influxdb', server: '192.0.2.21' };
    expect(metricsCommand(c)).toContain('--port 8086');
    c.monitoring = { ...c.monitoring, port: 8087, organization: 'My team', bucket: 'pve' };
    expect(metricsCommand(c)).toContain("--port 8087 --influxdbproto https --organization 'My team' --bucket pve"); // prettier-ignore
  });
});

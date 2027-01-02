// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../src/i18n/messages.ts';
/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { disksToRead, plannedOsds, renderClusterScript } from '../src/engine/clusterScript.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { renderClusterFw } from '../src/engine/firewall.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { leftOutIn, openIn } from '../src/lib/scriptOutput.ts';
import { stepsDoneIn } from '../src/engine/scriptSteps.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, type ServerDisk, type ServerFacts } from '../src/model/serverFacts.ts';
import { clusterSandbox, type ClusterSandbox } from './clusterSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
/** Yes to every question the script asks. */
const withMail = (c: ProjectConfig): ProjectConfig => ({
  ...c,
  notifications: { ...c.notifications, mailto: 'it@example.com', smtpServer: 'mail.example.com' },
});
/** Asks nothing about notifications. */
const silent = (c: ProjectConfig): ProjectConfig => ({
  ...c,
  notifications: { ...c.notifications, channel: 'none' },
});
const YES = 'y\n'.repeat(20);
/** Nobody has entered the backup server yet: then the script asks for it. */
const sample = (id: string) => {
  const { config } = SAMPLES.find((s) => s.id === id)!.build(NOW);
  config.backup.pbsAddress = '';
  return config;
};

const disk = (name: string, serial: string, extra: Partial<ServerDisk> = {}): ServerDisk => ({
  name,
  sizeBytes: 3.84e12,
  rotational: false,
  transport: 'nvme',
  model: 'KCD6XLUL3T84',
  serial,
  used: false,
  ...extra,
});

/** A read server with the given disks (only the disks matter here). */
const read = (host: string, disks: ServerDisk[]): ServerFacts => ({
  collectedAt: '2026-12-18T10:00:00Z',
  host,
  fqdn: host,
  hardware: { vendor: '', product: '', serial: '', board: '', bios: '' },
  pveVersion: '9.1.2',
  cpu: null,
  memGib: null,
  uefi: true,
  virtualization: true,
  iommu: true,
  nics: [],
  disks,
  management: null,
  dns: null,
  bootDisk: null,
  cluster: null,
  ceph: false,
  storages: [],
  guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
  repository: null,
  live: structuredClone(EMPTY_LIVE),
});

/** Three servers, each with two free NVMe disks (serials S<n>0, S<n>1). */
const threeRead = () =>
  Object.fromEntries(
    [1, 2, 3].map((n) => [
      String(n),
      read(`pve${n}`, [disk('nvme0n1', `S${n}0`), disk('nvme1n1', `S${n}1`)]),
    ]),
  );

const script = (config: ProjectConfig, servers: Record<string, ServerFacts> = threeRead()) =>
  renderClusterScript(config, planNetwork(config), servers)!.code;

let box: ClusterSandbox | null = null;
afterEach(() => {
  box?.cleanup();
  box = null;
});

describe('cluster & storage script', SCRIPT_TEST, () => {
  for (const s of SAMPLES) {
    it(`${s.id}: is valid bash`, () => {
      const config = s.build(NOW).config;
      const r = renderClusterScript(config, planNetwork(config), {});
      execFileSync('bash', ['-n'], { input: r.code });
    });
  }

  it('gives new guests the numbers of this cluster, once', () => {
    const c = sample('ceph-3-node');
    c.cluster.vmIds = { from: 2000, to: 2999 };
    box = clusterSandbox(script(c));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.run(['--apply'], YES);
    // Proxmox VE counts the upper end as the first one that is not used.
    const set = 'pve1: pvesh set /cluster/options --next-id lower=2000,upper=3000';
    expect(box.log().filter((l) => l.includes('next-id'))).toEqual([set]);
    box.run(['--apply'], YES);
    expect(box.log().filter((l) => l.includes('next-id'))).toEqual([set]);
  });

  it('creates the cluster, stops for the joins, then sets up Ceph; a second run changes nothing', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const dry = box.run([]);
    expect(dry.code).toBe(0);
    expect(dry.out).toContain(
      '> would run on pve1: pvecm create pve-ceph --link0 10.10.20.11 --link1 10.10.21.11',
    );
    expect(dry.out).toContain(
      'on pve2: pvecm add 10.10.10.11 --link0 10.10.20.12 --link1 10.10.21.12',
    );
    expect(box.log()).toEqual([]);

    const first = box.run(['--apply']);
    expect(first.code).toBe(0);
    expect(first.out).toContain('Then run this script again');
    expect(box.log()).toEqual([
      'pve1: pvecm create pve-ceph --link0 10.10.20.11 --link1 10.10.21.11',
      'pve1: pvesh set /cluster/options --migration secure,network=10.10.40.0/24',
      'pve1: pvesh set /cluster/options --ha shutdown_policy=migrate',
    ]);

    box.join('pve2', 'pve3');
    expect(box.run(['--apply'], YES).code).toBe(0);
    expect(box.log().slice(3)).toEqual([
      'pve1: pvesh create /cluster/sdn/zones --zone main --type vlan --bridge vmbr0 --ipam pve',
      'pve1: pvesh create /cluster/sdn/vnets --vnet vnet100 --zone main --tag 100 --alias VMs',
      'pve1: pvesh create /cluster/sdn/vnets/vnet100/subnets --subnet 10.10.100.0/24 --type subnet',
      'pve1: pvesh set /cluster/sdn',
      'pve1: pveum group add admins --comment Proxmox VE administrators',
      'pve1: pveum acl modify / --groups admins --roles Administrator',
      'pve1: pveum user add alice@pve --groups admins',
      'pve1: pveum user add bob@pve --groups admins',
      'pve1: pveceph install --version tentacle --repository enterprise',
      'pve2: pveceph install --version tentacle --repository enterprise',
      'pve3: pveceph install --version tentacle --repository enterprise',
      'pve1: pveceph init --network 10.10.30.0/24',
      'pve1: pveceph mon create',
      'pve2: pveceph mon create',
      'pve3: pveceph mon create',
      'pve1: pveceph mgr create',
      'pve2: pveceph mgr create',
      'pve3: pveceph mgr create',
      'pve1: pveceph osd create /dev/nvme0n1',
      'pve1: pveceph osd create /dev/nvme1n1',
      'pve2: pveceph osd create /dev/nvme0n1',
      'pve2: pveceph osd create /dev/nvme1n1',
      'pve3: pveceph osd create /dev/nvme0n1',
      'pve3: pveceph osd create /dev/nvme1n1',
      'pve1: pveceph pool create vm-pool --size 3 --min_size 2 --pg_autoscale_mode on --add_storages',
      // The way back first, and it goes once somebody still got in.
      'pve1: systemctl stop strataprox-firewall.timer',
      'pve1: systemd-run --unit=strataprox-firewall --on-active=5min --collect /bin/sh -c pvesh set /cluster/firewall/options --enable 0',
      'pve1: pvesh set /cluster/firewall/options --enable 1',
      'pve1: systemctl stop strataprox-firewall.timer',
    ]);

    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('Nothing needed to change.');
    expect(again.out).toContain('= pve2: /dev/nvme1n1 is an OSD');
    expect(box.log()).toHaveLength(32);
  });

  it('gives new servers the Ceph release the others run, and each monitor a manager', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    // pve1 has Ceph Squid, a monitor and the only manager.
    box.write('ceph-pve1', '');
    box.write('ceph-version', 'ceph version 19.2.3 (0123abc) squid (stable)');
    box.write('mons', 'pve1\n');
    box.write('mgrs', 'pve1\n');
    expect(box.run(['--apply'], YES).code).toBe(0);
    const log = box.log();
    expect(log.filter((l) => l.includes('pveceph install'))).toEqual([
      'pve2: pveceph install --version squid --repository enterprise',
      'pve3: pveceph install --version squid --repository enterprise',
    ]);
    expect(log.filter((l) => l.includes('mgr create'))).toEqual([
      'pve2: pveceph mgr create',
      'pve3: pveceph mgr create',
    ]);
  });

  it('asks again about an SDN that was written but not applied', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    const applied = () => box!.log().filter((l) => l.endsWith('pvesh set /cluster/sdn')).length;
    const first = box.run(['--apply'], 'n\n' + YES);
    expect(first.out).toMatch(/SDN/);
    expect(applied()).toBe(0);
    box.run(['--apply'], YES);
    expect(applied()).toBe(1);
    box.run(['--apply'], YES);
    expect(applied()).toBe(1);
  });

  it('writes the day-2 setup: firewall, admins, mail target; secrets left to do', () => {
    const config = sample('ceph-3-node');
    Object.assign(config.notifications, { mailto: 'it@example.com', smtpServer: 'mail.example.com' }); // prettier-ignore
    box = clusterSandbox(script(config));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.put('etc/pve/priv/shadow.cfg', '');
    const dry = box.run([]);
    box.put('etc/pve/priv/shadow.cfg', 'alice:hash:\nbob:hash:\n');
    expect(dry.out).toContain('> would write /etc/pve/firewall/cluster.fw');
    expect(dry.out).toMatch(/> would run on pve1: pvesh create \S+\/endpoints\/smtp --name strataprox --server mail\.example\.com --mailto it@example\.com/); // prettier-ignore
    expect(dry.out).toContain(
      '> would add matcher: strataprox-errors to /etc/pve/notifications.cfg',
    );
    expect(dry.out).toContain('Still to do by you:');
    expect(dry.out).toContain('  pveum passwd alice@pve');

    box.run(['--apply'], YES);
    const fw = box.file('etc/pve/firewall/cluster.fw');
    // Asked about at the end, with a yes.
    const ours = renderClusterFw(config, planNetwork(config)).trimEnd() + '\n';
    expect(ours).toContain('enable: 0');
    expect(fw).toBe(ours.replace(/^enable: 0$/m, 'enable: 1'));
    const cfg = box.file('etc/pve/notifications.cfg');
    expect(cfg).toContain('smtp: strataprox');
    expect(cfg).toContain('matcher: strataprox-errors');
    expect(cfg).not.toContain('password');

    // Again: nothing changes, and the existing entries are recognised.
    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('= The firewall is switched on, and its rules are as planned.');
    expect(again.out).toContain('= smtp: strataprox is in /etc/pve/notifications.cfg');
    expect(again.out).toContain('= User bob@pve exists');
    expect(again.out).toContain('Nothing needed to change.');
    expect(box.file('etc/pve/notifications.cfg')).toBe(cfg);
  });

  it('never overwrites a firewall file that differs, and adds to an existing notifications.cfg', () => {
    box = clusterSandbox(script(withMail(sample('ceph-3-node'))));
    box.put('etc/pve/firewall/cluster.fw', '[OPTIONS]\nenable: 1\n');
    box.put('etc/pve/notifications.cfg', 'sendmail: mail-to-root\n\tmailto-user root@pam\n');
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! /etc/pve/firewall/cluster.fw exists and differs from the plan');
    expect(r.out).toContain('-enable: 1');
    expect(box.file('etc/pve/firewall/cluster.fw')).toBe('[OPTIONS]\nenable: 1\n');
    const cfg = box.file('etc/pve/notifications.cfg')!;
    expect(
      cfg.startsWith('sendmail: mail-to-root\n\tmailto-user root@pam\n\nsmtp: strataprox\n'),
    ).toBe(true);
  });

  it('covers the day-2 steps it writes, and leaves only a webhook to the steps', () => {
    const config = sample('ceph-3-node');
    const covers = (c: ProjectConfig) => renderClusterScript(c, planNetwork(c), {})!.covers;
    expect(covers(config)).toEqual(
      expect.arrayContaining(['security.firewall', 'security.admins', 'alerts.target']),
    );
    config.notifications.channel = 'gotify';
    expect(covers(config)).toContain('alerts.target');
    config.notifications.channel = 'webhook';
    expect(covers(config)).not.toContain('alerts.target');
    expect(renderClusterScript(config, planNetwork(config), {})!.code).not.toContain(
      'notifications.cfg',
    );
  });

  describe('the notifications', () => {
    /** Only their part of the script: the questions before it are others. */
    const part = (config: ProjectConfig) => {
      const code = script(config);
      const title = MESSAGES.en.engine.clusterScript.sections.notifications;
      const start = code.indexOf(`# --- ${title}`);
      const first = code.indexOf('\n# --- ');
      const end = code.indexOf('\n# --- ', start + 1);
      return `${code.slice(0, first)}\nFIRST=pve1\n${code.slice(start, end < 0 ? undefined : end)}\n`;
    };
    const run = (n: Partial<ProjectConfig['notifications']>, answers: string[]) => {
      const config = sample('ceph-3-node');
      config.notifications = { ...config.notifications, mailto: '', ...n };
      box = clusterSandbox(part(config));
      const r = box.inApp(answers);
      return { ...r, log: box.log(), cfg: box.file('etc/pve/notifications.cfg') };
    };
    const known = { mailto: 'it@example.com', smtpServer: 'mail.example.com' };

    it('sets up mail with a login, and shows no password', () => {
      const r = run(known, ['robot', 'S3cret phrase']);
      const create = r.log.find((l) => l.includes('/endpoints/smtp'))!;
      expect(create).toContain(
        '--name strataprox --server mail.example.com --mailto it@example.com',
      );
      expect(create).toContain('--username robot --password S3cret phrase --port 587');
      expect(r.out).not.toContain('S3cret');
      expect(r.cfg).toMatch(/^smtp: strataprox\n[\s\S]*\nmatcher: strataprox-errors\n/);
      expect(r.out).not.toContain(MESSAGES.en.engine.clusterScript.later.notify);
      expect(stepsDoneIn('cluster', r.out)).toContain('alerts.target');
    });

    it('sets up a mail server without a login', () => {
      const r = run(known, ['']);
      expect(r.log.find((l) => l.includes('/endpoints/smtp'))).not.toMatch(/username|password/);
      expect(r.cfg).toContain('smtp: strataprox');
    });

    it('asks for what the plan does not know', () => {
      const r = run({}, ['relay.example.com', 'ops@example.com', '']);
      expect(r.log.join()).toContain('--server relay.example.com --mailto ops@example.com');
    });

    it('creates nothing half: without a server, an address or a password it is for later', () => {
      const later = MESSAGES.en.engine.clusterScript.later.notify;
      for (const [n, answers] of [
        [{}, ['']],
        [{ smtpServer: 'mail.example.com' }, ['']],
        [known, ['robot', '']],
        [{ channel: 'gotify' }, ['']],
        [{ channel: 'gotify', gotifyUrl: 'https://gotify.example.com' }, ['']],
        [{ channel: 'gotify' }, ['gotify.example.com', 'token']],
      ] as const) {
        const r = run(n, [...answers]);
        expect(r.log.join(), JSON.stringify(n)).not.toContain('endpoints');
        expect(r.cfg).toBeNull();
        expect(r.out).toContain(later);
        expect(stepsDoneIn('cluster', r.out)).not.toContain('alerts.target');
      }
    });

    it('sets up Gotify with the address of the plan and the token typed in', () => {
      const r = run({ channel: 'gotify', gotifyUrl: 'https://gotify.example.com' }, ['AbC.123']);
      expect(r.log.join()).toContain(
        '/endpoints/gotify --name strataprox --server https://gotify.example.com --token AbC.123',
      );
      expect(r.out).not.toContain('AbC.123');
      expect(r.cfg).toMatch(/^gotify: strataprox\n[\s\S]*matcher: strataprox-errors/);
      // Proxmox adds its own path to an address typed in.
      const typed = run({ channel: 'gotify' }, ['https://push.example.com/', 'x']);
      expect(typed.log.join()).toContain('--server https://push.example.com --token');
    });

    it('mails failures and updates to different people, and asks for the login once', () => {
      const n = {
        ...{ ...known, updates: true, mailtoMore: ['boss@example.com'] },
        told: { smtp: 'failures' as const },
        mails: [{ to: ['ops@example.com'], told: 'updates' as const }],
      };
      const r = run(n, ['robot', 'S3cret phrase']);
      const mails = r.log.filter((l) => l.includes('/endpoints/smtp'));
      expect(mails).toHaveLength(2);
      expect(mails[0]).toContain('--mailto it@example.com --mailto boss@example.com --username');
      expect(mails[1]).toContain('--name strataprox-mail-2 --server mail.example.com --mailto ops@example.com --username robot --password S3cret phrase'); // prettier-ignore
      const rule = (name: string) => r.cfg!.split('\n\n').find((x) => x.startsWith(`matcher: strataprox-${name}`))!.trim(); // prettier-ignore
      expect(rule('errors')).toMatch(/target strataprox$/);
      expect(rule('updates')).toMatch(/target strataprox-mail-2$/);
      expect(r.out).not.toContain('S3cret');
      // Once more: nothing to ask, nothing to change.
      const again = box!.inApp([]);
      expect(again.out).toContain('= smtp: strataprox-mail-2 is in');
      expect(box!.log().filter((l) => l.includes('/endpoints/smtp'))).toHaveLength(2);
      expect(box!.log().join()).not.toContain('pvesh set');
    });

    it('asks for the mail server once, and for each address that is open', () => {
      const n = { updates: true, mails: [{ to: [], told: 'updates' as const }] };
      const r = run(n, ['relay.example.com', 'it@example.com', '', 'ops@example.com']);
      const mails = r.log.filter((l) => l.includes('/endpoints/smtp'));
      expect(mails[0]).toContain('--server relay.example.com --mailto it@example.com');
      expect(mails[1]).toContain('--server relay.example.com --mailto ops@example.com');
    });

    it('asks for no login where no password goes over the line', () => {
      const r = run({ ...known, smtpMode: 'insecure' }, []);
      const create = r.log.find((l) => l.includes('/endpoints/smtp'))!;
      expect(create).toContain('--port 25 --mode insecure');
      expect(create).not.toContain('username');
    });

    it('sets up mail and Gotify side by side, and rules that send to both', () => {
      const two = { ...known, more: ['gotify' as const], gotifyUrl: 'https://gotify.example.com' };
      const r = run(two, ['', 'AbC.123']);
      expect(r.log.join()).toContain('/endpoints/smtp --name strataprox --server mail.example.com');
      expect(r.log.join()).toContain('/endpoints/gotify --name strataprox-gotify --server');
      expect(r.cfg).toContain(
        'matcher: strataprox-errors\n\tcomment failed backups, fencing, failed replication\n\tmatch-field exact:type=vzdump,fencing,replication\n\tmatch-severity error\n\tmode all\n\ttarget strataprox\n\ttarget strataprox-gotify\n',
      );
      // Nothing to correct in rules that are right.
      expect(r.log.join()).not.toContain('matchers');
      // Without the token there is no Gotify, and no rule names it.
      const half = run(two, ['', '']);
      expect(half.cfg).toContain('\ttarget strataprox\n');
      expect(half.cfg).not.toContain('strataprox-gotify');
      expect(half.out).toContain(MESSAGES.en.engine.clusterScript.later.notify);
    });

    it('adds a further target to rules from before', () => {
      const config = sample('ceph-3-node');
      config.notifications = {
        ...config.notifications,
        ...{ ...known, more: ['gotify', 'webhook'], gotifyUrl: 'https://gotify.example.com' },
      };
      box = clusterSandbox(part(config));
      box.put(
        'etc/pve/notifications.cfg',
        'smtp: strataprox\n\tserver mail.example.com\n\nwebhook: strataprox-webhook\n\tmethod post\n\nmatcher: strataprox-errors\n\tmode all\n\ttarget strataprox\n\ttarget own\n',
      );
      const r = box.inApp(['AbC.123']);
      expect(box.log().filter((l) => l.includes('matchers'))).toEqual([
        'pve1: pvesh set /cluster/notifications/matchers/strataprox-errors --target strataprox --target own --target strataprox-gotify --target strataprox-webhook',
      ]);
      expect(r.out).not.toContain('AbC.123');
    });

    it('says when an earlier run left placeholders', () => {
      const config = withMail(sample('ceph-3-node'));
      box = clusterSandbox(part(config));
      box.put('etc/pve/notifications.cfg', 'smtp: strataprox\n\tserver <SMTP-SERVER>\n');
      const r = box.inApp([]);
      expect(r.out).toContain(MESSAGES.en.engine.clusterScript.later.notifyFill('strataprox'));
      expect(box.log()).toEqual([]);
    });
  });

  it('leaves the admin users alone when the design has no names', () => {
    const config = sample('ceph-3-node');
    config.security.admins = [];
    const { code, covers } = renderClusterScript(config, planNetwork(config), {})!;
    expect(code).not.toContain('pveum');
    // Not left out by the script then, but a decision by hand.
    expect(covers).not.toContain('security.admins');
    const step = buildDeploymentPlan(config, planNetwork(config)).cluster.find(
      (s) => s.id === 'security.admins',
    )!;
    expect(step.kind).toBe('hand');
    expect(step.detail).toContain('only root signs in');
  });

  describe('the first passwords of the admins', () => {
    const start = () => {
      const config = silent(sample('ceph-3-node'));
      config.security.admins = ['alice'];
      const b = (box = clusterSandbox(script(config)));
      b.run(['--apply']);
      b.join('pve2', 'pve3');
      b.put('etc/pve/priv/shadow.cfg', '');
      const later = Array.from({ length: 12 }, () => '');
      return (...answers: string[]) => b.inApp([...answers, ...later]);
    };
    const sets = () => box!.log().filter((l) => l.includes('/access/password'));

    it('are asked for, set and never shown', () => {
      // The first question is whether to apply the SDN.
      const r = start()('y', 'short', 'Long enough 1');
      expect(r.out).toContain('i Proxmox VE wants 8 characters or more.');
      expect(sets()).toEqual([
        'pve1: pvesh set /access/password --userid alice@pve --password Long enough 1',
      ]);
      expect(r.out).not.toContain('Long enough');
      expect(r.out).not.toContain('pveum passwd');
      expect(stepsDoneIn('cluster', r.out)).toContain('security.admins');
      expect(box!.run(['--apply'], YES).out).toContain('= alice@pve has a password');
      expect(sets()).toHaveLength(1);
    });

    it('can wait, and are asked for again next time', () => {
      const again = start();
      const r = again('y', '');
      expect(sets()).toEqual([]);
      expect(r.out).toContain('  pveum passwd alice@pve');
      expect(stepsDoneIn('cluster', r.out)).not.toContain('security.admins');
      again('Long enough 1');
      expect(sets()).toHaveLength(1);
    });
  });

  describe('the health of Ceph by mail', () => {
    /** Only that part, with what the notifications before it have asked. */
    const part = (before: string) => {
      const config = withMail(sample('ceph-3-node'));
      const code = script(config);
      const start = code.indexOf(`# --- ${MESSAGES.en.engine.clusterScript.sections.cephMail}`);
      const end = code.indexOf('\n# --- ', start + 1);
      const r = clusterSandbox(
        `${code.slice(0, code.indexOf('\n# --- '))}\nFIRST=pve1\n${before}\n${code.slice(start, end)}\n`,
      );
      r.write('mail-host', '');
      return r;
    };
    const later = MESSAGES.en.engine.clusterScript.later.cephMail;

    it('takes over the login of the notifications, and sends a test mail', () => {
      box = part('N_USER=robot; N_LOGIN=(--username robot --password "S3cret phrase"); SECRETS+=("S3cret phrase")'); // prettier-ignore
      const r = box.inApp([]);
      const log = box.log().join('\n');
      expect(log).toContain('ceph config set mgr mgr/alerts/smtp_user robot');
      expect(log).toContain('ceph config set mgr mgr/alerts/smtp_password S3cret phrase');
      expect(log).toMatch(/smtp_host mail\.example\.com\npve1: ceph alerts send$/);
      expect(r.out).not.toContain('S3cret');
      expect(r.out).not.toContain(later);
      expect(stepsDoneIn('cluster', r.out)).toEqual(['alerts.ceph']);
      expect(box.run(['--apply']).out).toContain('= Ceph mails its health');
    });

    it('asks for the login by itself when the notifications were there before', () => {
      box = part('');
      box.inApp(['robot', 'S3cret phrase']);
      expect(box.log().join()).toContain('smtp_password S3cret phrase');
    });

    it('does not stay half set up when the mail does not go out', () => {
      box = part('N_USER=; N_LOGIN=()');
      box.write('no-mail', '');
      const r = box.inApp([]);
      expect(r.out).toContain(later);
      expect(stepsDoneIn('cluster', r.out)).toEqual([]);
      // Without its server it mails nothing, and the warning it raised goes again.
      expect(box.log().slice(-2)).toEqual([
        'pve1: ceph config rm mgr mgr/alerts/smtp_host',
        'pve1: ceph alerts send',
      ]);
    });
  });

  it('never creates an OSD on a disk that holds data, and asks before each one', () => {
    box = clusterSandbox(script(silent(sample('ceph-3-node'))), { pve2: 'nvme1n1' });
    box.run(['--apply']); // creates the cluster
    box.join('pve2', 'pve3');
    // Nobody answers: every OSD is skipped.
    const asked = box.run(['--apply']);
    expect(asked.out).toContain(
      '! pve2: /dev/nvme1n1 is not empty (partitions or a file system). Skipped',
    );
    expect(box.log().filter((l) => l.includes('osd create'))).toEqual([]);
    // Without a disk the pool could store nothing: it waits, and is no storage either.
    expect(box.log().filter((l) => l.includes('pool create'))).toEqual([]);
    expect(asked.out).toContain('i Disks left out: 5. Nothing on them was changed.');
    expect(asked.out).toMatch(/^i Pool \S+ follows once at least 2 servers have an OSD/m);
    expect(leftOutIn(asked.out)).toBe(5);
    // No to the first disk, yes to the rest.
    // (The first question is again whether to apply the SDN, as nobody has yet.)
    box.run(['--apply'], 'y\nn\n' + YES);
    expect(box.log()).not.toContain('pve1: pveceph osd create /dev/nvme0n1');
    expect(box.log()).toContain('pve1: pveceph osd create /dev/nvme1n1');
    expect(box.log().filter((l) => l.includes('pool create'))).toHaveLength(1);
    expect(leftOutIn(box.run(['--apply'], YES).out)).toBe(0);
    const osds = box.log().filter((l) => l.includes('osd create'));
    expect(osds).toHaveLength(5);
    expect(osds).not.toContain('pve2: pveceph osd create /dev/nvme1n1');
  });

  describe('switching the firewall on', () => {
    const FW = 'etc/pve/firewall/cluster.fw';
    const m = MESSAGES.en.engine.clusterScript.msg;
    const ready = () => {
      const config = silent(sample('mesh-3-node'));
      config.storage.primary = 'local';
      config.backup.solution = 'none';
      config.security.sshKeysOnly = false;
      const b = (box = clusterSandbox(script(config)));
      b.run(['--apply']);
      b.join('pve2', 'pve3');
      b.run(['--apply']);
      expect(b.file(FW)).toMatch(/^enable: 0$/m);
      return b;
    };
    const asks = (b: ClusterSandbox) => b.run([]).out.includes(m.firewallAsks);

    it('stays on when somebody still gets in, and is not asked for again', () => {
      const b = ready();
      expect(asks(b)).toBe(true);
      // Nothing to change, but not done either: the page keeps its button for it.
      const dry = b.run([]).out;
      if (!dry.includes('would run')) expect(dry).not.toContain('Nothing needed to change.');
      expect(openIn(dry)).toEqual(['firewall']);
      const r = b.run(['--apply'], YES);
      expect(r.out).toContain(m.firewallKept);
      expect(b.file(FW)).toMatch(/^enable: 1$/m);
      expect(b.run([]).out).toContain('Nothing needed to change.');
      expect(asks(b)).toBe(false);
    });

    it('goes off again without a yes, or when the answer came too late', () => {
      const b = ready();
      // The SDN is asked about first. In the app the question names the address to try.
      const asked = b.inApp(['y', 'y', 'n']);
      expect(asked.out).toContain('Does https://10.10.10.11:8006 still open on your computer');
      expect(asked.out).toContain(m.firewallStaysOff);
      expect(b.file(FW)).toMatch(/^enable: 0$/m);
      const last = b.run(['--apply'], 'y\nn\n');
      expect(last.out).toContain(m.firewallStaysOff);
      expect(b.file(FW)).toMatch(/^enable: 0$/m);
      b.write('no-timer', '');
      expect(b.run(['--apply'], YES).out).toContain(
        '! Nobody confirmed the firewall within 5 minutes',
      );
    });

    it('does not switch on rules that are not those of the plan', () => {
      const b = ready();
      b.put(FW, b.file(FW)!.replace(/^IN .*\n/m, ''));
      expect(b.run(['--apply'], YES).out).toContain(m.firewallNotOurs);
      expect(b.file(FW)).toMatch(/^enable: 0$/m);
    });
  });

  it('asks in the app once per server which disks Ceph gets', () => {
    const config = silent(sample('ceph-3-node'));
    config.storage.ceph.osdsPerNode = 2;
    const b = (box = clusterSandbox(script(config), { pve3: 'nvme0n1' }));
    b.run(['--apply']);
    b.join('pve2', 'pve3');
    // SDN, then the disks of pve1 and pve2; pve3 has one that is empty, which is asked for by itself.
    const r = b.inApp(['y', 'nvme1n1', '', 'y', 'n']);
    const made = () => b.log().filter((l) => l.includes('osd create'));
    expect(made()).toEqual(['pve1: pveceph osd create /dev/nvme1n1', 'pve3: pveceph osd create /dev/nvme1n1']); // prettier-ignore
    expect(r.out).toContain('  pve1: /dev/nvme0n1 was not chosen');
    expect(r.out).not.toContain('\t');
    expect(leftOutIn(r.out)).toBe(3);
    // The next run asks for what is left.
    b.inApp(['y', 'nvme0n1 nvme1n1', 'n']);
    expect(made()).toHaveLength(5);
  });

  describe('fewer OSDs than planned', () => {
    const planned = (osdsPerNode: number, media: 'nvme' | 'ssd' = 'nvme') => {
      const config = silent(sample('ceph-3-node'));
      Object.assign(config.storage.ceph, { osdsPerNode, media });
      return config;
    };
    const upToOsds = (config: ProjectConfig, servers?: Record<string, ServerFacts>) => {
      box = clusterSandbox(script(config, servers));
      box.run(['--apply']);
      box.join('pve2', 'pve3');
      return box;
    };

    it('names the disk that was not empty, and leaves the step open', () => {
      const servers = threeRead();
      servers['1'] = read('pve1', [disk('nvme0n1', 'S10', { used: true }), disk('nvme1n1', 'S11')]);
      servers['2'] = read('pve2', [disk('nvme0n1', 'S20', { used: true }), disk('nvme1n1', 'S21')]);
      const b = upToOsds(planned(2), servers);
      b.write('data', 'pve1 nvme0n1\n');
      // The disk of the system is no candidate: then there is simply none.
      b.write('system', 'pve2 nvme0n1\n');
      const dry = b.run([]).out;
      const r = b.run(['--apply'], YES).out;
      for (const out of [dry, r]) {
        expect(out).toContain('! pve1: 1 of the 2 planned OSDs (NVMe SSD).');
        expect(out).toMatch(/Not empty, so left alone: nvme0n1 \(KCD6XLUL3T84, 3\.84 TB\)\./);
        expect(out).toMatch(
          /! pve2: 1 of the 2 planned OSDs.*\n {2}No other free disk of this kind/,
        );
        expect(out).not.toContain('! pve3');
      }
      expect(stepsDoneIn('cluster', r)).not.toContain('storage.ceph-osd');
      // Cleared and read again.
      b.write('data', '');
      expect(b.run([]).out).toContain('No other free disk of this kind was there');
    });

    it('does not take a disk of an earlier Ceph cluster for one of this one', () => {
      const servers = threeRead();
      servers['1'] = read('pve1', [disk('nvme0n1', 'S10', { used: true }), disk('nvme1n1', 'S11')]);
      const b = upToOsds(planned(2), servers);
      // pve2 was read before the old one was seen, so the script meets it as a planned disk.
      b.write('old-osds', 'pve1 nvme0n1\npve2 nvme1n1\n');
      for (const out of [b.run([]).out, b.run(['--apply'], YES).out, b.run([]).out]) {
        expect(out).toContain('! pve1: 1 of the 2 planned OSDs (NVMe SSD).');
        expect(out).toMatch(/Not empty, so left alone: nvme0n1 \(/);
        expect(out).toContain('! pve2: /dev/nvme1n1 is not empty');
      }
      const made = b.log().filter((l) => l.includes('osd create'));
      expect(made).toHaveLength(4);
      expect(made).not.toContain('pve1: pveceph osd create /dev/nvme0n1');
      expect(made).not.toContain('pve2: pveceph osd create /dev/nvme1n1');
    });

    it('says when the free disks are of another kind than planned', () => {
      const out = upToOsds(planned(2, 'ssd')).run(['--apply'], YES).out;
      expect(out).toContain('! pve1: 0 of the 2 planned OSDs (SATA/SAS SSD).');
      expect(out).toContain('another kind than planned: nvme0n1 (NVMe SSD, KCD6XLUL3T84, 3.84 TB)');
      expect(out).not.toContain('No other free disk');
    });

    it('does not count a disk twice that somebody left out, nor complain once all exist', () => {
      const b = upToOsds(planned(2));
      const none = b.run(['--apply']).out;
      expect(leftOutIn(none)).toBe(6);
      expect(none).not.toContain('planned OSDs (');
      b.run(['--apply'], YES);
      expect(b.run([]).out).not.toContain('planned OSDs (');
    });
  });

  it('takes a firewall that was switched on for right, whatever Proxmox VE made of the file', () => {
    const b = (box = clusterSandbox(script(silent(sample('ceph-3-node')))));
    b.run(['--apply']);
    b.join('pve2', 'pve3');
    b.run(['--apply']);
    const path = 'etc/pve/firewall/cluster.fw';
    const ours = b.file(path)!;
    // Proxmox VE writes it anew: no comments of the file, other order of the options.
    const on = ours
      .replace(/^# .*\n/gm, '')
      .replace('enable: 0\npolicy_in: DROP\npolicy_out: ACCEPT', 'policy_out: ACCEPT\npolicy_in: DROP\nenable: 1'); // prettier-ignore
    expect(on).not.toBe(ours);
    b.put(path, on);
    const r = b.run(['--apply']).out;
    expect(r).toContain('= The firewall is switched on, and its rules are as planned.');
    expect(r).not.toContain('cluster.fw exists and differs');
    expect(b.file(path)).toBe(on);
    // Another rule is still a difference, and so is another order of the rules.
    b.put(path, on.replace(/^IN .*\n/m, ''));
    expect(b.run([]).out).toContain('cluster.fw exists and differs');
    const rules = on.trimEnd().split('\n');
    b.put(path, [...rules.slice(0, -2), rules.at(-1), rules.at(-2)].join('\n'));
    expect(b.run([]).out).toContain('cluster.fw exists and differs');
  });

  it('shows which steps of the plan are done, and none that was left out', () => {
    const config = silent(sample('ceph-3-node'));
    config.storage.ceph.osdsPerNode = 2;
    box = clusterSandbox(script(config));
    const done = (out: string) => stepsDoneIn('cluster', out);
    expect(done(box.run(['--apply']).out)).toEqual([
      'cluster.create',
      'cluster.migration-net',
      'ha.policy',
    ]);
    box.join('pve2', 'pve3');
    // Nobody answers: no network change, no OSD, no backup server.
    const none = done(box.run(['--apply']).out);
    expect(none).toEqual(expect.arrayContaining(['security.firewall', 'storage.ceph-install']));
    for (const id of ['features.sdn', 'storage.ceph-osd', 'backup.pbs-connect', 'backup.job'])
      expect(none).not.toContain(id);
    // Now yes to all, but the passwords and the backup server are still to do.
    const most = done(box.run(['--apply'], YES).out);
    expect(most).toContain('storage.ceph-osd');
    for (const id of ['alerts.target', 'backup.pbs-connect', 'backup.encryption'])
      expect(most).not.toContain(id);
    // With the backup server; its key is still to be printed.
    const last = done(box.run(['--apply'], '10.10.10.50\nAA:BB\n').out);
    expect(last).toEqual(expect.arrayContaining(['backup.pbs-connect', 'backup.job']));
    expect(last).not.toContain('backup.encryption');
  });

  it('has no option to skip the OSD questions', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const r = box.run(['--apply', '--yes']);
    expect(r.code).not.toBe(0);
    expect(box.log()).toEqual([]);
  });

  it('uses no spare disk once a server has its planned OSDs', () => {
    const config = sample('ceph-3-node');
    config.storage.ceph.osdsPerNode = 1;
    box = clusterSandbox(script(config));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.run(['--apply'], YES);
    expect(box.log().filter((l) => l.includes('osd create'))).toHaveLength(3);
    // Read again: the used disks are no longer free, only the spare ones are.
    const spare = Object.fromEntries(
      [1, 2, 3].map((n) => [String(n), read(`pve${n}`, [disk('nvme1n1', `S${n}1`)])]),
    );
    box.put('strataprox-cluster.sh', script(config, spare));
    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('= pve2: all 1 planned OSDs exist');
    expect(box.log().filter((l) => l.includes('osd create'))).toHaveLength(3);
  });

  it('finds a disk by its serial number when its name changed', () => {
    const servers = threeRead();
    // Read as sdb, now the server calls the disk with serial S10 nvme0n1.
    servers['1'] = read('pve1', [disk('sdb', 'S10')]);
    box = clusterSandbox(script(sample('ceph-3-node'), servers));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.run(['--apply'], YES);
    expect(box.log()).toContain('pve1: pveceph osd create /dev/nvme0n1');
    expect(box.log()).not.toContain('pve1: pveceph osd create /dev/nvme1n1');
  });

  it('waits for the Ceph network before setting up Ceph', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.down('10.10.30.13');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! The Ceph network does not answer from here: 10.10.30.13.');
    expect(box.log().some((l) => l.includes('pveceph'))).toBe(false);
    // Not done: the app shows the run as waiting, not as finished.
    expect(r.code).toBe(3);
  });

  it('creates the mesh as an SDN fabric before Ceph, once', () => {
    box = clusterSandbox(script(sample('mesh-3-node')));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.run(['--apply'], YES);
    const log = box.log();
    const sets = log.filter((l) => l.endsWith('pvesh set /cluster/sdn')).length;
    const fabric = log.findIndex((l) => l.includes('/cluster/sdn/fabrics/fabric --id mesh'));
    expect(fabric).toBeGreaterThan(-1);
    expect(log[fabric]).toContain('--protocol openfabric --ip_prefix');
    const nodes = log.filter((l) => l.includes('/cluster/sdn/fabrics/node/mesh'));
    expect(nodes).toHaveLength(3);
    expect(nodes[0]).toMatch(/--node_id pve1 --protocol openfabric --ip \S+ --interfaces name=\S+/);
    const applied = log.findIndex((l) => l.endsWith('pvesh set /cluster/sdn'));
    expect(applied).toBeGreaterThan(fabric);
    expect(log.findIndex((l) => l.includes('pveceph install'))).toBeGreaterThan(applied);
    // A second run finds the fabric and every server in it, and the mesh answering.
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('= Mesh: pve3 is in it');
    expect(box.log().filter((l) => l.includes('/cluster/sdn/fabrics/'))).toHaveLength(4);
    // The SDN section applies its own entries once more; the mesh is not applied again.
    expect(box.log().filter((l) => l.endsWith('pvesh set /cluster/sdn'))).toHaveLength(sets);
  });

  it('waits for the mesh when it is not switched on', () => {
    box = clusterSandbox(script(sample('mesh-3-node')));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.down('10.10.30.13');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! The Ceph mesh does not answer from here: 10.10.30.13.');
    expect(r.code).toBe(3);
  });

  it('stops when the server is in another cluster', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.write('cluster', 'other\n');
    const r = box.run(['--apply'], YES);
    expect(r.code).toBe(1);
    expect(r.out).toContain('This server is in cluster other, not pve-ceph. Stopped.');
    expect(box.log()).toEqual([]);
  });

  it('names the size of a disk in TB, or in GB below 1 TB', () => {
    const servers = threeRead();
    servers['1']!.disks[1]!.sizeBytes = 42.9e9;
    const code = script(sample('ceph-3-node'), servers);
    expect(code).toContain('KCD6XLUL3T84, 3.84 TB');
    expect(code).toContain('KCD6XLUL3T84, 43 GB');
  });

  it('leaves OSDs of servers that were not read to be created by hand', () => {
    const servers = threeRead();
    delete servers['3'];
    const code = script(sample('ceph-3-node'), servers);
    expect(code).toContain("msg '! %s was not read with the collector");
    expect(code).not.toContain('osd pve3');
  });
});

describe('cluster script: joins, storage, backup and security', SCRIPT_TEST, () => {
  it('lets the servers join over SSH, one question each, and goes on in the same run', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('= All 3 servers are in the cluster.');
    expect(box.log()).toContain(
      'pve2: pvecm add 10.10.10.11 --link0 10.10.20.12 --link1 10.10.21.12',
    );
    expect(box.log()).toContain('pve1: pveceph mon create');
  });

  it('adds a monitor only once the one before is in the quorum', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.write('away', 'pve2\n');
    const r = box.run(['--apply'], YES);
    expect(r.code).toBe(1);
    expect(r.out).toContain('pve2: its monitor is not in the quorum after 3 minutes');
    expect(box.log()).toContain('pve2: pveceph mon create');
    expect(box.log()).not.toContain('pve3: pveceph mon create');
    // Once it has joined, the next run goes on with the third.
    box.write('away', '');
    expect(box.run(['--apply'], YES).out).toContain('= pve2: monitor runs');
    expect(box.log()).toContain('pve3: pveceph mon create');
  });

  it('shows the fingerprint a joining server asks to confirm', () => {
    const pem = execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', '/dev/null', '-subj', '/CN=x'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const shown = new X509Certificate(pem).fingerprint256;
    box = clusterSandbox(script(sample('ceph-3-node')));
    box.put('etc/pve/local/pve-ssl.pem', pem);
    const line = `pve1 has this fingerprint. Only answer “yes” if the joining server shows the same one: ${shown}`;
    expect(box.run([]).out).toContain(line);
    const { out } = box.run(['--apply'], YES);
    expect(out.indexOf(line)).toBeGreaterThan(-1);
    expect(out.indexOf(line)).toBeLessThan(out.indexOf('pvecm add'));
    expect(box.run(['--apply'], YES).out).not.toContain(line);
  });

  it('names only the planned work in the final note', () => {
    const note = (id: string) => /Still by hand[^\n]*/.exec(script(sample(id)))![0];
    expect(note('ceph-3-node')).not.toMatch(/SAN|replication/);
    expect(note('zfs-3-node')).toContain('replication jobs');
    expect(note('zfs-3-node')).not.toContain('SAN');
  });

  it('stops with the join command of a server whose join was declined', () => {
    box = clusterSandbox(script(sample('ceph-3-node')));
    const r = box.run(['--apply'], 'y\nn\n');
    expect(r.out).toContain('Not in the cluster yet: pve3.');
    expect(r.out).not.toContain('on pve2: pvecm add');
    expect(box.log().some((l) => l.includes('pveceph'))).toBe(false);
  });

  it('connects the backup server, then creates the key and one job', () => {
    box = clusterSandbox(script(silent(sample('ceph-3-node'))));
    const before = box.run(['--apply'], YES);
    expect(before.out).toContain('Storage pbs1: run this script again');
    expect(box.log().some((l) => l.includes('pvesm add pbs'))).toBe(false);
    const n = box.log().length;
    box.run(['--apply'], '10.10.10.50\nAA:BB\n');
    expect(box.log().slice(n)).toEqual([
      'pve1: pvesm add pbs pbs1 --server 10.10.10.50 --datastore store1 --username pve@pbs!cluster --password --fingerprint AA:BB',
      'pve1: pvesm set pbs1 --encryption-key autogen',
      expect.stringContaining('pve1: pvesh create /cluster/backup --schedule'),
    ]);
    const again = box.run(['--apply'], YES);
    expect(again.out).toContain('= A backup job to pbs1 exists');
    expect(again.out).toContain('Nothing needed to change.');
  });

  it('creates ZFS pools on empty disks only, and the storage once every server has one', () => {
    const config = sample('zfs-3-node');
    config.storage.zfs = {
      ...config.storage.zfs,
      place: 'own',
      disksPerNode: 2,
      media: 'nvme',
      layout: 'mirror',
    };
    box = clusterSandbox(script(config), { pve2: 'nvme1n1' });
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! pve2: /dev/nvme1n1 is not empty');
    expect(r.out).toContain('Storage vm-zfs follows once every server has the pool');
    const pools = box.log().filter((l) => l.includes('zpool create'));
    expect(pools).toHaveLength(2);
    expect(pools[0]).toMatch(
      /^pve1: zpool create -o ashift=12 vm-zfs mirror \/dev\/\S+ \/dev\/\S+$/,
    );
    expect(box.log().some((l) => l.includes('pvesm add zfspool'))).toBe(false);
    box.write('data', '\n');
    box.run(['--apply'], YES);
    expect(box.log().filter((l) => l.includes('zpool create'))).toHaveLength(3);
    expect(box.log()).toContain(
      'pve1: pvesm add zfspool vm-zfs --pool vm-zfs --sparse 1 --content images,rootdir',
    );
  });

  it('sets up the QDevice once, and leaves it for later without an address', () => {
    const config = sample('homelab-2-node');
    config.cluster.qdeviceAddress = '10.10.10.5';
    box = clusterSandbox(script(config));
    box.run(['--apply'], YES);
    box.run(['--apply'], YES);
    expect(box.log().filter((l) => l.includes('pvecm qdevice'))).toEqual([
      'pve1: pvecm qdevice setup 10.10.10.5',
    ]);
    box.cleanup();
    config.cluster.qdeviceAddress = '';
    box = clusterSandbox(script(config));
    const r = box.run(['--apply'], 'y\n\n');
    expect(r.out).toContain('QDevice: install Debian on the witness');
    expect(box.log().some((l) => l.includes('qdevice'))).toBe(false);
  });

  it('from the app, sets up the QDevice with the confirmed host key and no password', () => {
    const config = sample('homelab-2-node');
    config.cluster.qdeviceAddress = '10.10.10.5';
    const key = `ssh-ed25519 ${'A'.repeat(68)}`;
    const withKey = renderClusterScript(config, planNetwork(config), threeRead(), 'en', key).code;
    expect(script(config)).not.toContain(key);
    box = clusterSandbox(withKey);
    box.down('10.10.10.5');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('! The witness 10.10.10.5 does not take the key of this server yet.');
    expect(r.out).toContain('QDevice: prepare the witness on the page');
    expect(box.log().some((l) => l.includes('qdevice'))).toBe(false);
    box.down();
    box.run(['--apply'], YES);
    expect(box.file('root/.ssh/known_hosts')).toBe(`10.10.10.5 ${key}\n`);
    const log = box.log();
    expect(log.some((l) => l.includes('apt-get install -y corosync-qnetd'))).toBe(true);
    expect(log.filter((l) => l.includes('pvecm qdevice'))).toEqual([
      'pve1: pvecm qdevice setup 10.10.10.5',
    ]);
    // Without a terminal: no ssh -t, nothing that asks for a password.
    expect(withKey).not.toMatch(/ssh -t .*root@\$WITNESS/);
    box.run(['--apply'], YES);
    expect(box.log().filter((l) => l.includes('pvecm qdevice'))).toHaveLength(1);
  });

  it('adds the NAS share with the answers given', () => {
    box = clusterSandbox(script(sample('nas-3-node')));
    const answers = YES.slice(0, 4) + '10.10.10.5\n' + 'y\n'.repeat(3);
    box.run(['--apply'], answers);
    const log = box.log().filter((l) => l.includes('pvesm add nfs'));
    for (const l of log) expect(l).not.toMatch(/[<>]/);
    expect(script(sample('nas-3-node'))).toContain('pvesm add nfs');
  });

  it('switches SSH passwords off only when an administrator key is stored', () => {
    const config = sample('ceph-3-node');
    config.security.sshKeysOnly = true;
    box = clusterSandbox(script(config));
    box.put('root/.ssh/authorized_keys', 'ssh-rsa AAA root@pve1\nssh-rsa AAA root@pve2\n');
    const r = box.run(['--apply'], YES);
    expect(r.out).toContain('No key of an administrator is stored yet');
    expect(box.file('etc/ssh/sshd_config.d/10-strataprox.conf')).toBeNull();
    box.put('root/.ssh/authorized_keys', 'ssh-rsa AAA root@pve1\nssh-ed25519 AAA alice@laptop\n');
    // Nobody confirms the login was tried: still nothing.
    box.run(['--apply'], '');
    expect(box.file('etc/ssh/sshd_config.d/10-strataprox.conf')).toBeNull();
    box.run(['--apply'], YES);
    expect(box.file('etc/ssh/sshd_config.d/10-strataprox.conf')).toContain(
      'PasswordAuthentication no',
    );
  });
});

describe('planned OSD disks', () => {
  it('names the servers to read first, only when the script creates disks', () => {
    const zfs = sample('ceph-3-node');
    zfs.storage.primary = 'zfs-replication';
    zfs.storage.zfs.place = 'own';
    const hosts = disksToRead(zfs, {});
    expect(hosts).toHaveLength(zfs.cluster.nodeCount);
    expect(disksToRead(zfs, { '1': {} as ServerFacts })).toEqual(hosts!.slice(1));
    zfs.storage.zfs.place = 'system';
    expect(disksToRead(zfs, {})).toBeNull();
  });

  it('takes free disks of the planned type, as many as planned', () => {
    const config = sample('ceph-3-node');
    config.storage.ceph.osdsPerNode = 2;
    const servers = {
      '1': read('pve1', [
        disk('sda', 'B1', { transport: 'sata', used: true }),
        disk('sdc', 'H1', { transport: 'sas', rotational: true }),
        disk('nvme0n1', 'N0', { used: true }),
        disk('nvme1n1', 'N1'),
        disk('nvme2n1', 'N2'),
        disk('nvme3n1', 'N3'),
      ]),
    };
    expect(plannedOsds(config, servers).map((o) => `${o.hostname}:${o.disk.name}`)).toEqual([
      'pve1:nvme1n1',
      'pve1:nvme2n1',
    ]);
    expect(plannedOsds(sample('homelab-2-node'), servers)).toEqual([]);
  });
});

describe('plan with the cluster script', () => {
  it('marks the steps it carries out, for a single server too', () => {
    const config = sample('ceph-3-node');
    const plan = buildDeploymentPlan(config, planNetwork(config), 'en', threeRead());
    expect(plan.clusterScript?.filename).toBe('strataprox-cluster.sh');
    expect(plan.cluster.filter((s) => s.kind === 'script').map((s) => s.id)).toEqual(
      expect.arrayContaining([
        'cluster.create',
        'storage.ceph-init',
        'storage.ceph-osd',
        'security.firewall',
        'security.admins',
        'alerts.target',
        'ha.policy',
      ]),
    );
    expect(plan.cluster.find((s) => s.id === 'cluster.join')?.script).toBe('strataprox-cluster.sh');
    expect(plan.cluster.find((s) => s.id === 'cluster.verify')?.kind).toBe('check');
    expect(plan.operate.find((s) => s.id === 'security.2fa')?.kind).toBe('hand');
    const single = sample('ceph-3-node');
    single.cluster.deployment = 'standalone';
    single.storage.primary = 'zfs-replication';
    const alone = buildDeploymentPlan(single, planNetwork(single)).clusterScript;
    expect(alone.filename).toBe('strataprox-storage.sh');
    expect(alone.code).not.toContain('pvecm create');
    expect(alone.covers).toContain('security.admins');
  });
});

describe('cluster script in the app', SCRIPT_TEST, () => {
  it('leaves joining to the app, and names serial numbers before it erases', () => {
    const config = sample('zfs-3-node');
    Object.assign(config.storage.zfs, { place: 'own', media: 'nvme', disksPerNode: 2 });
    box = clusterSandbox(script(config));
    const first = box.inApp([]);
    expect(first.code).toBe(0);
    expect(first.out).toContain('Not in the cluster yet: pve2 pve3. Let them join in the');
    expect(box.log().some((l) => l.includes('pvecm add'))).toBe(false);
    box.join('pve2', 'pve3');
    const r = box.inApp(Array.from({ length: 30 }, () => 'y'));
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Create the ZFS pool on pve2 from \/dev\/nvme0n1 \(S20\)/);
    expect(box.log().filter((l) => l.includes('zpool create'))).toHaveLength(3);
  });

  it('asks for the password of the backup server itself and never shows it', () => {
    box = clusterSandbox(script(silent(sample('ceph-3-node'))));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    // The SDN, then a list of disks for each server: “y” is none of them.
    const yes = Array.from({ length: 4 }, () => 'y');
    const r = box.inApp([...yes, '10.10.10.50', 'AA:BB', 's3cr*t', ...yes]);
    expect(box.log()).toContainEqual(
      expect.stringMatching(/pvesm add pbs pbs1 .*--password s3cr\*t /),
    );
    expect(r.out).toContain('--password *** ');
    expect(r.out).not.toContain('s3cr*t');
    expect(box.log()).toContain('pve3: pveceph install --version tentacle --repository enterprise');
  });

  it('does not count the keys of StrataProx as those of an administrator', () => {
    const config = sample('ceph-3-node');
    config.security.sshKeysOnly = true;
    box = clusterSandbox(script(config));
    box.run(['--apply']);
    box.join('pve2', 'pve3');
    box.put(
      'root/.ssh/authorized_keys',
      'ssh-rsa A root@pve2\nrestrict ssh-ed25519 B strataprox-deploy\nssh-rsa C strataprox-join\n',
    );
    expect(box.run([]).out).toContain('No key of an administrator is stored yet');
  });
});

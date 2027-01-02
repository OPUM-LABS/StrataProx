// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, SecurityConfig } from '../model/schema.ts';
import type { MESSAGES } from '../i18n/messages.ts';

/**
 * The optional security settings as commands. Each line stands on its own and names no
 * server, so the Change page can run it on an added server, or run only what changed.
 */
type CT = (typeof MESSAGES)['en']['engine']['checklist'];
type T = Omit<CT['security.ssh'], 'detail'> &
  Omit<CT['security.syslog'], 'detail'> &
  CT['security.certificate'];

// Read before sshd_config itself, and sshd takes the first value it finds.
export const SSHD_FILE = '/etc/ssh/sshd_config.d/10-strataprox.conf';
export const RSYSLOG_FILE = '/etc/rsyslog.d/90-strataprox.conf';
export const JOURNALD_FILE = '/etc/systemd/journald.conf.d/strataprox.conf';
export const SSHD_CONF =
  'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password';
export const JOURNALD_CONF = '[Journal]\nForwardToSyslog=yes';
export const rsyslogConf = (server: string) =>
  `*.* action(type="omfwd" target="${server}" port="514" protocol="tcp" queue.type="LinkedList" queue.filename="strataprox" queue.saveOnShutdown="on" action.resumeRetryCount="-1")`;
const pf = (text: string) => `printf '${text.replace(/\n/g, '\\n')}\\n'`;

/** ID of the DNS plugin that proves the domain to the certificate authority. */
export const ACME_PLUGIN = 'dns1';

/** Domains no public certificate authority can check. */
export function isPrivateDomain(domain: string): boolean {
  const d = domain.toLowerCase();
  return (
    !d.includes('.') ||
    /(^|\.)(home\.arpa|local|localdomain|lan|internal|intern|intranet|private|corp|home|test|example|invalid|localhost)$/.test(
      d,
    )
  );
}

/** Networks of more than 65,536 addresses that may reach the GUI and SSH. */
export function wideSources(security: SecurityConfig): string[] {
  return security.adminSources.filter((s) => s.includes('/') && Number(s.split('/')[1]) < 16);
}

export const sshLines = (t: Pick<T, 'apply' | 'check'>): string[] => [
  `${pf(SSHD_CONF)} > ${SSHD_FILE} && sshd -t && systemctl reload ssh   ${t.apply}`,
  `sshd -T | grep -E '^(passwordauthentication|permitrootlogin) '   ${t.check}`,
];

export const syslogLines = (
  server: string,
  t: Pick<T, 'journal' | 'forward' | 'test'>,
): string[] => [
  'apt install -y rsyslog',
  `mkdir -p /etc/systemd/journald.conf.d && ${pf(JOURNALD_CONF)} > ${JOURNALD_FILE} && systemctl restart systemd-journald   ${t.journal}`,
  `${pf(rsyslogConf(server))} > ${RSYSLOG_FILE} && rsyslogd -N1 && systemctl restart rsyslog   ${t.forward}`,
  `logger "StrataProx test from $(hostname)"   ${t.test}`,
];

export const certificateLines = (
  kind: SecurityConfig['certificate'],
  t: Pick<T, 'order' | 'upload'>,
): string[] =>
  kind === 'acme'
    ? [
        `pvenode config set --acmedomain0 "$(hostname -f),plugin=${ACME_PLUGIN}" && pvenode acme cert order   ${t.order}`,
      ]
    : kind === 'custom'
      ? [
          `pvenode cert set "/root/$(hostname -f).pem" "/root/$(hostname -f).key" --force 1 --restart 1   ${t.upload}`,
        ]
      : [];

/** What one server needs; for a server that joins a hardened cluster or comes back new. */
export function serverHardening(security: SecurityConfig, t: T): string[] {
  return [
    ...(security.sshKeysOnly ? sshLines(t) : []),
    ...(security.syslogServer ? syslogLines(security.syslogServer, t) : []),
    ...certificateLines(security.certificate, t),
  ];
}

/** `--encrypted 1` for a new OSD, when the plan encrypts them. */
export const osdFlags = (c: ProjectConfig) => (c.security.osdEncryption ? ' --encrypted 1' : '');

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { shortHash } from '../lib/shortHash.ts';
import {
  MAX_MORE_MAILS,
  type NotificationsConfig,
  type ProjectConfig,
  type Told,
} from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';

/**
 * Proxmox VE notifications (PLAN.md v1.7 item 6): a target for each way and two matchers, as
 * entries to add to /etc/pve/notifications.cfg; passwords and tokens go to the root-only
 * /etc/pve/priv/notifications.cfg and are written as placeholders. A webhook's body is
 * entered in the GUI, so only its matchers are written.
 */

export const NOTIFY_TARGET = 'strataprox';
export const NOTIFY_CFG = '/etc/pve/notifications.cfg';
export const NOTIFY_PRIV = '/etc/pve/priv/notifications.cfg';

export interface NotificationFiles {
  /** Entries for notifications.cfg. */
  cfg: string;
  /** Those of them that say what is sent where. */
  matchers: string;
  /** Entries for priv/notifications.cfg, or null when nothing secret is needed there. */
  priv: string | null;
}

const entry = (head: string, lines: string[]) =>
  [head, ...lines.map((l) => `\t${l}`)].join('\n') + '\n';

/** Where Ceph mails its health to, or a placeholder. */
export function alertAddress(config: ProjectConfig): string {
  return failureMail(config)?.to[0] ?? '<ALERT-ADDRESS>';
}

/** The mail server, or a placeholder. */
export const mailServer = (config: ProjectConfig): string =>
  config.notifications.smtpServer || '<SMTP-SERVER>';

const sender = (config: ProjectConfig) => ({
  from: `pve@${config.network.addressing.domain}`,
  author: `Proxmox VE ${config.cluster.deployment === 'cluster' ? config.cluster.clusterName : 'pve'}`,
});

export type NotifyChannel = Exclude<NotificationsConfig['channel'], 'none'>;
export const NOTIFY_CHANNELS = ['smtp', 'gotify', 'webhook'] as const;

/** Every way somebody is told, the first one leading; empty = only the default mail to root. */
export function channelsOf({
  notifications: n,
}: Pick<ProjectConfig, 'notifications'>): NotifyChannel[] {
  return n.channel === 'none' ? [] : [...new Set([n.channel, ...(n.more ?? [])])];
}

/**
 * Who hears of a failure, as a sum: it tells whether the servers and the design say the same, and
 * holds no address. '' = nobody; null = it cannot be told, such as a user of Proxmox VE.
 */
export function hearersSum({
  channels,
  mailto,
  gotifyUrl,
  users = [],
}: Pick<NotificationsRead, 'channels' | 'mailto' | 'gotifyUrl'> & { users?: readonly string[] }):
  string | null {
  // prettier-ignore
  if (channels.includes('smtp') && (users.length > 0 || mailto.length === 0)) return null;
  const to = channels.map((c) => (c === 'smtp' ? `smtp ${mailto.map((m) => m.toLowerCase()).sort().join(',')}` : c === 'gotify' ? `gotify ${gotifyUrl.replace(/\/+$/, '')}` : c)); // prettier-ignore
  return to.length === 0 ? '' : shortHash(to.sort().join('|'));
}
/** The same of the design. */
export const plannedHearers = (config: Pick<ProjectConfig, 'notifications'>): string | null =>
  hearersSum({
    channels: channelsOf(config),
    mailto: [config.notifications.mailto, ...(config.notifications.mailtoMore ?? [])].filter(
      Boolean,
    ),
    gotifyUrl: config.notifications.gotifyUrl,
  });

/** With exactly these ways; the leading one stays as long as it is among them. */
export function withChannels(
  n: NotificationsConfig,
  channels: readonly NotifyChannel[],
): NotificationsConfig {
  const next = { ...n };
  delete next.more;
  const lead = channels.find((c) => c === n.channel) ?? channels[0];
  const more = channels.filter((c) => c !== lead);
  return { ...next, channel: lead ?? 'none', ...(more.length > 0 ? { more } : {}) };
}

/** What the target of a way is called: the leading one has the plain name. */
export const targetName = (config: ProjectConfig, channel: NotifyChannel): string =>
  channel === config.notifications.channel ? NOTIFY_TARGET : `${NOTIFY_TARGET}-${channel}`;

export interface Target {
  kind: NotifyChannel;
  /** In Proxmox VE. */
  name: string;
  /** Recipients of a mail; empty = nobody was entered yet. */
  to: string[];
  told: Told;
  /** Its place among the further mails; missing = the one target of its kind. */
  mail?: number;
}
export const hearsFailures = (t: Pick<Target, 'told'>): boolean => t.told !== 'updates';
export const hearsUpdates = (t: Pick<Target, 'told'>): boolean => t.told !== 'failures';

/** Everybody who is told, the leading one first, each with what it hears about. */
export function targetsOf(config: Pick<ProjectConfig, 'notifications'>): Target[] {
  const n = config.notifications;
  const usual: Told = n.updates ? 'both' : 'failures';
  const channels = channelsOf(config).map((kind): Target => ({
    kind,
    name: kind === n.channel ? NOTIFY_TARGET : `${NOTIFY_TARGET}-${kind}`,
    to: kind === 'smtp' ? [n.mailto, ...(n.mailtoMore ?? [])].filter(Boolean) : [],
    told: n.told?.[kind] ?? usual,
  }));
  const mails = channels.some((t) => t.kind === 'smtp') ? (n.mails ?? []) : [];
  return [
    ...channels,
    ...mails.map((m, mail): Target => ({
      ...{ kind: 'smtp', name: `${NOTIFY_TARGET}-mail-${mail + 2}`, to: m.to, told: m.told, mail },
    })),
  ];
}

/** The mail that hears about failures; Ceph's own warnings go there, too. */
export const failureMail = (config: Pick<ProjectConfig, 'notifications'>): Target | undefined =>
  targetsOf(config).find((t) => t.kind === 'smtp' && hearsFailures(t));

/** The settings that say exactly this; what is the same for everybody is said once. */
export function withTargets(
  n: NotificationsConfig,
  targets: readonly Target[],
): NotificationsConfig {
  const main = targets.filter((t) => t.mail === undefined);
  const mails = targets.filter((t) => t.mail !== undefined);
  // Without the first mail, the next one takes its place.
  if (mails.length > 0 && !main.some((t) => t.kind === 'smtp')) {
    const { to, told } = mails.shift()!;
    main.push({ kind: 'smtp', name: '', to, told });
  }
  const next = withChannels(n, main.map((t) => t.kind)); // prettier-ignore
  for (const k of ['told', 'mailtoMore', 'mails'] as const) delete next[k];
  const smtp = main.find((t) => t.kind === 'smtp');
  if (smtp) {
    const [first = '', ...more] = smtp.to;
    next.mailto = first;
    if (more.length > 0) next.mailtoMore = more;
  }
  if (main.length > 0) {
    const all = [...main, ...mails];
    next.updates = all.some(hearsUpdates);
    const usual: Told = next.updates ? 'both' : 'failures';
    const told = Object.fromEntries(
      main.flatMap((t) => (t.told === usual ? [] : [[t.kind, t.told]])),
    );
    if (Object.keys(told).length > 0) next.told = told;
  }
  if (mails.length > 0) next.mails = mails.map(({ to, told }) => ({ to, told }));
  return next;
}

/** Of a kind that can be added now: a mail to other people, or a way that is not used yet. */
export function canAddTarget(n: NotificationsConfig, kind: NotifyChannel): boolean {
  const there = channelsOf({ notifications: n }).includes(kind);
  return !there || (kind === 'smtp' && (n.mails?.length ?? 0) < MAX_MORE_MAILS);
}
export function withNewTarget(n: NotificationsConfig, kind: NotifyChannel): NotificationsConfig {
  if (!canAddTarget(n, kind)) return n;
  const all = targetsOf({ notifications: n });
  const second = kind === 'smtp' && all.some((t) => t.kind === 'smtp');
  const mail = second ? { mail: n.mails?.length ?? 0 } : {};
  return withTargets(n, [...all, { kind, name: '', to: [], told: 'both', ...mail }]);
}
export const withoutTarget = (n: NotificationsConfig, name: string): NotificationsConfig =>
  withTargets(n, targetsOf({ notifications: n }).filter((t) => t.name !== name)); // prettier-ignore
export const withTarget = (
  n: NotificationsConfig,
  name: string,
  patch: Partial<Pick<Target, 'to' | 'told'>>,
): NotificationsConfig =>
  withTargets(
    n,
    targetsOf({ notifications: n }).map((t) => (t.name === name ? { ...t, ...patch } : t)),
  );

/** Port and encryption of the mail server; without encryption no password goes over the line. */
export const MAIL_PORT = { starttls: '587', tls: '465', insecure: '25' } as const;
export const mailMode = (n: NotificationsConfig): keyof typeof MAIL_PORT => n.smtpMode ?? 'starttls'; // prettier-ignore
export const mailLogin = (n: NotificationsConfig): boolean => mailMode(n) !== 'insecure';

/** Targets that are no longer planned, as `smtp/strataprox`; the others go on being told. */
export function goneTargets(before: ProjectConfig, after: ProjectConfig): string[] {
  const of = (c: ProjectConfig) => targetsOf(c).map((t) => `${t.kind}/${t.name}`);
  const now = of(after);
  return of(before).filter((x) => !now.includes(x));
}

/** The rules, with who hears about them; without anybody there is none. */
export function matchersOf(
  config: Pick<ProjectConfig, 'notifications'>,
): { rule: 'errors' | 'system' | 'updates'; targets: Target[] }[] {
  // prettier-ignore
  const all = targetsOf(config);
  const failures = all.filter(hearsFailures);
  return [
    { rule: 'errors' as const, targets: failures },
    { rule: 'system' as const, targets: failures },
    { rule: 'updates' as const, targets: all.filter(hearsUpdates) },
  ].filter((r) => r.targets.length > 0);
}

/**
 * What `pvesh create` needs for the target, apart from the login. Proxmox then writes the secret
 * into its own file, and refuses a Gotify server without its token.
 */
export function targetOptions(
  config: ProjectConfig,
  locale: Locale,
  channel: NotifyChannel,
): Record<string, string> {
  const comment = MESSAGES[locale].engine.checklist['alerts.target'].targetComment;
  const { from, author } = sender(config);
  const mode = mailMode(config.notifications);
  return channel === 'smtp'
    ? { port: MAIL_PORT[mode], mode, 'from-address': from, author, comment }
    : { comment };
}

export function renderNotifications(
  config: ProjectConfig,
  locale: Locale = 'en',
): NotificationFiles | null {
  const t = MESSAGES[locale].engine.checklist['alerts.target'];
  const all = targetsOf(config);
  if (all.length === 0) return null;
  const { from, author } = sender(config);
  const mode = mailMode(config.notifications);
  const login = mailLogin(config.notifications);

  // The address of a webhook is entered in Proxmox VE itself, so it has no entry here.
  const targets = all.flatMap(({ kind, name, to }) =>
    kind === 'smtp'
      ? entry(`smtp: ${name}`, [
          `comment ${t.targetComment}`,
          `server ${mailServer(config)}`,
          `port ${MAIL_PORT[mode]}`,
          `mode ${mode}`,
          ...(login ? ['username <SMTP-USER>'] : []),
          `from-address ${from}`,
          ...(to.length > 0 ? to : ['<ALERT-ADDRESS>']).map((x) => `mailto ${x}`),
          `author ${author}`,
        ])
      : kind === 'gotify'
        ? entry(`gotify: ${name}`, [
            `comment ${t.targetComment}`,
            `server ${config.notifications.gotifyUrl || '<GOTIFY-URL>'}`,
          ])
        : [],
  );
  const says = {
    errors: [
      `comment ${t.errorsComment}`,
      'match-field exact:type=vzdump,fencing,replication',
      'match-severity error',
      'mode all',
    ],
    // A dying disk (smartd) and a pool with errors (ZED) come as mails to root, without a severity.
    system: [`comment ${t.systemComment}`, 'match-field exact:type=system-mail'],
    updates: [`comment ${t.updatesComment}`, 'match-field exact:type=package-updates'],
  };
  const matchers = matchersOf(config).map(({ rule, targets: to }) =>
    entry(`matcher: ${NOTIFY_TARGET}-${rule}`, [
      ...says[rule],
      ...to.map((x) => `target ${x.name}`),
    ]),
  );
  const priv = all.flatMap(({ kind, name }) =>
    kind === 'smtp'
      ? login
        ? entry(`smtp: ${name}`, ['password <SMTP-PASSWORD>'])
        : []
      : kind === 'gotify'
        ? entry(`gotify: ${name}`, ['token <GOTIFY-TOKEN>'])
        : [],
  );
  return {
    cfg: [...targets, ...matchers].join('\n'),
    matchers: matchers.join('\n'),
    priv: priv.length > 0 ? priv.join('\n') : null,
  };
}

// ---------------------------------------------------------------------------
// What a running cluster has (the collector's lines of notifications.cfg)
// ---------------------------------------------------------------------------

interface Entry {
  kind: string;
  name: string;
  /** A property can be there more than once. */
  props: Record<string, string[]>;
}

export interface NotificationsRead {
  /** One of each kind that some rule sends to, the first one if there are more. */
  channels: NotifyChannel[];
  /** Recipients of the mail; addresses only. */
  mailto: string[];
  /** Users of Proxmox VE who get the mail, whose address is kept there. */
  users: string[];
  smtpServer: string;
  gotifyUrl: string;
  /** Pending updates are told to one of them. */
  updates: boolean;
  /** Failed backups are told to one of them. */
  failures: boolean;
  /** Targets the design has no place for: a second one of a kind, or one no rule sends to. */
  others: { kind: string; name: string; why: 'second' | 'unused' }[];
  /** Mail by the servers themselves, to somebody else than root. */
  sendmail: string[];
}

function entries(text: string): Entry[] {
  const out: Entry[] = [];
  for (const line of text.split('\n')) {
    const head = /^([a-z]+):\s*(\S+)\s*$/.exec(line);
    const prop = /^\s+([\w-]+)(?:\s+(.*?))?\s*$/.exec(line);
    if (head) out.push({ kind: head[1]!, name: head[2]!, props: {} });
    else if (prop && out.length > 0) (out.at(-1)!.props[prop[1]!] ??= []).push(prop[2] ?? '1');
  }
  return out;
}
const enabled = (e: Entry) => !['1', 'true'].includes(e.props.disable?.[0] ?? '');

/** Whether a rule passes on a message of this type and severity. */
function passes({ props }: Entry, type: string, severity: string): boolean {
  const rules = [
    ...(props['match-field'] ?? []).map((rule) => {
      const [, how, field, value = ''] = /^(exact|regex):([^=]+)=(.*)$/.exec(rule) ?? [];
      // Another field, such as the host name, holds for some of the messages.
      if (field !== 'type') return true;
      if (how === 'exact') return value.split(',').includes(type);
      try {
        return new RegExp(value).test(type);
      } catch {
        return true;
      }
    }),
    ...(props['match-severity'] ?? []).map((list) => list.split(',').includes(severity)),
  ];
  const any = props.mode?.[0] === 'any';
  const hit = rules.length === 0 || (any ? rules.some(Boolean) : rules.every(Boolean));
  return props['invert-match']?.[0] === '1' ? !hit : hit;
}

export function readNotifications(text: string): NotificationsRead {
  const all = entries(text);
  // Built in, as long as nobody changed them.
  if (!all.some((e) => e.kind === 'matcher' && e.name === 'default-matcher'))
    all.push({ kind: 'matcher', name: 'default-matcher', props: { target: ['mail-to-root'] } });
  const rules = all.filter((e) => e.kind === 'matcher' && enabled(e));
  const told = (name: string) => rules.filter((r) => r.props.target?.includes(name));

  const chosen = new Map<NotifyChannel, Entry>();
  const others: NotificationsRead['others'] = [];
  const targets = all.filter((e) => e.kind !== 'matcher' && enabled(e));
  for (const e of targets) {
    const kind = NOTIFY_CHANNELS.find((c) => c === e.kind);
    if (!kind) continue;
    const why = told(e.name).length === 0 ? 'unused' : chosen.has(kind) ? 'second' : null;
    if (why) others.push({ kind, name: e.name, why });
    else chosen.set(kind, e);
  }
  const reach = (type: string, severity: string) =>
    [...chosen.values()].some((e) => told(e.name).some((r) => passes(r, type, severity)));
  const list = (e: Entry | undefined, key: string) =>
    (e?.props[key] ?? []).flatMap((v) => v.split(/[,;\s]+/)).filter(Boolean);
  const smtp = chosen.get('smtp');
  return {
    channels: NOTIFY_CHANNELS.filter((c) => chosen.has(c)),
    mailto: list(smtp, 'mailto'),
    users: list(smtp, 'mailto-user'),
    smtpServer: smtp?.props.server?.[0] ?? '',
    gotifyUrl: (chosen.get('gotify')?.props.server?.[0] ?? '').replace(/\/+$/, ''),
    updates: reach('package-updates', 'info'),
    failures: reach('vzdump', 'error'),
    others,
    sendmail: targets
      .filter((e) => e.kind === 'sendmail' && told(e.name).length > 0)
      .flatMap((e) => list(e, 'mailto')),
  };
}

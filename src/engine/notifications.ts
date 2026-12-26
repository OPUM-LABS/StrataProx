import type { NotificationsConfig, ProjectConfig } from '../model/schema.ts';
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

/** Mail recipients, or a placeholder. */
export function alertAddress(config: ProjectConfig): string {
  return config.notifications.mailto || '<ALERT-ADDRESS>';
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

/** Targets that are no longer planned, as `smtp/strataprox`; the others go on being told. */
export function goneTargets(before: ProjectConfig, after: ProjectConfig): string[] {
  const of = (c: ProjectConfig) => channelsOf(c).map((x) => `${x}/${targetName(c, x)}`);
  const now = of(after);
  return of(before).filter((x) => !now.includes(x));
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
  return channel === 'smtp'
    ? { port: '587', mode: 'starttls', 'from-address': from, author, comment }
    : { comment };
}

export function renderNotifications(
  config: ProjectConfig,
  locale: Locale = 'en',
): NotificationFiles | null {
  const t = MESSAGES[locale].engine.checklist['alerts.target'];
  const { updates } = config.notifications;
  const channels = channelsOf(config);
  if (channels.length === 0) return null;
  const { from, author } = sender(config);
  const name = (channel: NotifyChannel) => targetName(config, channel);

  // The address of a webhook is entered in Proxmox VE itself, so it has no entry here.
  const targets = channels.flatMap((channel) =>
    channel === 'smtp'
      ? entry(`smtp: ${name(channel)}`, [
          `comment ${t.targetComment}`,
          `server ${mailServer(config)}`,
          'port 587',
          'mode starttls',
          'username <SMTP-USER>',
          `from-address ${from}`,
          `mailto ${alertAddress(config)}`,
          `author ${author}`,
        ])
      : channel === 'gotify'
        ? entry(`gotify: ${name(channel)}`, [
            `comment ${t.targetComment}`,
            `server ${config.notifications.gotifyUrl || '<GOTIFY-URL>'}`,
          ])
        : [],
  );
  const to = channels.map((channel) => `target ${name(channel)}`);
  const matchers = [
    entry(`matcher: ${NOTIFY_TARGET}-errors`, [
      `comment ${t.errorsComment}`,
      'match-field exact:type=vzdump,fencing,replication',
      'match-severity error',
      'mode all',
      ...to,
    ]),
    // A dying disk (smartd) and a pool with errors (ZED) come as mails to root, without a severity.
    entry(`matcher: ${NOTIFY_TARGET}-system`, [
      `comment ${t.systemComment}`,
      'match-field exact:type=system-mail',
      ...to,
    ]),
    ...(updates
      ? [
          entry(`matcher: ${NOTIFY_TARGET}-updates`, [
            `comment ${t.updatesComment}`,
            'match-field exact:type=package-updates',
            ...to,
          ]),
        ]
      : []),
  ];
  const priv = channels.flatMap((channel) =>
    channel === 'smtp'
      ? entry(`smtp: ${name(channel)}`, ['password <SMTP-PASSWORD>'])
      : channel === 'gotify'
        ? entry(`gotify: ${name(channel)}`, ['token <GOTIFY-TOKEN>'])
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

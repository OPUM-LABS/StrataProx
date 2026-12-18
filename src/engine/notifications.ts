import type { ProjectConfig } from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';

/**
 * Proxmox VE notifications (PLAN.md v1.7 item 6): one target and two matchers, as entries
 * to add to /etc/pve/notifications.cfg; passwords and tokens go to the root-only
 * /etc/pve/priv/notifications.cfg and are written as placeholders. A webhook's body is
 * entered in the GUI, so only its matchers are written.
 */

export const NOTIFY_TARGET = 'strataprox';
export const NOTIFY_CFG = '/etc/pve/notifications.cfg';
export const NOTIFY_PRIV = '/etc/pve/priv/notifications.cfg';

export interface NotificationFiles {
  /** Entries for notifications.cfg. */
  cfg: string;
  /** Entries for priv/notifications.cfg, or null when nothing secret is needed there. */
  priv: string | null;
}

const entry = (head: string, lines: string[]) =>
  [head, ...lines.map((l) => `\t${l}`)].join('\n') + '\n';

/** Mail recipients, or a placeholder. */
export function alertAddress(config: ProjectConfig): string {
  return config.notifications.mailto || '<ALERT-ADDRESS>';
}

export function renderNotifications(
  config: ProjectConfig,
  locale: Locale = 'en',
): NotificationFiles | null {
  const t = MESSAGES[locale].engine.checklist['alerts.target'];
  const { channel, updates } = config.notifications;
  if (channel === 'none') return null;
  const domain = config.network.addressing.domain;
  const name = config.cluster.deployment === 'cluster' ? config.cluster.clusterName : 'pve';

  const target =
    channel === 'smtp'
      ? entry(`smtp: ${NOTIFY_TARGET}`, [
          `comment ${t.targetComment}`,
          'server <SMTP-SERVER>',
          'port 587',
          'mode starttls',
          'username <SMTP-USER>',
          `from-address pve@${domain}`,
          `mailto ${alertAddress(config)}`,
          `author Proxmox VE ${name}`,
        ])
      : channel === 'gotify'
        ? entry(`gotify: ${NOTIFY_TARGET}`, [`comment ${t.targetComment}`, 'server <GOTIFY-URL>'])
        : null;
  const matchers = [
    entry(`matcher: ${NOTIFY_TARGET}-errors`, [
      `comment ${t.errorsComment}`,
      'match-field exact:type=vzdump,fencing,replication',
      'match-severity error',
      'mode all',
      `target ${NOTIFY_TARGET}`,
    ]),
    ...(updates
      ? [
          entry(`matcher: ${NOTIFY_TARGET}-updates`, [
            `comment ${t.updatesComment}`,
            'match-field exact:type=package-updates',
            `target ${NOTIFY_TARGET}`,
          ]),
        ]
      : []),
  ];
  const priv =
    channel === 'smtp'
      ? entry(`smtp: ${NOTIFY_TARGET}`, ['password <SMTP-PASSWORD>'])
      : channel === 'gotify'
        ? entry(`gotify: ${NOTIFY_TARGET}`, ['token <GOTIFY-TOKEN>'])
        : null;
  return { cfg: [...(target ? [target] : []), ...matchers].join('\n'), priv };
}

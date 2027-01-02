// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { NOTIFY_TARGET, goneTargets, matchersOf, targetsOf, type Target } from './notifications.ts';
import { mailLogin, mailServer, targetOptions } from './notifications.ts';

/**
 * Notifications of a cluster that runs: its entries are changed one by one. Added to the files
 * once more, they would be there twice. Pure.
 */

const PATH = '/cluster/notifications';
const word = (v: string) => (/^[\w@.:/+-]+$/.test(v) ? v : `'${v.replaceAll("'", "'\\''")}'`);

type Options = Record<string, readonly string[]>;
function optionsOf(config: ProjectConfig, { kind, to }: Target, locale: Locale): Options {
  if (kind === 'webhook') return {};
  const rest = Object.fromEntries(
    Object.entries(targetOptions(config, locale, kind)).map(([k, v]) => [k, [v]]),
  );
  return kind === 'gotify'
    ? { server: [config.notifications.gotifyUrl || '<GOTIFY-URL>'], ...rest }
    : {
        server: [mailServer(config)],
        mailto: to.length > 0 ? to : ['<ALERT-ADDRESS>'],
        ...(mailLogin(config.notifications)
          ? { username: ['<SMTP-USER>'], password: ['<SMTP-PASSWORD>'] }
          : {}),
        ...rest,
      };
}
const written = (o: Options) =>
  Object.entries(o)
    .flatMap(([k, list]) => list.map((v) => ` --${k} ${/^</.test(v) ? v : word(v)}`))
    .join('');

/** The matchers name exactly these targets; the one for mails to root may be missing. */
const ruleLine = (rule: string, targets: readonly Target[]) => {
  const at = `${PATH}/matchers/${NOTIFY_TARGET}-${rule}`;
  const set = `pvesh set ${at}${targets.map((t) => ` --target ${t.name}`).join('')}`;
  return rule === 'system' ? `! pvesh get ${at} >/dev/null 2>&1 || ${set}` : set;
};
const ruleGone = (rule: string) => {
  const at = `${PATH}/matchers/${NOTIFY_TARGET}-${rule}`;
  const del = `pvesh delete ${at}`;
  return rule === 'system' ? `! pvesh get ${at} >/dev/null 2>&1 || ${del}` : del;
};

/** The rules of the target instead of those from before; first of all, as they name targets. */
export function changedRules(before: ProjectConfig, target: ProjectConfig): string[] {
  const now = matchersOf(target);
  return matchersOf(before).map(({ rule }) => {
    const to = now.find((r) => r.rule === rule)?.targets;
    return to ? ruleLine(rule, to) : ruleGone(rule);
  });
}

const MATCH: Record<string, string> = {
  errors: '--match-field exact:type=vzdump,fencing,replication --match-severity error --mode all',
  system: '--match-field exact:type=system-mail',
  updates: '--match-field exact:type=package-updates',
};

/** What to run; null = one name stands for another kind now, so the files show it whole. */
export function changedNotifications(
  before: ProjectConfig,
  target: ProjectConfig,
  locale: Locale,
): string[] | null {
  const t = MESSAGES[locale].engine.checklist['alerts.target'];
  const [was, is] = [targetsOf(before), targetsOf(target)];
  if (was.length === 0 || is.length === 0) return null;
  if (is.some((x) => was.some((y) => y.name === x.name && y.kind !== x.kind))) return null;
  const ends = is.flatMap((x) => {
    const old = was.find((y) => y.name === x.name);
    if (x.kind === 'webhook')
      return old ? [] : [`# ${t.webhookName(x.name)} ${t.webhookGui.join(' ')}`];
    const at = `${PATH}/endpoints/${x.kind}`;
    const now = optionsOf(target, x, locale);
    if (!old)
      return [
        `pvesh create ${at} --name ${x.name}${written(now)}${x.kind === 'gotify' ? ' --token <GOTIFY-TOKEN>' : ''}`,
      ];
    const then = optionsOf(before, old, locale);
    const other = Object.fromEntries(
      Object.entries(now).filter(
        ([k, v]) =>
          v.join('\n') !== (then[k] ?? []).join('\n') &&
          // What nobody entered stays as it is there.
          !(k in then && v[0]!.startsWith('<')),
      ),
    );
    const off = Object.keys(then).filter((k) => !(k in now));
    return Object.keys(other).length + off.length > 0
      ? [`pvesh set ${at}/${x.name}${written(other)}${off.map((k) => ` --delete ${k}`).join('')}`]
      : [];
  });
  const [then, now] = [matchersOf(before), matchersOf(target)];
  const names = (list: readonly Target[]) => list.map((x) => x.name).join();
  const rules = [
    ...now.flatMap(({ rule, targets }) => {
      const old = then.find((r) => r.rule === rule);
      if (old) return names(old.targets) === names(targets) ? [] : [ruleLine(rule, targets)];
      return [
        `pvesh create ${PATH}/matchers --name ${NOTIFY_TARGET}-${rule} ${MATCH[rule]}${targets.map((x) => ` --target ${x.name}`).join('')}`,
      ];
    }),
    ...then.flatMap(({ rule }) => (now.some((r) => r.rule === rule) ? [] : [ruleGone(rule)])),
  ];
  const tests = is
    .filter((x) => ends.some((l) => l.split(/[ /]/).includes(x.name)))
    .map((x) => `pvesh create ${PATH}/targets/${x.name}/test   ${t.testComment}`);
  return [...ends, ...rules, ...tests];
}

/**
 * For a cluster that others have set up: nobody has seen whether an entry is there, and changing one
 * that is not would do nothing. Each is made if it is missing; what is there gets the values that
 * were entered.
 */
export function ensuredNotifications(target: ProjectConfig, locale: Locale): string[] {
  const t = MESSAGES[locale].engine.checklist['alerts.target'];
  const is = targetsOf(target);
  const missing = (path: string) => `pvesh get ${path} >/dev/null 2>&1`;
  const ends = is.flatMap((x) => {
    if (x.kind === 'webhook') return [`# ${t.webhookName(x.name)} ${t.webhookGui.join(' ')}`];
    const at = `${PATH}/endpoints/${x.kind}`;
    const all = optionsOf(target, x, locale);
    const secret = x.kind === 'gotify' ? ' --token <GOTIFY-TOKEN>' : '';
    const entered = Object.fromEntries(
      Object.entries(all).filter(([, v]) => !v[0]!.startsWith('<')),
    );
    return [
      `${missing(`${at}/${x.name}`)} || pvesh create ${at} --name ${x.name}${written(all)}${secret}   ${t.ifMissing}`,
      `pvesh set ${at}/${x.name}${written(entered)}`,
    ];
  });
  const rules = matchersOf(target).flatMap(({ rule, targets }) => {
    const at = `${PATH}/matchers`;
    const name = `${NOTIFY_TARGET}-${rule}`;
    const to = targets.map((x) => ` --target ${x.name}`).join('');
    return [
      `${missing(`${at}/${name}`)} || pvesh create ${at} --name ${name} ${MATCH[rule]}${to}`,
      `pvesh set ${at}/${name}${to}`,
    ];
  });
  return [
    ...ends,
    ...rules,
    ...is.map((x) => `pvesh create ${PATH}/targets/${x.name}/test   ${t.testComment}`),
  ];
}

/** Targets nobody plans any more, once no rule names them. */
export const deletedTargets = (before: ProjectConfig, target: ProjectConfig): string[] =>
  goneTargets(before, target).map((x) => `pvesh delete ${PATH}/endpoints/${x}`);

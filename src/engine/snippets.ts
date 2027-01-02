// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { usesPbs, pbsStorageId } from '../model/backupTargets.ts';
import { pbsStore } from '../model/derive.ts';
import { mainStorageId } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

/**
 * Placeholders in commands somebody keeps: `{server-ip}` becomes the address in the plan of the
 * open project, `{?VM ID}` is asked for. Only the names below count, and never after a `$`: a
 * script has braces of its own, as in `${VAR}` or `awk '{print $1}'`. Pure.
 */

export const PLACEHOLDERS = [
  'server',
  'server-ip',
  'servers',
  'server-ips',
  'cluster',
  'domain',
  'gateway',
  'dns',
  'storage',
  'backup-server',
  'backup-storage',
  'backup-store',
  'today',
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
/** These are of one server, which somebody chooses. */
export const OF_ONE_SERVER: readonly Placeholder[] = ['server', 'server-ip'];

export type SnippetPart =
  | { kind: 'text'; text: string }
  | { kind: 'plan'; name: Placeholder }
  /** Asked for each time, by this name. */
  | { kind: 'ask'; name: string };

const isKnown = (name: string): name is Placeholder =>
  (PLACEHOLDERS as readonly string[]).includes(name);
const SPOT = /(?<!\$)\{(\?[^{}\n]{1,40}|[a-z][a-z-]{1,30})\}/g;

export function snippetParts(text: string): SnippetPart[] {
  const out: SnippetPart[] = [];
  let from = 0;
  for (const m of text.matchAll(SPOT)) {
    const name = m[1]!;
    const ask = name.startsWith('?') ? name.slice(1).trim() : null;
    if (ask === '' || (ask === null && !isKnown(name))) continue;
    if (m.index > from) out.push({ kind: 'text', text: text.slice(from, m.index) });
    out.push(ask === null ? { kind: 'plan', name: name as Placeholder } : { kind: 'ask', name: ask }); // prettier-ignore
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
  return out;
}
/** As it stands in the text. */
export const spotOf = (p: Exclude<SnippetPart, { kind: 'text' }>): string =>
  p.kind === 'ask' ? `{?${p.name}}` : `{${p.name}}`;

export const needsServer = (text: string): boolean =>
  snippetParts(text).some((p) => p.kind === 'plan' && OF_ONE_SERVER.includes(p.name));

/** What the plan says for each of them; '' = nothing. `node` = the chosen server. */
export function planValues(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  today: string,
): Record<Placeholder, string> {
  const nodes = allNodes(config);
  const one = nodes.find((n) => n.index === node) ?? nodes[0]!;
  const ip = (n: (typeof nodes)[number]) => roleIp(plan, 'management', n) ?? '';
  const { addressing } = config.network;
  const pbs = usesPbs(config);
  return {
    server: one.hostname,
    'server-ip': ip(one),
    servers: nodes.map((n) => n.hostname).join(' '),
    'server-ips': nodes.map(ip).filter(Boolean).join(' '),
    cluster: config.cluster.deployment === 'cluster' ? config.cluster.clusterName : '',
    domain: addressing.domain,
    gateway: addressing.gateway,
    dns: addressing.dnsServer,
    storage: mainStorageId(config),
    'backup-server': pbs ? config.backup.pbsAddress : '',
    'backup-storage': pbs ? pbsStorageId(config) : '',
    'backup-store': pbs ? pbsStore(config) : '',
    today,
  };
}

/** One thing somebody has to enter: asked for in the snippet, or missing in the plan. */
export type Wanted = Exclude<SnippetPart, { kind: 'text' }>;
export function wantedOf(text: string, values: Record<Placeholder, string>): Wanted[] {
  const seen = new Set<string>();
  return snippetParts(text).filter((p): p is Wanted => {
    if (p.kind === 'text' || (p.kind === 'plan' && values[p.name])) return false;
    const spot = spotOf(p);
    return !seen.has(spot) && !!seen.add(spot);
  });
}

export interface FilledPart {
  text: string;
  /** It was put in: from the plan, or by somebody. */
  filled?: true;
  /** Still to be entered; `text` is the placeholder. */
  open?: true;
}
/** The snippet with everything put in. `given` by the placeholder as it stands in the text. */
export const fillSnippet = (
  text: string,
  values: Record<Placeholder, string>,
  given: Readonly<Record<string, string>>,
): FilledPart[] =>
  snippetParts(text).map((p): FilledPart => {
    if (p.kind === 'text') return { text: p.text };
    const spot = spotOf(p);
    // In one line: what is pasted into a field must not begin a second command.
    const value = (p.kind === 'plan' && values[p.name]) || (given[spot] ?? '').replace(/[\r\n]+/g, ' ').trim(); // prettier-ignore
    return value ? { text: value, filled: true } : { text: spot, open: true };
  });
export const filledText = (parts: readonly FilledPart[]): string =>
  parts.map((p) => p.text).join('');

const SECRETS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  // `--password hunter2`, `PASS=…`; not a variable, a placeholder or a file.
  /(?:pass(?:word|wort|phrase|wd)?|secret|token|api[-_]?key)\s*[=:]\s*["']?(?![$"'{<\s]|\/)[^\s"']{4,}/i,
  /--(?:password|passwd|secret|token)[= ]["']?(?![$"'{<-]|\/)[^\s"']{4,}/i,
  /\bPVEAPIToken=\S+=[0-9a-f-]{20,}/i,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|xox[abp]-[\w-]{20,}|AKIA[0-9A-Z]{16})\b/,
  /\bhttps?:\/\/[^\s/:@]+:(?![$"'{<])[^\s/@]{3,}@/i,
];
/** Whether there seems to be a password or a key in it, which does not belong here. */
export const looksSecret = (text: string): boolean => SECRETS.some((r) => r.test(text));

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';

/**
 * Reads the output of a StrataProx script by the marks its lines start with: `== X ==` opens a
 * section, `=` is already right, `+` a change (`~` one a dry run would make), `>` a command it
 * runs, `!` a problem, `i` something to know. Two spaces add a detail to the line before, and a diff (`--- …`) the
 * change it shows. Whatever a command prints is left out; the full output keeps it.
 */

export type OutputMark = 'ok' | 'change' | 'command' | 'problem' | 'note' | 'text';

export interface OutputLine {
  mark: OutputMark;
  text: string;
  details: string[];
  /** The lines of a diff that shows the change. */
  diff?: string[];
}

export interface OutputSection {
  /** '' for what comes before the first section. */
  title: string;
  lines: OutputLine[];
  problems: number;
  changes: number;
  /** Something in it was refused or waits, which is no problem but not done either. */
  open: boolean;
}

const MARKS: Record<string, OutputMark> = {
  '=': 'ok',
  '+': 'change',
  '~': 'change',
  '>': 'command',
  '!': 'problem',
  i: 'note',
};

/** Problems a script reports; it may have gone on without what they are about. */
export const problemsIn = (output: string): number => (output.match(/^! /gm) ?? []).length;

/** Disks that were not to be used when the script asked: no problem, but not as planned either. */
export const leftOutIn = (output: string): number => {
  const says = new Set(Object.values(MESSAGES).map((m) => m.engine.clusterScript.msg.osdSkipped));
  return output.split('\n').filter((l) => says.has(l.trimEnd())).length;
};

/** Lines without a `!` that still say a part was left out. */
export const leftOutLines = (e: (typeof MESSAGES)['en']['engine']): string[] => [
  e.clusterScript.msg.osdSkipped,
  e.clusterScript.msg.pbsLater,
  e.script.msg.upgradeHint,
  e.script.msg.reloadLater,
  e.script.msg.subscription,
  e.script.msg.namesLater,
  e.script.msg.networkNeedsNames,
  e.clusterScript.msg.noPassword,
];

/** Is a line one of these messages, whatever stands for its `%s`? */
const oneOf = (messages: string[]): ((line: string) => boolean) => {
  const like = messages.map(
    (m) =>
    m.split('%s').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+'), // prettier-ignore
  );
  const any = new RegExp(`^(?:${like.join('|')})$`);
  return (line) => any.test(line);
};
/** Made once for each set of messages: every line of an output is looked at. */
const matcher = (messages: (e: (typeof MESSAGES)['en']['engine']) => string[]) => {
  let is: ((line: string) => boolean) | null = null;
  return (line: string) =>
    (is ??= oneOf(Object.values(MESSAGES).flatMap((m) => messages(m.engine))))(line);
};
export const isLeftOut = matcher(leftOutLines);
const saysLeftOut = (line: string): boolean => isLeftOut(line) || openIn(line).length > 0;

/** The cluster script says that the firewall is off; with a `!` it counts as a problem too. */
const firewallOff = matcher(({ clusterScript: { msg } }) => [
  msg.firewallAsks,
  msg.firewallNotOurs,
  msg.firewallStaysOff,
]);

/**
 * What a script names as refused or still waiting: the setup script in its last line, the cluster
 * script where it asks about the firewall. A dry run says it too, though nothing is to change.
 */
export type OpenPart = 'updates' | 'network' | 'restart' | 'firewall';

export function openIn(output: string): OpenPart[] {
  const found = new Set<OpenPart>();
  for (const { engine } of Object.values(MESSAGES)) {
    const { stillOpen, open } = engine.script.msg;
    const [before, after] = stillOpen.split('%s') as [string, string];
    for (const raw of output.split('\n')) {
      const line = raw.trimEnd();
      if (!line.startsWith(before) || !line.endsWith(after)) continue;
      const named = line.slice(before.length, line.length - after.length).split(', ');
      for (const [part, name] of Object.entries(open) as [OpenPart, string][])
        if (named.includes(name)) found.add(part);
    }
  }
  if (output.split('\n').some((l) => firewallOff(l.trimEnd()))) found.add('firewall');
  return [...found];
}

/** Did a dry run find every setting as planned? Something refused before may still be open. */
export function nothingIn(output: string): boolean {
  const says = new Set(
    Object.values(MESSAGES).flatMap(({ engine: { script } }) => [
      script.msg.nothingChanged,
      script.msg.settled,
    ]),
  );
  return output.split('\n').some((l) => says.has(l.trimEnd()));
}

/** What the cluster script misses on each server: its problems begin with the name of one. */
export function missingIn(output: string, hosts: readonly string[]): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  let last: string[] | null = null;
  for (const raw of output.split('\n')) {
    const line = raw.trimEnd();
    const host = hosts.find((h) => line.startsWith(`! ${h}: `));
    if (host) {
      last = found[host] ??= [];
      last.push(line.slice(host.length + 4));
    } else if (last && /^ {2}\S/.test(line)) last.push(`${last.pop()!} ${line.trim()}`);
    else last = null;
  }
  return found;
}

/** The disks of each server that somebody left out when the cluster script asked. */
export function disksLeftIn(output: string, hosts: readonly string[]): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const { engine } of Object.values(MESSAGES)) {
    const [before, between, after] = engine.clusterScript.msg.osdNotPicked.split('%s') as [
      string,
      string,
      string,
    ];
    for (const raw of output.split('\n')) {
      const line = raw.trimEnd();
      const host = hosts.find((h) => line.startsWith(`${before}${h}${between}`));
      if (host && line.endsWith(after))
        (found[host] ??= []).push(
          line.slice(before.length + host.length + between.length, line.length - after.length),
        );
    }
  }
  return found;
}

/**
 * Without what only somebody who runs the scripts by hand has to do: in the app the steps are
 * ticked by themselves. The scripts stay as they are, or every server would count as set up by
 * an older one.
 */
export const asRunByApp = (output: string): string =>
  Object.values(MESSAGES).reduce((text, { engine }) => {
    const { tick, modeDry, modeDryApp } = engine.script.msg;
    return joinsInApp(
      text.replaceAll(` ${tick}`, '').replaceAll(`${tick}\n`, '').replaceAll(modeDry, modeDryApp),
      engine.clusterScript.msg,
    );
  }, output);

/** A dry run lists the commands to join with; in the app there is a button at each server. */
function joinsInApp(
  text: string,
  {
    joinsMissing,
    joinsApp,
    joinCommand,
    runAgain,
  }: (typeof MESSAGES)['en']['engine']['clusterScript']['msg'],
): string {
  const [before, after] = joinsMissing.split('%s') as [string, string];
  const [on] = joinCommand.split('%s') as [string];
  let listing = false;
  return text
    .split('\n')
    .flatMap((line) => {
      if (line.startsWith(before) && line.includes(after)) {
        listing = true;
        return [joinsApp.replace('%s', line.slice(before.length, line.indexOf(after)))];
      }
      if (listing && line === runAgain) {
        listing = false;
        return [];
      }
      return listing && line.startsWith(on) ? [] : [line];
    })
    .join('\n');
}

export function summarizeOutput(text: string): OutputSection[] {
  const sections: OutputSection[] = [];
  let section: OutputSection | null = null;
  let last: OutputLine | null = null;
  let inCommand = false;
  let inDiff = false;
  let indent = 0;
  const open = (title: string) => {
    section = { title, lines: [], problems: 0, changes: 0, open: false };
    sections.push(section);
    last = null;
    inCommand = false;
    inDiff = false;
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '').trimEnd();
    if (line === '') continue;
    // Its lines start with + and - too, which are no marks there.
    // Scripts may indent it; its own lines keep that indent.
    if (/^ *--- \S/.test(line) && last) {
      inDiff = true;
      indent = line.length - line.trimStart().length;
      inCommand = false;
    }
    if (inDiff) {
      const own = raw.slice(indent);
      if (raw.startsWith(' '.repeat(indent)) && /^(--- |\+\+\+ |@@|[ +\-\\])/.test(own)) {
        ((last as OutputLine).diff ??= []).push(own.trimEnd());
        continue;
      }
      inDiff = false;
    }
    const title = /^== (.+) ==$/.exec(line);
    if (title) {
      open(title[1]!);
      continue;
    }
    if (section && saysLeftOut(line)) (section as OutputSection).open = true;
    const mark = MARKS[line[0]!];
    if (mark && line[1] === ' ') {
      if (!section) open('');
      last = { mark, text: line.slice(2), details: [] };
      section!.lines.push(last);
      if (mark === 'problem') section!.problems += 1;
      if (mark === 'change') section!.changes += 1;
      inCommand = mark === 'command';
      continue;
    }
    // What a command prints until the next mark.
    if (inCommand) continue;
    if (last && /^ {2}\S/.test(line)) {
      (last as OutputLine).details.push(line.trim());
      continue;
    }
    if (!section) open('');
    last = null;
    section!.lines.push({ mark: 'text', text: line.trim(), details: [] });
  }
  return sections;
}

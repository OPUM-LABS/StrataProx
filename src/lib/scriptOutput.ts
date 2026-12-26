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

/**
 * Without what only somebody who runs the scripts by hand has to do: in the app the steps are
 * ticked by themselves. The scripts stay as they are, or every server would count as set up by
 * an older one.
 */
export const asRunByApp = (output: string): string =>
  Object.values(MESSAGES)
    .map((m) => m.engine.script.msg.tick)
    .reduce((text, tick) => text.replaceAll(` ${tick}`, '').replaceAll(`${tick}\n`, ''), output);

export function summarizeOutput(text: string): OutputSection[] {
  const sections: OutputSection[] = [];
  let section: OutputSection | null = null;
  let last: OutputLine | null = null;
  let inCommand = false;
  let inDiff = false;
  let indent = 0;
  const open = (title: string) => {
    section = { title, lines: [], problems: 0, changes: 0 };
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

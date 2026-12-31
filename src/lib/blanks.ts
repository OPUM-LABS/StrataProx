/**
 * Names in commands that only the servers tell, such as `<NEW-DISK>`. Those of the design are filled
 * in from there, and secrets are typed on the server: only these are asked for here. Pure.
 */
export const BLANKS = ['CEPH-DISK', 'OLD-DISK', 'NEW-DISK', 'HEALTHY-DISK', 'OLD-PARTITION', 'ID', 'POOL-ID', 'POOL'] as const; // prettier-ignore
export type Blank = (typeof BLANKS)[number];

const COMMENT = /(\s{2,}#.*|^\s*#.*)$/;
const codeOf = (line: string) => line.replace(COMMENT, '');
const spot = (b: Blank) => `<${b}>`;

/** Those the commands need, in the order they come; what a comment says does not count. */
export function blanksIn(commands: string): Blank[] {
  const code = commands.split('\n').map(codeOf).join('\n');
  return BLANKS.filter((b) => code.includes(spot(b))).sort(
    (a, b) => code.indexOf(spot(a)) - code.indexOf(spot(b)),
  );
}

/**
 * As it may stand in a command; null = it would do something else there. The path every disk has is
 * in the command already.
 */
export function blankValue(text: string): string | null {
  const plain = text.trim().replace(/^\/dev\/disk\/by-id\//, '');
  return /^[\w][\w.:@+/-]*$|^\/dev\/[\w.:@+/-]+$/.test(plain) ? plain : null;
}

/** The commands with what was entered; the rest stays to be filled in. */
export const fillBlanks = (commands: string, given: Partial<Record<Blank, string>>): string =>
  commands
    .split('\n')
    .map((line) => {
      const code = codeOf(line);
      const done = blanksIn(code).reduce((s, b) => {
        const value = blankValue(given[b] ?? '');
        return value === null ? s : s.replaceAll(spot(b), value);
      }, code);
      return done + line.slice(code.length);
    })
    .join('\n');

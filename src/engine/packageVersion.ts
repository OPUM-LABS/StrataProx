// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Compares the versions of packages exactly as their package manager does. A wrong order here
 * would call a hole closed, so this follows the sources of dpkg and is tested against it. Pure.
 */

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
/** `~` comes before everything, also before the end; letters come before all other signs. */
const orderOf = (c: string | undefined): number => {
  if (c === undefined || isDigit(c)) return 0;
  if (c === '~') return -1;
  return /[A-Za-z]/.test(c) ? c.charCodeAt(0) : c.charCodeAt(0) + 256;
};

/** `verrevcmp` of dpkg: signs and numbers in turn. */
function compareParts(a: string, b: string): number {
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    while ((i < a.length && !isDigit(a[i])) || (j < b.length && !isDigit(b[j]))) {
      const d = orderOf(a[i]) - orderOf(b[j]);
      if (d !== 0) return d;
      i++;
      j++;
    }
    while (a[i] === '0') i++;
    while (b[j] === '0') j++;
    let first = 0;
    while (isDigit(a[i]) && isDigit(b[j])) {
      first ||= a.charCodeAt(i) - b.charCodeAt(j);
      i++;
      j++;
    }
    if (isDigit(a[i])) return 1;
    if (isDigit(b[j])) return -1;
    if (first !== 0) return first;
  }
  return 0;
}

/** `epoch:upstream-revision` */
function split(version: string): [number, string, string] {
  const colon = version.indexOf(':');
  const rest = version.slice(colon + 1);
  const dash = rest.lastIndexOf('-');
  return [
    colon < 0 ? 0 : Number(version.slice(0, colon)) || 0,
    dash < 0 ? rest : rest.slice(0, dash),
    dash < 0 ? '' : rest.slice(dash + 1),
  ];
}

/** Below 0: `a` is older. */
export function compareDeb(a: string, b: string): number {
  const [ea, ua, ra] = split(a);
  const [eb, ub, rb] = split(b);
  return Math.sign(ea - eb || compareParts(ua, ub) || compareParts(ra, rb));
}

/** Below nothing: the version comes before the finished one. */
const APK_SUFFIXES = ['alpha', 'beta', 'pre', 'rc', '', 'cvs', 'svn', 'git', 'hg', 'p'];
const FINISHED = APK_SUFFIXES.indexOf('');
/** The parts of a version of Alpine, in the order in which one may follow the other. */
const APK_PARTS = [
  ['first', /^\d+/],
  ['digit', /^\.(\d+)/],
  ['letter', /^[a-z]/],
  ['suffix', /^_(alpha|beta|pre|rc|cvs|svn|git|hg|p)/],
  ['suffixNumber', /^\d+/],
  ['hash', /^~([0-9a-f]+)/],
  ['revision', /^-r(\d+)/],
] as const;
type ApkPart = { rank: number; text: string };
const END = APK_PARTS.length;

function apkParts(version: string): ApkPart[] {
  const out: ApkPart[] = [];
  let rest = version;
  while (rest) {
    const last = out.at(-1)?.rank ?? -1;
    const rank = APK_PARTS.findIndex(([name, sign], i) =>
      (name === 'first' ? last < 0 : last >= 0) &&
      (name === 'suffixNumber' ? last === 3 : i >= last || (name === 'suffix' && last === 4)) &&
      sign.test(rest)); // prettier-ignore
    if (rank < 0) break;
    const m = APK_PARTS[rank]![1].exec(rest)!;
    out.push({ rank, text: m[1] ?? m[0] });
    rest = rest.slice(m[0].length);
  }
  return out;
}

const compareNumbers = (a: string, b: string) => {
  const [x, y] = [a.replace(/^0+/, ''), b.replace(/^0+/, '')];
  return x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);
};
const compareTexts = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** As `apk version -t` does. Below 0: `a` is older. */
export function compareApk(a: string, b: string): number {
  const [x, y] = [apkParts(a), apkParts(b)];
  for (let i = 0; ; i++) {
    const [p, q] = [x[i], y[i]];
    if (!p && !q) return 0;
    if (p && q && p.rank === q.rank) {
      const name = APK_PARTS[p.rank]![0];
      const d =
        name === 'suffix'
          ? APK_SUFFIXES.indexOf(p.text) - APK_SUFFIXES.indexOf(q.text)
          : name === 'letter' || name === 'hash'
            ? compareTexts(p.text, q.text)
            : // 1.05 is a fraction: it comes before 1.1.
              name === 'digit' && (p.text.startsWith('0') || q.text.startsWith('0'))
              ? compareTexts(p.text, q.text)
              : compareNumbers(p.text, q.text);
      if (d !== 0) return Math.sign(d);
      continue;
    }
    const before = (t?: ApkPart) => t?.rank === 3 && APK_SUFFIXES.indexOf(t.text) < FINISHED;
    if (before(p)) return -1;
    if (before(q)) return 1;
    return Math.sign((q?.rank ?? END) - (p?.rank ?? END));
  }
}

/** `rpmvercmp`: words and numbers in turn; `~` comes before the end, `^` right after it. */
function compareRpmParts(a: string, b: string): number {
  let [x, y] = [a, b];
  for (;;) {
    x = x.replace(/^[^A-Za-z0-9~^]+/, '');
    y = y.replace(/^[^A-Za-z0-9~^]+/, '');
    if (x[0] === '~' || y[0] === '~') {
      if (x[0] !== '~') return 1;
      if (y[0] !== '~') return -1;
    } else if (x[0] === '^' || y[0] === '^') {
      if (!x) return -1;
      if (!y) return 1;
      if (x[0] !== '^') return 1;
      if (y[0] !== '^') return -1;
    } else {
      if (!x || !y) break;
      const number = isDigit(x[0]);
      const sign = number ? /^\d+/ : /^[A-Za-z]+/;
      const [p, q] = [sign.exec(x)![0], sign.exec(y)?.[0]];
      // A number is newer than a word.
      if (q === undefined) return number ? 1 : -1;
      const d = number ? compareNumbers(p, q) : compareTexts(p, q);
      if (d !== 0) return Math.sign(d);
      x = x.slice(p.length);
      y = y.slice(q.length);
      continue;
    }
    x = x.slice(1);
    y = y.slice(1);
  }
  return x ? 1 : y ? -1 : 0;
}

/** `epoch:version-release`, as rpm does. Below 0: `a` is older. */
export function compareRpm(a: string, b: string): number {
  const [ea, va, ra] = split(a);
  const [eb, vb, rb] = split(b);
  return Math.sign(ea - eb || compareRpmParts(va, vb) || compareRpmParts(ra, rb));
}

/** `pl` comes before all letters; the others count as their first one. */
const PKG_STAGES: readonly (readonly [string, number])[] = [
  ['pl', 0],
  ['snap', 20],
  ['alpha', 2],
  ['beta', 3],
  ['pre', 17],
  ['rc', 19],
];
type PkgPart = readonly [number: number, letter: number, patch: number];

/** One number with a letter and a number behind it, and where the next one begins. */
function pkgPart(v: string, from: number): [PkgPart, number] {
  let i = from;
  const digits = () => {
    const m = /^\d+/.exec(v.slice(i))?.[0] ?? '';
    i += m.length;
    return m ? Number(m) : null;
  };
  const isLetter = (c: string | undefined) => c !== undefined && /[a-z]/i.test(c);
  let n = digits();
  let staged = false;
  if (n === null && v[i] === '*') {
    n = -2;
    while (i < v.length && v[i] !== '+') i++;
  } else if (n === null) {
    n = -1;
    staged = true;
  }
  let letter = 0;
  let patch = 0;
  if (isLetter(v[i])) {
    const stage = isLetter(v[i + 1]) ? PKG_STAGES.find(([s]) => v.slice(i, i + s.length).toLowerCase() === s && !isLetter(v[i + s.length])) : undefined; // prettier-ignore
    if (!stage || staged) {
      if (stage) {
        letter = stage[1];
        i += stage[0].length;
      } else {
        letter = v[i]!.toLowerCase().charCodeAt(0) - 97 + 2;
        while (isLetter(v[i])) i++;
      }
      patch = digits() ?? -1;
    }
  }
  while (i < v.length && !/[\da-z+*]/i.test(v[i]!)) i++;
  return [[n, letter, patch], i];
}

/** `version_revision,epoch` of FreeBSD, as `pkg_version_cmp` of pkg has it. */
export function comparePkg(a: string, b: string): number {
  const split = (whole: string) => {
    const v = whole.slice(whole.lastIndexOf('-') + 1);
    const line = v.lastIndexOf('_');
    const comma = v.lastIndexOf(',') > line ? v.lastIndexOf(',') : -1;
    const number = (at: number) => (at < 0 ? 0 : Number(/^\d+/.exec(v.slice(at + 1))?.[0] ?? 0));
    const end = line >= 0 ? line : comma >= 0 ? comma : v.length;
    return { version: v.slice(0, end), revision: number(line), epoch: number(comma) };
  };
  const [x, y] = [split(a), split(b)];
  if (x.epoch !== y.epoch) return Math.sign(x.epoch - y.epoch);
  let [i, j] = [0, 0];
  const none: PkgPart = [0, 0, 0];
  while (i < x.version.length || j < y.version.length) {
    const more = [i < x.version.length && x.version[i] !== '+', j < y.version.length && y.version[j] !== '+']; // prettier-ignore
    let [p, q] = [none, none];
    if (more[0]) [p, i] = pkgPart(x.version, i);
    if (more[1]) [q, j] = pkgPart(y.version, j);
    if (!more[0] && !more[1]) {
      if (i < x.version.length) i++;
      if (j < y.version.length) j++;
      continue;
    }
    const d = p[0] - q[0] || p[1] - q[1] || p[2] - q[2];
    if (d !== 0) return Math.sign(d);
  }
  return Math.sign(x.revision - y.revision);
}

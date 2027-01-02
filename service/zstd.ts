// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import * as zlib from 'node:zlib';

/**
 * Unpacks zstd (RFC 8878), which Fedora uses for its list. Node can do that itself from 22.15 on, but
 * Debian 13 comes with an older one. Without dictionaries, as files do not have any.
 */

const bad = (what: string) => new Error(`not a whole zstd file (${what})`);

/** A table of the entropy coder: for each state its symbol, the bits to read, and where to go. */
interface Fse {
  log: number;
  symbol: Uint8Array;
  bits: Uint8Array;
  next: Uint16Array;
}

function fseTable(counts: readonly number[], log: number): Fse {
  const size = 1 << log;
  const symbol = new Uint8Array(size);
  const bits = new Uint8Array(size);
  const next = new Uint16Array(size);
  const seen = new Uint16Array(counts.length);
  // Those that are less likely than one state stand at the end.
  let high = size;
  counts.forEach((c, s) => {
    if (c === -1) {
      symbol[--high] = s;
      seen[s] = 1;
    } else seen[s] = c;
  });
  const step = (size >> 1) + (size >> 3) + 3;
  let at = 0;
  counts.forEach((c, s) => {
    for (let i = 0; i < c; i++) {
      symbol[at] = s;
      do at = (at + step) & (size - 1);
      while (at >= high);
    }
  });
  if (at !== 0) throw bad('table');
  for (let i = 0; i < size; i++) {
    const n = seen[symbol[i]!]!++;
    const b = log - (31 - Math.clz32(n));
    bits[i] = b;
    next[i] = (n << b) - size;
  }
  return { log, symbol, bits, next };
}

/** The counts of a table, as they stand before it. Gives back where it ends. */
function readFse(
  b: Buffer,
  start: number,
  end: number,
  maxLog: number,
  maxSymbol: number,
): { table: Fse; at: number } {
  // prettier-ignore
  let bit = start * 8;
  const take = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++, bit++) {
      if (bit >= end * 8) throw bad('table');
      v |= ((b[bit >> 3]! >> (bit & 7)) & 1) << i;
    }
    return v;
  };
  const log = take(4) + 5;
  if (log > maxLog) throw bad('table');
  const counts: number[] = [];
  let left = (1 << log) + 1;
  while (left > 1) {
    if (counts.length > maxSymbol) throw bad('table');
    const max = left;
    const n = 32 - Math.clz32(max);
    const small = (1 << n) - 1 - max;
    let v = take(n - 1);
    if (v >= small) {
      v |= take(1) << (n - 1);
      if (v >= 1 << (n - 1)) v -= small;
    }
    const count = v - 1;
    counts.push(count);
    left -= Math.abs(count);
    if (count === 0)
      for (let more = 3; more === 3;) {
        more = take(2);
        for (let i = 0; i < more; i++) counts.push(0);
      }
  }
  if (left !== 1 || counts.length > maxSymbol + 1) throw bad('table');
  return { table: fseTable(counts, log), at: (bit + 7) >> 3 };
}

/** Read from its end to its start; the highest bit that is set in the last byte marks it. */
class Backwards {
  private readonly b: Buffer;
  private readonly start: number;
  /** Bits that are left; below 0 it reads zeros. */
  left: number;

  constructor(b: Buffer, start: number, end: number) {
    const last = b[end - 1];
    if (end <= start || !last) throw bad('stream');
    this.b = b;
    this.start = start;
    this.left = (end - start) * 8 - 1 - Math.clz32(last) + 24;
  }

  /** The next bits without taking them, at most 25. */
  peek(n: number): number {
    if (n === 0) return 0;
    const from = this.left - n;
    if (from < 0) return this.left <= 0 ? 0 : this.at(0, this.left) << -from;
    return this.at(from, n);
  }
  private at(from: number, n: number): number {
    const i = this.start + (from >> 3);
    const { b } = this;
    const word = b[i]! | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16) | ((b[i + 3] ?? 0) << 24);
    return (word >>> (from & 7)) & ((1 << n) - 1);
  }
  take(n: number): number {
    if (n > 24) {
      const high = this.take(n - 16);
      return high * 65536 + this.take(16);
    }
    const v = this.peek(n);
    this.left -= n;
    return v;
  }
}

interface Huffman {
  log: number;
  symbol: Uint8Array;
  bits: Uint8Array;
}

function huffman(b: Buffer, start: number, end: number): { table: Huffman; at: number } {
  const head = b[start]!;
  const weights: number[] = [];
  let at = start + 1;
  if (head >= 128) {
    const n = head - 127;
    for (let i = 0; i < n; i++) {
      const v = b[at + (i >> 1)]!;
      weights.push(i & 1 ? v & 15 : v >> 4);
    }
    at += (n + 1) >> 1;
  } else {
    const stop = at + head;
    if (stop > end) throw bad('tree');
    const { table, at: from } = readFse(b, at, stop, 6, 255);
    const s = new Backwards(b, from, stop);
    // Two states take turns until the bits are used up.
    const state = [s.take(table.log), s.take(table.log)];
    if (s.left < 0) throw bad('tree');
    for (let i = 0; ; i ^= 1) {
      const x = state[i]!;
      weights.push(table.symbol[x]!);
      const n = table.bits[x]!;
      if (s.left < n) {
        weights.push(table.symbol[state[i ^ 1]!]!);
        break;
      }
      state[i] = table.next[x]! + s.take(n);
      if (weights.length > 255) throw bad('tree');
    }
    at = stop;
  }
  // The weight of the last symbol is what is missing to a power of two.
  const sum = weights.reduce((n, w) => n + (w > 0 ? 1 << (w - 1) : 0), 0);
  if (sum === 0) throw bad('tree');
  const log = 32 - Math.clz32(sum);
  const rest = (1 << log) - sum;
  if (log > 11 || (rest & (rest - 1)) !== 0) throw bad('tree');
  weights.push(32 - Math.clz32(rest));
  const symbol = new Uint8Array(1 << log);
  const bits = new Uint8Array(1 << log);
  let place = 0;
  for (let w = 1; w <= log; w++)
    weights.forEach((x, s) => {
      if (x !== w) return;
      const n = 1 << (w - 1);
      symbol.fill(s, place, place + n);
      bits.fill(log + 1 - w, place, place + n);
      place += n;
    });
  return { table: { log, symbol, bits }, at };
}

function huffmanStream(
  b: Buffer,
  start: number,
  end: number,
  t: Huffman,
  out: Uint8Array,
  from: number,
  to: number,
) {
  // prettier-ignore
  const s = new Backwards(b, start, end);
  for (let i = from; i < to; i++) {
    const x = s.peek(t.log);
    out[i] = t.symbol[x]!;
    s.left -= t.bits[x]!;
  }
  if (s.left !== 0) throw bad('stream');
}

const steps = (from: number, bits: readonly number[]) => {
  let base = from;
  return bits.map((b) => {
    const at = base;
    base += 2 ** b;
    return [at, b] as const;
  });
};
const LITERALS = [...Array.from({ length: 16 }, (_, i) => [i, 0] as const), ...steps(16, [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])]; // prettier-ignore
const MATCHES = [...Array.from({ length: 32 }, (_, i) => [i + 3, 0] as const), ...steps(35, [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])]; // prettier-ignore
const PLAIN = {
  literals: fseTable([4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1], 6), // prettier-ignore
  offsets: fseTable([1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1], 5), // prettier-ignore
  matches: fseTable([1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1], 6), // prettier-ignore
};

/** What grows as it is unpacked. */
class Output {
  data: Buffer;
  size = 0;
  private readonly max: number;
  constructor(guess: number, max: number) {
    this.max = max;
    this.data = Buffer.allocUnsafe(Math.min(Math.max(guess, 1 << 16), max));
  }
  room(n: number) {
    const need = this.size + n;
    if (need > this.max) throw new Error('too large');
    if (need <= this.data.length) return;
    const more = Buffer.allocUnsafe(Math.min(Math.max(need, this.data.length * 2), this.max));
    this.data.copy(more, 0, 0, this.size);
    this.data = more;
  }
}

/** What a block hands on to the next one. */
interface Memory {
  tree: Huffman | null;
  tables: { literals: Fse | null; offsets: Fse | null; matches: Fse | null };
  offsets: [number, number, number];
  /** Where the frame begins: nothing before it may be copied. */
  start: number;
}

function literalsOf(
  b: Buffer,
  start: number,
  end: number,
  m: Memory,
): { data: Uint8Array; at: number } {
  // prettier-ignore
  const head = b[start]!;
  const type = head & 3;
  const form = (head >> 2) & 3;
  const word = (n: number) => b.readUIntLE(start, n);
  if (start + 5 > end + 4) throw bad('literals');
  if (type < 2) {
    const [n, size] = form === 1 ? [2, word(2) >> 4] : form === 3 ? [3, word(3) >> 4] : [1, head >> 3]; // prettier-ignore
    const at = start + n;
    if (size > 1 << 17 || at + (type ? 1 : size) > end) throw bad('literals');
    return type === 0
      ? { data: b.subarray(at, at + size), at: at + size }
      : { data: new Uint8Array(size).fill(b[at]!), at: at + 1 };
  }
  const [n, width] = form < 2 ? [3, 10] : form === 2 ? [4, 14] : [5, 18];
  if (start + n > end) throw bad('literals');
  const all = Math.floor(word(n) / 16);
  const size = all % 2 ** width;
  const packed = Math.floor(all / 2 ** width) % 2 ** width;
  let at = start + n;
  const stop = at + packed;
  if (size > 1 << 17 || stop > end) throw bad('literals');
  if (type === 2) {
    const got = huffman(b, at, stop);
    m.tree = got.table;
    at = got.at;
  }
  if (!m.tree) throw bad('tree');
  const data = new Uint8Array(size);
  if (form === 0) huffmanStream(b, at, stop, m.tree, data, 0, size);
  else {
    if (at + 6 > stop) throw bad('literals');
    const part = (size + 3) >> 2;
    let from = at + 6;
    for (let i = 0; i < 4; i++) {
      const to = i < 3 ? from + b.readUInt16LE(at + 2 * i) : stop;
      if (to > stop) throw bad('literals');
      huffmanStream(b, from, to, m.tree, data, part * i, i < 3 ? part * (i + 1) : size);
      from = to;
    }
  }
  return { data, at: stop };
}

function block(b: Buffer, start: number, end: number, m: Memory, out: Output) {
  const { data: literals, at: after } = literalsOf(b, start, end, m);
  let at = after;
  if (at >= end) throw bad('block');
  let count = b[at++]!;
  if (count >= 128) {
    if (count === 255) {
      count = b.readUInt16LE(at) + 0x7f00;
      at += 2;
    } else count = ((count - 128) << 8) + b[at++]!;
  }
  let used = 0;
  if (count > 0) {
    const modes = b[at++]!;
    const pick = (
      what: keyof Memory['tables'],
      shift: number,
      maxLog: number,
      maxSymbol: number,
    ) => {
      const mode = (modes >> shift) & 3;
      if (mode === 0) m.tables[what] = PLAIN[what];
      else if (mode === 1) {
        const symbol = b[at++]!;
        if (symbol > maxSymbol) throw bad('table');
        m.tables[what] = { log: 0, symbol: Uint8Array.of(symbol), bits: new Uint8Array(1), next: new Uint16Array(1) }; // prettier-ignore
      } else if (mode === 2) {
        const got = readFse(b, at, end, maxLog, maxSymbol);
        m.tables[what] = got.table;
        at = got.at;
      }
      const table = m.tables[what];
      if (!table) throw bad('table');
      return table;
    };
    const ll = pick('literals', 6, 9, 35);
    const of = pick('offsets', 4, 8, 31);
    const ml = pick('matches', 2, 9, 52);
    const s = new Backwards(b, at, end);
    let [l, o, x] = [s.take(ll.log), s.take(of.log), s.take(ml.log)];
    for (let i = 0; i < count; i++) {
      const code = of.symbol[o]!;
      const far = 2 ** code + s.take(code);
      const [matchBase, matchBits] = MATCHES[ml.symbol[x]!]!;
      const match = matchBase + s.take(matchBits);
      const [litBase, litBits] = LITERALS[ll.symbol[l]!]!;
      const lit = litBase + s.take(litBits);
      if (i < count - 1) {
        l = ll.next[l]! + s.take(ll.bits[l]!);
        x = ml.next[x]! + s.take(ml.bits[x]!);
        o = of.next[o]! + s.take(of.bits[o]!);
      }
      if (s.left < 0) throw bad('sequences');

      const last = m.offsets;
      let offset: number;
      if (far > 3) {
        offset = far - 3;
        m.offsets = [offset, last[0], last[1]];
      } else {
        const which = far - 1 + (lit === 0 ? 1 : 0);
        offset = which === 3 ? last[0] - 1 : last[which]!;
        if (which > 0) m.offsets = which === 1 ? [offset, last[0], last[2]] : [offset, last[0], last[1]]; // prettier-ignore
      }
      if (used + lit > literals.length) throw bad('sequences');
      out.room(lit + match);
      const { data } = out;
      let to = out.size;
      for (let k = 0; k < lit; k++) data[to++] = literals[used++]!;
      let from = to - offset;
      if (offset <= 0 || from < m.start) throw bad('offset');
      if (offset >= match) data.copy(data, to, from, from + match);
      else for (let k = 0; k < match; k++) data[to + k] = data[from++]!;
      out.size = to + match;
    }
    if (s.left !== 0) throw bad('sequences');
  }
  const rest = literals.length - used;
  out.room(rest);
  out.data.set(literals.subarray(used), out.size);
  out.size += rest;
}

/** Only for the tests by itself: `unzstd` takes the one of Node where there is one. */
export function unzstdHere(b: Buffer, max: number): Buffer {
  const out = new Output(b.length * 8, max);
  let at = 0;
  try {
    while (at < b.length) {
      const magic = b.readUInt32LE(at);
      at += 4;
      // Something else a program may put in between.
      if ((magic & 0xfffffff0) >>> 0 === 0x184d2a50) {
        at += 4 + b.readUInt32LE(at);
        continue;
      }
      if (magic !== 0xfd2fb528) throw bad('start');
      const head = b[at++]!;
      const single = (head & 32) !== 0;
      if (head & 8 || head & 3) throw bad('dictionary');
      if (!single) at++;
      const sizeBytes = [single ? 1 : 0, 2, 4, 8][head >> 6]!;
      at += sizeBytes;
      const m: Memory = { tree: null, tables: { literals: null, offsets: null, matches: null }, offsets: [1, 4, 8], start: out.size }; // prettier-ignore
      for (let last = false; !last;) {
        const word = b.readUIntLE(at, 3);
        at += 3;
        last = (word & 1) === 1;
        const type = (word >> 1) & 3;
        const size = word >> 3;
        const end = at + (type === 1 ? 1 : size);
        if (type === 3 || size > 1 << 17 || end > b.length) throw bad('block');
        if (type === 2) block(b, at, end, m, out);
        else {
          out.room(size);
          if (type === 0) b.copy(out.data, out.size, at, end);
          else out.data.fill(b[at]!, out.size, out.size + size);
          out.size += size;
        }
        at = end;
      }
      if (head & 4) at += 4;
      if (at > b.length) throw bad('end');
    }
  } catch (e) {
    // A read past the end.
    throw e instanceof RangeError ? bad('end') : e;
  }
  return out.data.subarray(0, out.size);
}

const native = (zlib as { zstdDecompressSync?: (b: Buffer, o: object) => Buffer }).zstdDecompressSync; // prettier-ignore

export const unzstd = (b: Buffer, max: number): Buffer =>
  native ? native(b, { maxOutputLength: max }) : unzstdHere(b, max);

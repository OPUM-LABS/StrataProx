// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Unpacks bzip2, as Node cannot and Ubuntu offers its lists in nothing else that is smaller than
 * the whole archive. One block (up to 900 kB) after the other, so nothing else has to wait.
 */

class Bits {
  private readonly data: Uint8Array;
  private at = 0;
  private bit = 0;
  constructor(data: Uint8Array) {
    this.data = data;
  }
  one(): number {
    if (this.at >= this.data.length) throw new Error('bzip2: cut off');
    const b = (this.data[this.at]! >> (7 - this.bit)) & 1;
    if (++this.bit === 8) {
      this.bit = 0;
      this.at++;
    }
    return b;
  }
  /** Up to 32 bits. */
  read(n: number): number {
    let v = 0;
    while (n > 0) {
      if (this.at >= this.data.length) throw new Error('bzip2: cut off');
      const take = Math.min(n, 8 - this.bit);
      v = v * 2 ** take + ((this.data[this.at]! >> (8 - this.bit - take)) & ((1 << take) - 1));
      this.bit += take;
      if (this.bit === 8) {
        this.bit = 0;
        this.at++;
      }
      n -= take;
    }
    return v;
  }
  align() {
    if (this.bit > 0) {
      this.bit = 0;
      this.at++;
    }
  }
  get done() {
    return this.at >= this.data.length;
  }
}

const CRC = new Uint32Array(256).map((_, i) => {
  let c = i << 24;
  for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
  return c;
});

const MAX_LENGTH = 20;
interface Table {
  /** By length of the code: the highest code, and where its symbols begin. */
  limit: Int32Array;
  base: Int32Array;
  symbols: Uint16Array;
}
function tableOf(lengths: Uint8Array): Table {
  const count = new Int32Array(MAX_LENGTH + 2);
  for (const l of lengths) count[l]!++;
  const limit = new Int32Array(MAX_LENGTH + 2).fill(-1);
  const base = new Int32Array(MAX_LENGTH + 2);
  let [code, index] = [0, 0];
  for (let l = 1; l <= MAX_LENGTH; l++) {
    base[l] = index - code;
    code += count[l]!;
    index += count[l]!;
    limit[l] = code - 1;
    code <<= 1;
  }
  const symbols = new Uint16Array(lengths.length);
  let n = 0;
  for (let l = 1; l <= MAX_LENGTH; l++)
    for (let s = 0; s < lengths.length; s++) if (lengths[s] === l) symbols[n++] = s;
  return { limit, base, symbols };
}

function block(bits: Bits, size: number): Buffer {
  const want = bits.read(32) >>> 0;
  if (bits.one()) throw new Error('bzip2: too old');
  const start = bits.read(24);

  const groups = bits.read(16);
  const used: number[] = [];
  for (let i = 0; i < 16; i++) {
    if (!(groups & (0x8000 >> i))) continue;
    const some = bits.read(16);
    for (let j = 0; j < 16; j++) if (some & (0x8000 >> j)) used.push(i * 16 + j);
  }
  const tableCount = bits.read(3);
  const selectorCount = bits.read(15);
  if (tableCount < 2 || tableCount > 6 || selectorCount < 1) throw new Error('bzip2: damaged');
  const order = Array.from({ length: tableCount }, (_, i) => i);
  const selectors = new Uint8Array(selectorCount);
  for (let i = 0; i < selectorCount; i++) {
    let j = 0;
    while (bits.one()) if (++j >= tableCount) throw new Error('bzip2: damaged');
    const [t] = order.splice(j, 1);
    order.unshift(t!);
    selectors[i] = t!;
  }
  const symbolCount = used.length + 2;
  const tables = Array.from({ length: tableCount }, () => {
    const lengths = new Uint8Array(symbolCount);
    let l = bits.read(5);
    for (let i = 0; i < symbolCount; i++) {
      while (bits.one()) l += bits.one() ? -1 : 1;
      if (l < 1 || l > MAX_LENGTH) throw new Error('bzip2: damaged');
      lengths[i] = l;
    }
    return tableOf(lengths);
  });

  const front = Uint8Array.from(used);
  const last = new Uint32Array(size);
  const counts = new Uint32Array(256);
  let [n, run, step, group, left] = [0, 0, 1, -1, 0];
  let table = tables[0]!;
  for (;;) {
    if (left === 0) {
      if (++group >= selectorCount) throw new Error('bzip2: damaged');
      table = tables[selectors[group]!]!;
      left = 50;
    }
    left--;
    let [l, code] = [1, bits.one()];
    while (code > table.limit[l]!) {
      if (++l > MAX_LENGTH) throw new Error('bzip2: damaged');
      code = (code << 1) | bits.one();
    }
    const symbol = table.symbols[code + table.base[l]!]!;
    if (symbol < 2) {
      run += step << symbol;
      step <<= 1;
      if (run > size) throw new Error('bzip2: damaged');
      continue;
    }
    if (run > 0) {
      const b = front[0]!;
      if (n + run > size) throw new Error('bzip2: damaged');
      last.fill(b, n, n + run);
      counts[b]! += run;
      n += run;
      [run, step] = [0, 1];
    }
    if (symbol === symbolCount - 1) break;
    const b = front[symbol - 1]!;
    front.copyWithin(1, 0, symbol - 1);
    front[0] = b;
    if (n >= size) throw new Error('bzip2: damaged');
    last[n++] = b;
    counts[b]!++;
  }
  if (start >= n) throw new Error('bzip2: damaged');

  // Turns the sorting of Burrows and Wheeler back.
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    const c = counts[i]!;
    counts[i] = sum;
    sum += c;
  }
  for (let i = 0; i < n; i++) last[counts[last[i]! & 0xff]!++]! |= i << 8;
  let out = Buffer.allocUnsafe(n * 2);
  let [size2, pos, same, before, crc] = [0, last[start]! >>> 8, 0, -1, 0xffffffff];
  const put = (b: number) => {
    if (size2 === out.length) out = Buffer.concat([out, Buffer.allocUnsafe(out.length)]);
    out[size2++] = b;
    crc = (crc << 8) ^ CRC[((crc >>> 24) ^ b) & 0xff]!;
  };
  for (let i = 0; i < n; i++) {
    const entry = last[pos]!;
    const b = entry & 0xff;
    pos = entry >>> 8;
    // After four equal ones comes how many more there are.
    if (same === 4) {
      for (let k = 0; k < b; k++) put(before);
      [same, before] = [0, -1];
      continue;
    }
    same = b === before ? same + 1 : 1;
    before = b;
    put(b);
  }
  if (~crc >>> 0 !== want) throw new Error('bzip2: damaged');
  return out.subarray(0, size2);
}

export async function* unbzip2(data: Uint8Array): AsyncGenerator<Buffer> {
  const bits = new Bits(data);
  do {
    if (bits.read(24) !== 0x425a68) throw new Error('bzip2: something else');
    const level = bits.read(8) - 0x30;
    if (level < 1 || level > 9) throw new Error('bzip2: something else');
    for (;;) {
      const [high, low] = [bits.read(24), bits.read(24)];
      if (high === 0x177245 && low === 0x385090) break;
      if (high !== 0x314159 || low !== 0x265359) throw new Error('bzip2: damaged');
      yield block(bits, level * 100_000);
      await new Promise((next) => setImmediate(next));
    }
    bits.read(32);
    bits.align();
  } while (!bits.done);
}

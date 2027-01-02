// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/engine/collector.ts';
import { type LoadedRead, sameServer, withRead } from '../src/engine/loadedReads.ts';
import { fakeCluster } from './clusterFixture.ts';

const [first, second] = fakeCluster();
let id = 0;
const read = (raw = first!, at = '2026-12-23T10:00:00Z', more: Partial<LoadedRead> = {}) => {
  const value = { ...factsOf(raw as never), collectedAt: at };
  const loaded: LoadedRead = {
    ...{ id: ++id, source: 'file', host: value.host, node: null, applied: false },
    parse: { ok: true, value },
    ...more,
  };
  return loaded;
};
const failed = (host: string, source = 'file'): LoadedRead => ({
  ...{ id: ++id, source, host, node: null, applied: false },
  parse: { ok: false, error: host ? 'unreachable' : 'notJson' },
});
const list = (...reads: LoadedRead[]) => reads.reduce(withRead, [] as LoadedRead[]);
const ids = (l: LoadedRead[]) => l.map((x) => x.id);

describe('reads loaded one after the other', () => {
  it('keeps each server once, with its newest read in the same place', () => {
    const [a, b] = [read(), read(second)];
    const newer = read(first, '2026-12-23T11:00:00Z');
    expect(ids(list(a, b, newer))).toEqual([newer.id, b.id]);
  });

  it('keeps the server chosen by hand, but has to be applied again', () => {
    const a = read(first, undefined, { node: 3, applied: true });
    const [l] = list(a, read(first, '2026-12-23T11:00:00Z'));
    expect(l).toMatchObject({ node: 3, applied: false });
  });

  it('leaves out an older file that is loaded later, and says so', () => {
    const a = read(first, '2026-12-23T11:00:00Z');
    expect(list(a, read())).toMatchObject([{ id: a.id, olderLeftOut: true }]);
  });

  it('forgets a failure once the server was read, and a repeated one', () => {
    const { host } = read();
    const last = failed(host);
    expect(ids(list(failed(host), last))).toEqual([last.id]);
    const ok = read();
    expect(ids(list(failed(host), ok))).toEqual([ok.id]);
    // The last good read stays when the next one fails.
    const again = failed(host);
    expect(ids(list(ok, again))).toEqual([ok.id, again.id]);
    const [x, y] = [failed('', 'a'), failed('', 'b')];
    expect(ids(list(x, y, ok))).toEqual([x.id, y.id, ok.id]);
  });

  it('tells new servers with the same name apart by their ports', () => {
    const base = factsOf(first as never);
    const ports = (n: number) =>
      base.nics.map((x, i) => ({ ...x, mac: `02:00:00:00:0${n}:0${i}` }));
    const a = { ...base, nics: ports(1) };
    const other = { ...base, nics: ports(2) };
    expect(a.nics.length).toBeGreaterThan(0);
    expect(sameServer(a, a)).toBe(true);
    expect(sameServer(a, other)).toBe(false);
    // A file without them cannot tell: then the name counts.
    expect(sameServer(a, { ...a, nics: [] })).toBe(true);
    expect(sameServer(a, { ...a, host: 'else' })).toBe(false);
    expect(sameServer(a, { ...a, host: a.host.toUpperCase() })).toBe(true);
  });
});

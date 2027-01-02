// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { decodeShare, encodeShare, SHARE_PREFIX, shareUrl } from '../src/lib/shareLink.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { EMPTY_LIVE } from '../src/model/serverFacts.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const PAGE = { origin: 'https://opum-labs.github.io', pathname: '/StrataProx/' };

describe('project link', () => {
  it('round-trips every sample, ticks and accepted risks included', async () => {
    for (const s of SAMPLES) {
      const p = s.build(NOW);
      p.checklistState = { 'prep.firmware': true };
      const r = await decodeShare(await encodeShare(p, { now: NOW }));
      expect(r.ok && r.project).toEqual(p);
    }
  });

  it('keeps the largest sample within what every browser ever took, the whole link included', async () => {
    const longest = Math.max(
      ...(await Promise.all(
        SAMPLES.map(async (s) => shareUrl(await encodeShare(s.build(NOW)), PAGE).length),
      )),
    );
    // 2,083 was the limit of Internet Explorer; nothing had a lower one. How well it packs depends
    // on the processor and on Node by some characters, so there has to be room below it.
    expect(longest).toBeLessThanOrEqual(2083 - 100);
  });

  it('leaves out the data read from servers unless asked', async () => {
    const p: ProjectData = SAMPLES[0]!.build(NOW);
    p.servers = {
      '1': {
        collectedAt: '2026-12-18T10:00:00Z',
        host: 'pve1',
        fqdn: 'pve1',
        hardware: { vendor: 'Dell', product: 'R760', serial: 'SECRET-SN', board: '', bios: '' },
        pveVersion: '9.1.2',
        cpu: null,
        memGib: null,
        uefi: true,
        virtualization: true,
        iommu: true,
        nics: [],
        disks: [],
        management: null,
        dns: null,
        bootDisk: null,
        cluster: null,
        ceph: false,
        storages: [],
        guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
        repository: null,
        live: structuredClone(EMPTY_LIVE),
      },
    };
    const without = await decodeShare(await encodeShare(p, { now: NOW }));
    expect(without.ok && without.project.servers).toEqual({});
    const withServers = await decodeShare(await encodeShare(p, { now: NOW, servers: true }));
    expect(withServers.ok && withServers.project.servers['1']?.hardware.serial).toBe('SECRET-SN');
  });

  it('notices a single wrong letter, wherever it is', async () => {
    const good = await encodeShare(SAMPLES[0]!.build(NOW));
    const right = await decodeShare(good);
    const wrong: number[] = [];
    for (let i = 2; i < good.length; i += 7) {
      const letter = good[i] === 'A' ? 'B' : 'A';
      const r = await decodeShare(good.slice(0, i) + letter + good.slice(i + 1));
      // Bits nobody reads change nothing.
      if (r.ok && JSON.stringify(r) !== JSON.stringify(right)) wrong.push(i);
    }
    expect(wrong).toEqual([]);
  });

  it('says why a broken link cannot be opened', async () => {
    const good = await encodeShare(SAMPLES[0]!.build(NOW));
    // Cut off while copying.
    expect(await decodeShare(good.slice(0, good.length / 2))).toEqual({
      ok: false,
      error: { kind: 'damaged' },
    });
    expect(await decodeShare('1.not*base64')).toEqual({ ok: false, error: { kind: 'damaged' } });
    expect(await decodeShare('')).toEqual({ ok: false, error: { kind: 'damaged' } });
    expect(await decodeShare(`2.${good.slice(2)}`)).toEqual({
      ok: false,
      error: { kind: 'version' },
    });
    // Valid compression, but not a project.
    const stream = new Blob(['{"hello":1}'])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const b64 = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const r = await decodeShare(`1.${b64}`);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.kind).toBe('invalid');
  });

  it('has its own address in the hash', async () => {
    const payload = await encodeShare(SAMPLES[0]!.build(NOW));
    const url = shareUrl(payload, PAGE);
    expect(url.startsWith(`https://opum-labs.github.io/StrataProx/${SHARE_PREFIX}1.`)).toBe(true);
    const hash = url.slice(url.indexOf('#'));
    expect(parseHash(hash)).toEqual({ view: 'open', payload });
    expect(toHash({ view: 'open', payload })).toBe(hash);
  });
});

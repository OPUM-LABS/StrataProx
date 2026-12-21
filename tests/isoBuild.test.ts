/// <reference types="node" />
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import { IsoBuilder, offeredIsos } from '../service/isoBuild.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const ISO = Buffer.from('a Proxmox VE ISO, standing in');
const OTHER = Buffer.from('something else');
const OLD = Buffer.from('a Proxmox VE 9.2 ISO, standing in');
const SUMS = [
  `${'1'.repeat(64)}  proxmox-ve_8.4-1.iso`,
  `${'2'.repeat(64)}  proxmox-ve_9.1-1.iso`,
  `${'3'.repeat(64)}  proxmox-ve_9.2-1-arm64.iso`,
  `${sha(ISO)}  proxmox-ve_9.3-1.iso`,
  `${sha(OLD)}  proxmox-ve_9.2-1.iso`,
  `${'5'.repeat(64)}  proxmox-backup-server_4.1-1.iso`,
  `${'6'.repeat(64)}  proxmox-ve_9.10-1.iso`,
].join('\n');

describe('the Proxmox VE ISOs offered', () => {
  it('are 9.2 or newer, for Intel/AMD, newest first', () => {
    expect(offeredIsos(SUMS).map((x) => x.name)).toEqual([
      'proxmox-ve_9.10-1.iso',
      'proxmox-ve_9.3-1.iso',
      'proxmox-ve_9.2-1.iso',
    ]);
  });
});

describe('the ISO built by the service', { timeout: 20_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'spx-iso-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // Stands in for proxmox-auto-install-assistant: notes its arguments, copies the ISO.
  const tool = join(dir, 'tool.sh');
  const args = join(dir, 'args');
  writeFileSync(
    tool,
    `#!/bin/sh
[ "$1" = --version ] && exit 0
printf '%s\\n' "$@" > '${args}'
out=; prev=
for a in "$@"; do [ "$prev" = --output ] && out=$a; prev=$a; done
[ -n "$FAIL_TOOL" ] && { echo "xorriso broke" >&2; exit 3; }
cp "$2" "$out"
`,
  );
  chmodSync(tool, 0o755);
  let active = true;
  let lists = 0;
  let sums: string | null = SUMS;
  let served = ISO;
  const logs: string[] = [];
  const make = (t = tool) =>
    new IsoBuilder(
      dir,
      { active: () => active, token: () => 'strataprox:secret', fingerprint: () => 'AB:CD' },
      (l) => logs.push(l),
      {
        fetchText: async () => {
          lists++;
          if (sums === null) throw new Error('offline');
          return sums;
        },
        fetchFile: async (url) => {
          expect(url).toBe('https://enterprise.proxmox.com/iso/proxmox-ve_9.3-1.iso');
          return { body: Readable.from([served]), size: served.length };
        },
        tool: t,
      },
    );
  const settle = async (iso: IsoBuilder) => {
    for (let i = 0; i < 200; i++) {
      const s = await iso.state();
      if (!s.job || s.job.error || s.job.done > s.job.total) return s;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('never ended');
  };

  it('says so when the tool is missing', async () => {
    const s = await make(join(dir, 'none')).state();
    expect(s).toMatchObject({ tool: false, offered: null, source: null, built: null });
    expect(lists).toBe(0);
  });

  it('downloads, checks and builds, then offers the ISO', async () => {
    const iso = make();
    expect((await iso.state()).offered?.[1]?.name).toBe('proxmox-ve_9.3-1.iso');
    await expect(iso.download('proxmox-ve_9.1-1.iso')).rejects.toThrow('input');
    await iso.download('proxmox-ve_9.3-1.iso');
    let s = await settle(iso);
    expect(s.source).toEqual({
      name: 'proxmox-ve_9.3-1.iso',
      sha256: sha(ISO),
      verified: true,
      size: ISO.length,
    });
    expect(() => iso.build('http://192.0.2.5:8443')).toThrow('address');
    expect(() => iso.build('https://192.0.2.5:8443/x')).toThrow('address');
    iso.build('https://192.0.2.5:8443');
    s = await settle(iso);
    expect(s.job?.error).toBeNull();
    expect(readFileSync(args, 'utf8').split('\n')).toEqual([
      'prepare-iso',
      join(dir, 'iso', 'source.iso'),
      '--fetch-from',
      'http',
      '--url',
      'https://192.0.2.5:8443/install/answer',
      '--cert-fingerprint',
      'AB:CD',
      '--answer-auth-token',
      'strataprox:secret',
      '--output',
      join(dir, 'iso', 'proxmox-ve-strataprox.iso'),
      '',
    ]);
    expect(s.source).toBeNull();
    expect(existsSync(join(dir, 'iso', 'source.iso'))).toBe(false);
    expect(s.built).toMatchObject({
      vlan: null,
      name: 'proxmox-ve_9.3-1-strataprox.iso',
      size: ISO.length,
      url: 'https://192.0.2.5:8443',
      from: 'proxmox-ve_9.3-1.iso',
    });
    const file = iso.file();
    const chunks: Buffer[] = [];
    for await (const c of file.stream) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks)).toEqual(ISO);
    // The list is fetched once an hour, not on every look.
    expect(lists).toBe(1);
  });

  it('refuses a download that differs from Proxmox’s list', async () => {
    const iso = make();
    served = OTHER;
    await iso.download('proxmox-ve_9.3-1.iso');
    const s = await settle(iso);
    served = ISO;
    expect(s.job?.error).toMatch(/checksum/);
    expect(s.source).toBeNull();
    expect(existsSync(join(dir, 'iso', 'download.part'))).toBe(false);
  });

  it('takes an upload that is on the list, or unchecked when the list cannot be fetched', async () => {
    let iso = make();
    await expect(iso.upload(Readable.from([OTHER]), OTHER.length)).rejects.toThrow('unknownIso');
    await iso.upload(Readable.from([ISO]), ISO.length);
    expect((await iso.state()).source).toMatchObject({
      name: 'proxmox-ve_9.3-1.iso',
      verified: true,
    });
    sums = null;
    iso = make();
    await iso.upload(Readable.from([OTHER]), OTHER.length);
    expect((await iso.state()).source).toMatchObject({ verified: false, sha256: sha(OTHER) });
    sums = SUMS;
    iso.cancel();
    expect((await iso.state()).source).toBeNull();
  });

  it('asks in a VLAN when one is given, with an ISO 9.3 or newer', async () => {
    const iso = make();
    await iso.upload(Readable.from([OLD]), OLD.length);
    expect(() => iso.build('https://192.0.2.5:8443', 20)).toThrow('oldIso');
    await iso.upload(Readable.from([ISO]), ISO.length);
    expect(() => iso.build('https://192.0.2.5:8443', 0)).toThrow('input');
    expect(() => iso.build('https://192.0.2.5:8443', 4095)).toThrow('input');
    iso.build('https://192.0.2.5:8443', 20);
    const s = await settle(iso);
    expect(s.built).toMatchObject({ vlan: 20, from: 'proxmox-ve_9.3-1.iso' });
    const given = readFileSync(args, 'utf8').split('\n');
    expect(given.slice(given.indexOf('--vlan-id'), given.indexOf('--vlan-id') + 2)).toEqual([
      '--vlan-id',
      '20',
    ]);
  });

  it('shows what the tool said when the build fails', async () => {
    const iso = make();
    await iso.upload(Readable.from([ISO]), ISO.length);
    process.env.FAIL_TOOL = '1';
    try {
      iso.build('https://pve-setup.home.arpa');
      const s = await settle(iso);
      expect(s.job?.error).toBe('xorriso broke');
      expect(s.built).toBeNull();
    } finally {
      delete process.env.FAIL_TOOL;
    }
  });

  it('belongs to the deployment', async () => {
    const iso = make();
    await iso.upload(Readable.from([ISO]), ISO.length);
    active = false;
    await expect(iso.state()).rejects.toThrow('notFound');
    expect(() => iso.file()).toThrow('notFound');
    active = true;
    expect((await iso.state()).source).toBeNull();
  });
});

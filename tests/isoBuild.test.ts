// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import type { ProjectLabel } from '../src/lib/ownNumbers.ts';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { IsoBuilder, offeredIsos } from '../service/isoBuild.ts';
import { IsoStore } from '../service/isoStore.ts';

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

/** As in Proxmox VE 9.3 after its tool has prepared it; shortened. */
const MENU = `if [ -f auto-installer-mode.toml ]; then
    menuentry 'Install Proxmox VE (Automated)' --class debian {
        echo 'Loading Proxmox VE Automatic Installer ...'
        linux /boot/linux26 ro ramdisk_size=16777216 rw quiet splash=silent proxmox-start-auto-installer
        echo 'Loading initial ramdisk ...'
        initrd /boot/initrd.img
    }
fi
menuentry 'Install Proxmox VE (Graphical)' --class debian {
    linux /boot/linux26 ro ramdisk_size=16777216 rw quiet splash=silent
    initrd /boot/initrd.img
}
`;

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
printf '%s\\n' "$@" "TMPDIR=$TMPDIR" > '${args}'
out=; prev=
for a in "$@"; do [ "$prev" = --output ] && out=$a; prev=$a; done
[ -n "$FAIL_TOOL" ] && { echo "xorriso broke" >&2; exit 3; }
cp "$2" "$out"
`,
  );
  chmodSync(tool, 0o755);
  // Stands in for xorriso: hands out the start menu, and keeps what is added to the ISO.
  const packer = join(dir, 'packer.sh');
  const menu = join(dir, 'menu');
  const added = join(dir, 'added');
  mkdirSync(added);
  writeFileSync(menu, MENU);
  writeFileSync(
    packer,
    `#!/bin/sh
[ -n "$FAIL_PACKER" ] && { echo "cannot write" >&2; exit 5; }
while [ $# -gt 0 ]; do
  case "$1" in
    -extract) cp '${menu}' "$3"; chmod 444 "$3"; shift 2 ;;
    -map) cp "$2" "${added}/$(basename "$3")"; shift 2 ;;
  esac
  shift
done
`,
  );
  chmodSync(packer, 0o755);
  let active = true;
  let lists = 0;
  let sums: string | null = SUMS;
  let served = ISO;
  const logs: string[] = [];
  const storeDir = join(dir, 'isos');
  const newStore = () =>
    new IsoStore(storeDir, (l) => logs.push(l), {
      fetchText: async () => {
        lists++;
        if (sums === null) throw new Error('offline');
        return sums;
      },
      fetchFile: async (url) => {
        expect(url).toBe('https://enterprise.proxmox.com/iso/proxmox-ve_9.3-1.iso');
        return { body: Readable.from([served]), size: served.length };
      },
    });
  let store = newStore();
  let label: ProjectLabel | null = null;
  const make = (t = tool, of = join(dir, 'one')) =>
    new IsoBuilder(
      of,
      store,
      {
        active: () => active,
        token: () => 'strataprox:secret',
        fingerprint: () => 'AB:CD',
        label: () => label,
      },
      (l) => logs.push(l),
      { tool: t, packer },
    );
  const settle = async (iso: IsoBuilder) => {
    for (let i = 0; i < 200; i++) {
      const s = await iso.state();
      const loading = s.job && !s.job.error && s.job.done <= s.job.total;
      if (!loading && !s.building?.running && !s.stored.some((x) => x.sha256 === null)) return s;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('never ended');
  };

  it('says so when the tool is missing', async () => {
    const s = await make(join(dir, 'none')).state();
    expect(s).toMatchObject({ tool: false, offered: null, stored: [], built: null });
    expect(lists).toBe(0);
  });

  it('downloads and checks into the store, builds from it and keeps it', async () => {
    const iso = make();
    expect((await iso.state()).offered?.[1]?.name).toBe('proxmox-ve_9.3-1.iso');
    await expect(iso.download('proxmox-ve_9.1-1.iso')).rejects.toThrow('input');
    await iso.download('proxmox-ve_9.3-1.iso');
    let s = await settle(iso);
    expect(s.stored).toEqual([
      expect.objectContaining({
        name: 'proxmox-ve_9.3-1.iso',
        sha256: sha(ISO),
        verified: true,
        size: ISO.length,
      }),
    ]);
    // Kept: not downloaded twice.
    await expect(iso.download('proxmox-ve_9.3-1.iso')).rejects.toThrow('exists');
    expect(() => iso.build('proxmox-ve_9.3-1.iso', 'http://192.0.2.5:8443')).toThrow('address');
    expect(() => iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443/x')).toThrow('address');
    expect(() => iso.build('../etc/passwd', 'https://192.0.2.5:8443')).toThrow('notFound');
    iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443');
    s = await settle(iso);
    expect(s.building).toBeNull();
    expect(readFileSync(args, 'utf8').split('\n')).toEqual([
      'prepare-iso',
      join(storeDir, 'proxmox-ve_9.3-1.iso'),
      '--fetch-from',
      'http',
      '--url',
      'https://192.0.2.5:8443/install/answer',
      '--cert-fingerprint',
      'AB:CD',
      '--answer-auth-token',
      'strataprox:secret',
      '--output',
      join(dir, 'one', 'iso', 'proxmox-ve-strataprox.iso'),
      // Not /tmp: the container's root is read-only.
      `TMPDIR=${join(dir, 'one', 'iso', 'tmp')}`,
      '',
    ]);
    expect(s.stored.map((x) => x.name)).toEqual(['proxmox-ve_9.3-1.iso']);
    expect(s.built).toMatchObject({
      vlan: null,
      name: 'proxmox-ve_9.3-1-strataprox.iso',
      size: ISO.length,
      url: 'https://192.0.2.5:8443',
      from: 'proxmox-ve_9.3-1.iso',
      reads: true,
    });
    // Only the entry that installs by itself reads first.
    const lines = readFileSync(join(added, 'grub.cfg'), 'utf8').split('\n');
    expect(lines.filter((l) => /rdinit|strataprox/.test(l)).map((l) => l.trim())).toEqual([
      'linux /boot/linux26 ro ramdisk_size=16777216 rw quiet splash=silent proxmox-start-auto-installer rdinit=/strataprox/init',
      'initrd /boot/initrd.img /boot/strataprox.img',
    ]);
    const image = gunzipSync(readFileSync(join(added, 'strataprox.img'))).toString('latin1');
    expect(image).toContain(
      '{"host":"192.0.2.5","port":8443,"token":"strataprox:secret","fingerprint":"abcd"}',
    );
    // Named after the project, as that is called now.
    label = { code: '10001-100001', name: 'New site' };
    expect((await iso.state()).built!.name).toBe('proxmox-ve_9.3-1_10001-100001_new-site.iso');
    const named = iso.file();
    named.stream.destroy();
    expect(named.name).toBe('proxmox-ve_9.3-1_10001-100001_new-site.iso');
    label = null;
    // Still offered after StrataProx restarts.
    expect((await make().state()).built).toEqual(s.built);
    const file = iso.file();
    const chunks: Buffer[] = [];
    for await (const c of file.stream) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks)).toEqual(ISO);
    // The list is fetched once an hour, not on every look.
    expect(lists).toBe(1);
  });

  it('serves every deployment, also after one ended, until removed', async () => {
    const other = make(tool, join(dir, 'two'));
    expect((await other.state()).stored.map((x) => x.name)).toEqual(['proxmox-ve_9.3-1.iso']);
    active = false;
    await expect(other.state()).rejects.toThrow('notFound');
    active = true;
    store = newStore();
    const again = make(tool, join(dir, 'two'));
    expect((await again.state()).stored).toHaveLength(1);
    // Not while a build reads it.
    const release = store.hold('proxmox-ve_9.3-1.iso');
    expect(() => again.remove('proxmox-ve_9.3-1.iso')).toThrow('busy');
    release();
    again.remove('proxmox-ve_9.3-1.iso');
    expect((await again.state()).stored).toEqual([]);
    expect(() => again.remove('proxmox-ve_9.3-1.iso')).toThrow('notFound');
  });

  it('refuses a download that differs from Proxmox’s list', async () => {
    const iso = make();
    served = OTHER;
    await iso.download('proxmox-ve_9.3-1.iso');
    const s = await settle(iso);
    served = ISO;
    expect(s.job?.error).toMatch(/checksum/);
    expect(s.stored).toEqual([]);
    expect(existsSync(join(storeDir, '.download.part'))).toBe(false);
  });

  it('takes an upload that is on the list, or unchecked when the list cannot be fetched', async () => {
    const iso = make();
    await expect(iso.upload(Readable.from([OTHER]), OTHER.length)).rejects.toThrow('unknownIso');
    await iso.upload(Readable.from([ISO]), ISO.length);
    expect((await iso.state()).stored).toEqual([
      expect.objectContaining({ name: 'proxmox-ve_9.3-1.iso', verified: true }),
    ]);
    sums = null;
    store = newStore();
    const offline = make();
    await offline.upload(Readable.from([OTHER]), OTHER.length);
    expect((await offline.state()).stored).toContainEqual(
      expect.objectContaining({
        name: `proxmox-ve-upload-${sha(OTHER).slice(0, 12)}.iso`,
        verified: false,
        sha256: sha(OTHER),
      }),
    );
    sums = SUMS;
    store = newStore();
    offline.remove(`proxmox-ve-upload-${sha(OTHER).slice(0, 12)}.iso`);
  });

  it('checks and names an ISO copied in by hand, and one kept from before', async () => {
    writeFileSync(join(storeDir, 'copied.iso'), OLD);
    // Before the store, it lay in the deployment's folder.
    mkdirSync(join(dir, 'three', 'iso'), { recursive: true });
    writeFileSync(join(dir, 'three', 'iso', 'source.iso'), OTHER);
    const iso = make(tool, join(dir, 'three'));
    expect(existsSync(join(dir, 'three', 'iso', 'source.iso'))).toBe(false);
    const s = await settle(iso);
    expect(s.stored).toContainEqual(
      expect.objectContaining({ name: 'proxmox-ve_9.2-1.iso', verified: true, sha256: sha(OLD) }),
    );
    expect(s.stored).toContainEqual(
      expect.objectContaining({ verified: false, sha256: sha(OTHER) }),
    );
    for (const x of s.stored) if (x.name !== 'proxmox-ve_9.3-1.iso') iso.remove(x.name);
  });

  it('asks in a VLAN when one is given, with an ISO 9.3 or newer', async () => {
    const iso = make();
    await iso.upload(Readable.from([OLD]), OLD.length);
    expect(() => iso.build('proxmox-ve_9.2-1.iso', 'https://192.0.2.5:8443', 20)).toThrow('oldIso');
    expect(() => iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443', 0)).toThrow('input');
    expect(() => iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443', 4095)).toThrow(
      'input',
    );
    iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443', 20);
    const s = await settle(iso);
    expect(s.built).toMatchObject({ vlan: 20, from: 'proxmox-ve_9.3-1.iso' });
    const given = readFileSync(args, 'utf8').split('\n');
    expect(given.slice(given.indexOf('--vlan-id'), given.indexOf('--vlan-id') + 2)).toEqual([
      '--vlan-id',
      '20',
    ]);
  });

  it('leaves the ISO as it is when its start menu is another one, and says so', async () => {
    writeFileSync(menu, MENU.replace('proxmox-start-auto-installer', 'something-new'));
    rmSync(join(added, 'grub.cfg'));
    const iso = make();
    iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443');
    const s = await settle(iso);
    writeFileSync(menu, MENU);
    expect(s.built).toMatchObject({ from: 'proxmox-ve_9.3-1.iso' });
    expect(s.built).not.toHaveProperty('reads');
    expect(existsSync(join(added, 'grub.cfg'))).toBe(false);
  });

  it('offers no half ISO when the reading cannot be added', async () => {
    process.env.FAIL_PACKER = '1';
    const iso = make();
    iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443');
    const s = await settle(iso);
    delete process.env.FAIL_PACKER;
    expect(s.building?.error).toBe('cannot write');
    expect(s.built).toBeNull();
    expect(existsSync(join(dir, 'one', 'iso', 'proxmox-ve-strataprox.iso'))).toBe(false);
  });

  it('shows what the tool said when the build fails', async () => {
    const iso = make();
    process.env.FAIL_TOOL = '1';
    try {
      iso.build('proxmox-ve_9.3-1.iso', 'https://pve-setup.home.arpa');
      const s = await settle(iso);
      expect(s.building).toEqual({
        running: false,
        from: 'proxmox-ve_9.3-1.iso',
        error: 'xorriso broke',
      });
      expect(s.built).toBeNull();
      // Nothing holds the ISO any more.
      expect(() => store.hold('proxmox-ve_9.3-1.iso')()).not.toThrow();
    } finally {
      delete process.env.FAIL_TOOL;
    }
  });

  it('belongs to the deployment', async () => {
    const iso = make();
    iso.build('proxmox-ve_9.3-1.iso', 'https://192.0.2.5:8443');
    await settle(iso);
    active = false;
    await expect(iso.state()).rejects.toThrow('notFound');
    expect(() => iso.file()).toThrow('notFound');
    active = true;
    expect((await iso.state()).built).toBeNull();
    expect((await iso.state()).stored).toHaveLength(2);
  });
});

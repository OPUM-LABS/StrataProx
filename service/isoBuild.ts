// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Ended } from './activity.ts';
import { isoName, type ProjectLabel } from '../src/lib/ownNumbers.ts';
import { spawn, spawnSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { vlanReady, type IsoState } from '../src/lib/serviceTypes.ts';
import type { IsoStore } from './isoStore.ts';
import { hasRoom } from './privateFile.ts';
import { GRUB_CONFIG, menuWithReader, READER_IMAGE, readerImage } from './readerIso.ts';
import { ServiceError } from './servers.ts';

/**
 * Builds the installer ISO in the service (PLAN.md v2.0 item 6), so nobody needs a Proxmox or
 * Debian machine first: from a Proxmox VE ISO of the store it runs
 * `proxmox-auto-install-assistant prepare-iso` with the service's address, fingerprint and the
 * project's token, and adds what reads a machine first (readerIso.ts). The built ISO is offered for
 * download with a login; it lives in the folder of the deployment, or of the reading before there
 * is one, and goes with it, while the Proxmox VE ISO stays in the store.
 */

export { ISO_SERVER, offeredIsos } from './isoStore.ts';
const TOOL = 'proxmox-auto-install-assistant';
/** Comes with it: it packs the ISO for Proxmox's tool too. */
const PACKER = 'xorriso';
const OUTPUT = 'proxmox-ve-strataprox.iso';
/** What the built ISO was made from, so the page still offers it after a restart. */
const BUILT = 'built.json';

export interface IsoInputs {
  /** The deployment's token and the certificate fingerprint, from AutoInstall. */
  token: () => string;
  fingerprint: () => string;
  /** Whether there is a deployment; the ISO belongs to it. */
  active: () => boolean;
  /** Whose it is; none in most tests. */
  label?: (() => ProjectLabel | null) | undefined;
}

export class IsoBuilder {
  /** Says that a build begins; none in most tests. */
  begin: ((name: string) => Ended) | null = null;
  private readonly dir: string;
  private readonly store: IsoStore;
  private readonly inputs: IsoInputs;
  private readonly log: (line: string) => void;
  private readonly tool: string;
  private readonly packer: string;
  private building: IsoState['building'] = null;
  private built: IsoState['built'] = null;

  constructor(
    dir: string,
    store: IsoStore,
    inputs: IsoInputs,
    log: (line: string) => void,
    { tool = TOOL, packer = PACKER }: { tool?: string; packer?: string } = {},
  ) {
    this.dir = join(dir, 'iso');
    this.store = store;
    // Before the store, the Proxmox VE ISO lay in the deployment's folder.
    store.adopt(join(this.dir, 'source.iso'));
    this.inputs = inputs;
    this.log = log;
    this.tool = tool;
    this.packer = packer;
    this.look();
  }

  /** What was built before, as it lies in the folder. */
  private look() {
    try {
      this.built = existsSync(join(this.dir, OUTPUT))
        ? (JSON.parse(readFileSync(join(this.dir, BUILT), 'utf8')) as IsoState['built'])
        : null;
    } catch {
      this.built = null;
    }
  }

  /** Takes over the ISO another one built with the same token; its stick goes on working. */
  takeFrom(other: IsoBuilder) {
    if (other.busy || !other.built || !existsSync(join(other.dir, OUTPUT))) return;
    rmSync(this.dir, { recursive: true, force: true });
    renameSync(other.dir, this.dir);
    other.built = null;
    this.look();
  }

  get busy(): boolean {
    return this.building?.running ?? false;
  }

  /** Whether the tool is installed here (only for 64-bit Intel/AMD). */
  private hasTool(): boolean {
    const r = spawnSync(this.tool, ['--version'], { stdio: 'ignore', timeout: 10_000 });
    return r.error === undefined;
  }

  /** Forgets what belonged to an ended deployment. */
  private check() {
    if (this.inputs.active()) return;
    this.built = null;
    this.building = null;
    throw new ServiceError('notFound');
  }

  async state(): Promise<IsoState> {
    this.check();
    if (this.built && !existsSync(join(this.dir, OUTPUT))) this.built = null;
    const tool = this.hasTool();
    return {
      tool,
      offered: tool ? await this.store.offered() : null,
      ...this.store.state(),
      building: this.building,
      built: this.built && { ...this.built, name: this.name(this.built.from) },
    };
  }
  /** With the numbers and the name of now: the file is only named when it is downloaded. */
  private name = (from: string) => isoName(from, this.inputs.label?.() ?? null);

  download(name: string) {
    this.check();
    return this.store.download(name);
  }

  upload(body: Readable, size: number) {
    this.check();
    return this.store.upload(body, size);
  }

  remove(name: string) {
    this.check();
    this.store.remove(name);
  }

  cancel() {
    this.check();
    this.store.cancel();
  }

  /**
   * Builds the ISO for the deployment from the stored ISO `name`. `base` is the address the
   * installer reaches the service at, as https://host[:port]; `vlan` the tag of the network the
   * installer asks in, when the port it boots from carries it tagged (prepare-iso --vlan-id,
   * Proxmox VE 9.3 and newer).
   */
  build(name: string, base: string, vlan: number | null = null): void {
    this.check();
    const source = this.store.file(name);
    if (!source) throw new ServiceError('notFound');
    if (vlan !== null && !(Number.isInteger(vlan) && vlan >= 1 && vlan <= 4094))
      throw new ServiceError('input');
    if (vlan !== null && !vlanReady(name)) throw new ServiceError('oldIso');
    const at = /^https:\/\/([A-Za-z0-9.-]{1,253}|\[[0-9a-fA-F:]{2,45}\])(:\d{1,5})?$/.exec(base);
    if (!at) throw new ServiceError('address');
    if (!this.hasTool()) throw new ServiceError('noTool');
    if (this.busy) throw new ServiceError('busy');
    // The tool writes its temporary files there too: the container's root is read-only.
    const tmp = join(this.dir, 'tmp');
    mkdirSync(tmp, { recursive: true, mode: 0o700 });
    if (!hasRoom(tmp, statSync(source).size)) throw new ServiceError('noRoom');
    const out = join(this.dir, OUTPUT);
    rmSync(out, { force: true });
    rmSync(join(this.dir, BUILT), { force: true });
    this.built = null;
    this.building = { running: true, from: name, error: null };
    const ended = this.begin?.(name);
    const release = this.store.hold(name);
    const args = [
      'prepare-iso',
      source,
      '--fetch-from',
      'http',
      '--url',
      `${base}/install/answer`,
      '--cert-fingerprint',
      this.inputs.fingerprint(),
      '--answer-auth-token',
      this.inputs.token(),
      ...(vlan === null ? [] : ['--vlan-id', String(vlan)]),
      '--output',
      out,
    ];
    const child = spawn(this.tool, args, {
      cwd: this.dir,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, TMPDIR: tmp },
    });
    let errors = '';
    const fail = (e: Error) => {
      release();
      rmSync(tmp, { recursive: true, force: true });
      this.building = { running: false, from: name, error: e.message.slice(0, 300) || 'failed' };
      ended?.('failed', e.message);
      this.log(`ISO build failed: ${e.message}`);
    };
    child.stderr.on('data', (c: Buffer) => (errors = `${errors}${c.toString()}`.slice(-2000)));
    child.on('error', fail);
    child.on('close', async (code) => {
      if (code !== 0 || !existsSync(out)) return fail(new Error(errors.trim() || `exit ${code}`));
      let reads: boolean;
      try {
        reads = await this.addReader(out, tmp, base, vlan);
      } catch (e) {
        rmSync(out, { force: true });
        return fail(e as Error);
      }
      release();
      rmSync(tmp, { recursive: true, force: true });
      this.building = null;
      this.built = {
        name: this.name(name),
        size: statSync(out).size,
        at: new Date().toISOString(),
        url: base,
        vlan,
        from: name,
        ...(reads && { reads }),
      };
      ended?.('done');
      this.log(`ISO built from ${name} for ${base}${vlan ? ` in VLAN ${vlan}` : ''}`);
      try {
        writeFileSync(join(this.dir, BUILT), JSON.stringify(this.built), { mode: 0o600 });
      } catch (e) {
        this.log(`The built ISO is only known until the next start: ${String(e)}`);
      }
    });
  }

  /** Lets the ISO read a machine first. False when its start menu is another one than is known. */
  private async addReader(out: string, tmp: string, base: string, vlan: number | null) {
    const menu = join(tmp, 'grub.cfg');
    await this.pack(['-osirrox', 'on', '-indev', out, '-extract', GRUB_CONFIG, menu], tmp);
    const text = menuWithReader(readFileSync(menu, 'utf8'));
    if (text === null) {
      this.log(
        'This ISO starts in another way than is known: it installs, but reads nothing first',
      );
      return false;
    }
    const { hostname, port } = new URL(base);
    const image = join(tmp, 'strataprox.img');
    const files = { [menu]: text, [image]: readerImage({
      host: hostname.replace(/^\[|\]$/g, ''),
      port: Number(port || 443),
      token: this.inputs.token(),
      fingerprint: this.inputs.fingerprint(),
      vlan,
      label: this.inputs.label?.() ?? null,
    }) }; // prettier-ignore
    for (const [path, data] of Object.entries(files)) {
      // As it came out of the ISO it cannot be written.
      rmSync(path, { force: true });
      writeFileSync(path, data, { mode: 0o600 });
    }
    // Added at the end of the ISO, as Proxmox's tool does it: the start of it stays signed.
    const add = ['-map', image, READER_IMAGE, '-map', menu, GRUB_CONFIG];
    await this.pack(['-boot_image', 'any', 'keep', '-dev', out, ...add], tmp);
    return true;
  }

  private pack(args: string[], tmp: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env, TMPDIR: tmp };
      const child = spawn(this.packer, args, { cwd: tmp, stdio: ['ignore', 'ignore', 'pipe'], env }); // prettier-ignore
      let said = '';
      child.stderr.on('data', (c: Buffer) => (said = `${said}${c.toString()}`.slice(-2000)));
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(said.trim().slice(-300) || `exit ${code}`)),
      );
    });
  }

  /** The built ISO, to send to the browser. */
  file(): { stream: Readable; size: number; name: string } {
    this.check();
    const out = join(this.dir, OUTPUT);
    if (!this.built || !existsSync(out)) throw new ServiceError('notFound');
    return {
      stream: createReadStream(out),
      size: statSync(out).size,
      name: this.name(this.built.from),
    };
  }
}

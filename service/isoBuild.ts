import type { Ended } from './activity.ts';
import { spawn, spawnSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { vlanReady, type IsoState } from '../src/lib/serviceTypes.ts';
import type { IsoStore } from './isoStore.ts';
import { hasRoom } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * Builds the installer ISO in the service (PLAN.md v2.0 item 6), so nobody needs a Proxmox or
 * Debian machine first: from a Proxmox VE ISO of the store it runs
 * `proxmox-auto-install-assistant prepare-iso` with the service's address, fingerprint and the
 * deployment's token. The built ISO is offered for download with a login; it lives in the
 * deployment's folder and goes with it, while the Proxmox VE ISO stays in the store.
 */

export { ISO_SERVER, offeredIsos } from './isoStore.ts';
const TOOL = 'proxmox-auto-install-assistant';
const OUTPUT = 'proxmox-ve-strataprox.iso';
/** What the built ISO was made from, so the page still offers it after a restart. */
const BUILT = 'built.json';

export interface IsoInputs {
  /** The deployment's token and the certificate fingerprint, from AutoInstall. */
  token: () => string;
  fingerprint: () => string;
  /** Whether there is a deployment; the ISO belongs to it. */
  active: () => boolean;
}

export class IsoBuilder {
  /** Says that a build begins; none in most tests. */
  begin: ((name: string) => Ended) | null = null;
  private readonly dir: string;
  private readonly store: IsoStore;
  private readonly inputs: IsoInputs;
  private readonly log: (line: string) => void;
  private readonly tool: string;
  private building: IsoState['building'] = null;
  private built: IsoState['built'] = null;

  constructor(
    dir: string,
    store: IsoStore,
    inputs: IsoInputs,
    log: (line: string) => void,
    { tool = TOOL }: { tool?: string } = {},
  ) {
    this.dir = join(dir, 'iso');
    this.store = store;
    // Before the store, the Proxmox VE ISO lay in the deployment's folder.
    store.adopt(join(this.dir, 'source.iso'));
    this.inputs = inputs;
    this.log = log;
    this.tool = tool;
    try {
      if (existsSync(join(this.dir, OUTPUT)))
        this.built = JSON.parse(readFileSync(join(this.dir, BUILT), 'utf8')) as IsoState['built'];
    } catch {
      this.built = null;
    }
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
      built: this.built,
    };
  }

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
    if (this.building?.running) throw new ServiceError('busy');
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
    child.on('close', (code) => {
      if (code !== 0 || !existsSync(out)) return fail(new Error(errors.trim() || `exit ${code}`));
      release();
      rmSync(tmp, { recursive: true, force: true });
      this.building = null;
      this.built = {
        name: `${name.replace(/\.iso$/, '')}-strataprox.iso`,
        size: statSync(out).size,
        at: new Date().toISOString(),
        url: base,
        vlan,
        from: name,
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

  /** The built ISO, to send to the browser. */
  file(): { stream: Readable; size: number; name: string } {
    this.check();
    const out = join(this.dir, OUTPUT);
    if (!this.built || !existsSync(out)) throw new ServiceError('notFound');
    return { stream: createReadStream(out), size: statSync(out).size, name: this.built.name };
  }
}

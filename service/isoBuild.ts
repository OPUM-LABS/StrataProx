import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { vlanReady, type IsoState } from '../src/lib/serviceTypes.ts';
import { ServiceError } from './servers.ts';

/**
 * Builds the installer ISO in the service (PLAN.md v2.0 item 6), so nobody needs a Proxmox or
 * Debian machine first: it downloads a Proxmox VE ISO and checks it against Proxmox's
 * SHA-256 list (or takes an upload), then runs `proxmox-auto-install-assistant prepare-iso`
 * with the service's address, fingerprint and token. The built ISO is offered for download
 * with a login; everything lives in the deployment's folder and goes with it.
 */

export const ISO_SERVER = 'https://enterprise.proxmox.com/iso';
const TOOL = 'proxmox-auto-install-assistant';
/** The webhook's token came with 9.2. */
const MIN_VERSION = [9, 2] as const;
const NAME = /^proxmox-ve_(\d+)\.(\d+)-(\d+)\.iso$/;
const OUTPUT = 'proxmox-ve-strataprox.iso';
/** An ISO is about 1.6 GB; more is not one. */
const MAX_SIZE = 8 * 1024 ** 3;
const LIST_FOR = 3600_000;

export interface IsoInputs {
  /** The deployment's token and the certificate fingerprint, from AutoInstall. */
  token: () => string;
  fingerprint: () => string;
  /** Whether there is a deployment; the ISO belongs to it. */
  active: () => boolean;
}

interface Source {
  file: string;
  name: string;
  sha256: string;
  verified: boolean;
  size: number;
}

/** A Proxmox VE ISO for 64-bit Intel/AMD, 9.2 or newer, from a line of SHA256SUMS. */
export function offeredIsos(sums: string): { name: string; sha256: string }[] {
  return sums
    .split('\n')
    .map((l) => /^([0-9a-f]{64})\s+\*?(\S+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ sha256: m[1]!, name: m[2]!, v: NAME.exec(m[2]!) }))
    .filter(
      (x) =>
        x.v &&
        (Number(x.v[1]) > MIN_VERSION[0] ||
          (Number(x.v[1]) === MIN_VERSION[0] && Number(x.v[2]) >= MIN_VERSION[1])),
    )
    .sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))
    .map(({ name, sha256 }) => ({ name, sha256 }));
}

export class IsoBuilder {
  private readonly dir: string;
  private readonly inputs: IsoInputs;
  private readonly log: (line: string) => void;
  private readonly fetchText: (url: string) => Promise<string>;
  private readonly fetchFile: (url: string) => Promise<{ body: Readable; size: number }>;
  private readonly tool: string;
  private listed: { at: number; isos: { name: string; sha256: string }[] | null } | null = null;
  private source: Source | null = null;
  private job: IsoState['job'] = null;
  private stop: AbortController | null = null;
  private built: IsoState['built'] = null;

  constructor(
    dir: string,
    inputs: IsoInputs,
    log: (line: string) => void,
    {
      fetchText = async (url) => {
        const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error(`${r.status}`);
        return r.text();
      },
      fetchFile = async (url) => {
        const r = await fetch(url);
        if (!r.ok || !r.body) throw new Error(`${r.status}`);
        return {
          body: Readable.fromWeb(r.body as import('node:stream/web').ReadableStream),
          size: Number(r.headers.get('content-length') ?? 0),
        };
      },
      tool = TOOL,
    }: {
      fetchText?: (url: string) => Promise<string>;
      fetchFile?: (url: string) => Promise<{ body: Readable; size: number }>;
      tool?: string;
    } = {},
  ) {
    this.dir = join(dir, 'iso');
    this.inputs = inputs;
    this.log = log;
    this.fetchText = fetchText;
    this.fetchFile = fetchFile;
    this.tool = tool;
  }

  /** Whether the tool is installed here (only for 64-bit Intel/AMD). */
  private hasTool(): boolean {
    const r = spawnSync(this.tool, ['--version'], { stdio: 'ignore', timeout: 10_000 });
    return r.error === undefined;
  }

  /** The ISOs Proxmox offers, newest first; null when the list could not be fetched. */
  private async offered(): Promise<{ name: string; sha256: string }[] | null> {
    if (this.listed && Date.now() - this.listed.at < LIST_FOR) return this.listed.isos;
    let isos: { name: string; sha256: string }[] | null = null;
    try {
      isos = offeredIsos(await this.fetchText(`${ISO_SERVER}/SHA256SUMS`));
    } catch (e) {
      this.log(`ISO list not fetched: ${(e as Error).message}`);
    }
    this.listed = { at: Date.now(), isos };
    return isos;
  }

  /** Forgets what belonged to an ended deployment. */
  private check() {
    if (this.inputs.active()) return;
    this.stop?.abort();
    this.source = null;
    this.built = null;
    this.job = null;
    throw new ServiceError('notFound');
  }

  async state(): Promise<IsoState> {
    this.check();
    if (this.source && !existsSync(this.source.file)) this.source = null;
    if (this.built && !existsSync(join(this.dir, OUTPUT))) this.built = null;
    const tool = this.hasTool();
    return {
      tool,
      offered: tool ? await this.offered() : null,
      source: this.source && {
        name: this.source.name,
        sha256: this.source.sha256,
        verified: this.source.verified,
        size: this.source.size,
      },
      job: this.job,
      built: this.built,
    };
  }

  private begin(kind: 'download' | 'upload' | 'build', total: number) {
    this.check();
    if (this.job && !this.job.error && this.job.done < this.job.total + 1)
      throw new ServiceError('busy');
    this.job = { kind, done: 0, total, error: null };
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  private fail(e: unknown) {
    if (this.job) this.job.error = (e as Error).message.slice(0, 300) || 'failed';
    this.log(`ISO ${this.job?.kind ?? ''} failed: ${(e as Error).message}`);
  }

  private finish() {
    if (this.job) this.job.done = this.job.total + 1;
  }

  /** Writes a stream to a file, counting and hashing it. */
  private async receive(from: Readable, file: string, signal: AbortSignal): Promise<string> {
    const hash = createHash('sha256');
    let size = 0;
    const count = new Transform({
      transform: (chunk: Buffer, _e, done) => {
        size += chunk.length;
        if (size > MAX_SIZE) return done(new Error('too large'));
        hash.update(chunk);
        if (this.job) this.job.done = size;
        done(null, chunk);
      },
    });
    await pipeline(from, count, createWriteStream(file, { mode: 0o600 }), { signal });
    return hash.digest('hex');
  }

  /** Downloads one of the offered ISOs and checks its SHA-256; runs on after the request. */
  async download(name: string): Promise<void> {
    const iso = (await this.offered())?.find((x) => x.name === name);
    if (!iso) throw new ServiceError('input');
    this.begin('download', 0);
    this.stop = new AbortController();
    const signal = this.stop.signal;
    const part = join(this.dir, 'download.part');
    void (async () => {
      try {
        const { body, size } = await this.fetchFile(`${ISO_SERVER}/${iso.name}`);
        if (this.job) this.job.total = size;
        const sha = await this.receive(body, part, signal);
        if (sha !== iso.sha256) throw new Error('checksum differs from Proxmox’s list');
        this.use({ name: iso.name, sha256: sha, verified: true }, part);
        this.finish();
        this.log(`ISO downloaded and checked: ${iso.name}`);
      } catch (e) {
        rmSync(part, { force: true });
        this.fail(e);
      }
    })();
  }

  /** An ISO the browser sends; checked against Proxmox's list when it can be fetched. */
  async upload(body: Readable, size: number): Promise<void> {
    if (!(size > 0 && size <= MAX_SIZE)) throw new ServiceError('input');
    this.begin('upload', size);
    const part = join(this.dir, 'upload.part');
    try {
      const sha = await this.receive(body, part, AbortSignal.timeout(3 * 3600_000));
      const offered = await this.offered();
      const known = offered?.find((x) => x.sha256 === sha);
      if (offered && !known) throw new ServiceError('unknownIso');
      this.use({ name: known?.name ?? 'proxmox-ve.iso', sha256: sha, verified: !!known }, part);
      this.finish();
      this.log(`ISO uploaded: ${known?.name ?? `unchecked, SHA-256 ${sha}`}`);
    } catch (e) {
      rmSync(part, { force: true });
      if (e instanceof ServiceError) {
        this.job = null;
        throw e;
      }
      this.fail(e);
    }
  }

  private use(iso: { name: string; sha256: string; verified: boolean }, part: string) {
    const file = join(this.dir, 'source.iso');
    renameSync(part, file);
    this.source = { ...iso, file, size: statSync(file).size };
    // A new source makes the built one old.
    rmSync(join(this.dir, OUTPUT), { force: true });
    this.built = null;
  }

  /**
   * Builds the ISO for the deployment. `base` is the address the installer reaches the service
   * at, as https://host[:port]; `vlan` the tag of the network the installer asks in, when the
   * port it boots from carries it tagged (prepare-iso --vlan-id, Proxmox VE 9.3 and newer).
   * The source is deleted afterwards: it is not needed any more.
   */
  build(base: string, vlan: number | null = null): void {
    const source = this.source;
    if (!source) throw new ServiceError('notFound');
    if (vlan !== null && !(Number.isInteger(vlan) && vlan >= 1 && vlan <= 4094))
      throw new ServiceError('input');
    if (vlan !== null && !vlanReady(source.name)) throw new ServiceError('oldIso');
    const at = /^https:\/\/([A-Za-z0-9.-]{1,253}|\[[0-9a-fA-F:]{2,45}\])(:\d{1,5})?$/.exec(base);
    if (!at) throw new ServiceError('address');
    if (!this.hasTool()) throw new ServiceError('noTool');
    this.begin('build', 1);
    const out = join(this.dir, OUTPUT);
    rmSync(out, { force: true });
    const args = [
      'prepare-iso',
      source.file,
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
    const child = spawn(this.tool, args, { cwd: this.dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', (c: Buffer) => (errors = `${errors}${c.toString()}`.slice(-2000)));
    child.on('error', (e) => this.fail(e));
    child.on('close', (code) => {
      if (code !== 0 || !existsSync(out))
        return this.fail(new Error(errors.trim() || `exit ${code}`));
      rmSync(source.file, { force: true });
      this.source = null;
      this.built = {
        name: `${source.name.replace(/\.iso$/, '')}-strataprox.iso`,
        size: statSync(out).size,
        at: new Date().toISOString(),
        url: base,
        vlan,
        from: source.name,
      };
      this.finish();
      this.log(`ISO built from ${source.name} for ${base}${vlan ? ` in VLAN ${vlan}` : ''}`);
    });
  }

  /** The built ISO, to send to the browser. */
  file(): { stream: Readable; size: number; name: string } {
    this.check();
    const out = join(this.dir, OUTPUT);
    if (!this.built || !existsSync(out)) throw new ServiceError('notFound');
    return { stream: createReadStream(out), size: statSync(out).size, name: this.built.name };
  }

  /** Stops a download and forgets the source. */
  cancel() {
    this.stop?.abort();
    this.job = null;
    for (const f of ['download.part', 'upload.part', 'source.iso'])
      rmSync(join(this.dir, f), { force: true });
    this.source = null;
  }
}

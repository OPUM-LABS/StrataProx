import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { renderClusterScript } from '../src/engine/clusterScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import type { Locale } from '../src/i18n/types.ts';
import {
  DEPLOY_STEPS,
  splitAddress,
  type Deployment,
  type DeployRun,
  type DeployStep,
  type RefusedCode,
} from '../src/lib/serviceTypes.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { writePrivate } from './login.ts';
import { newSshKey, seal, unseal, type Sealed } from './seal.ts';
import { ServiceError } from './servers.ts';
import { Agent, deployStep, fingerprintOf, isHostKey, scanHostKey } from './ssh.ts';

/**
 * A deployment (PLAN.md v2.0 item 5): the plan it carries out, its key and what was run. One
 * at a time. The scripts are made here from the project, the same ones the app offers for
 * download. So far every step only shows what it would do.
 */

const PASSPHRASE_MIN = 12;
const MAX_LOG = 5 * 1024 * 1024;
const KEEP_RUNS = 50;
const REFUSED: readonly string[] = ['pve', 'host', 'guests', 'cluster'];

interface StoredServer {
  index: number;
  hostname: string;
  address: string;
  hostKey: string | null;
}
interface Stored extends Omit<Deployment, 'open' | 'servers'> {
  version: 1;
  sealed: Sealed;
  servers: StoredServer[];
}
interface Planned {
  project: ProjectData;
  cluster: string;
  servers: StoredServer[];
}

interface Options {
  user?: string;
  /** Only for the tests: where a planned address is reached. */
  reach?: (address: string) => string;
}

/** Checks the project and takes from it whom the deployment is for. */
function plannedIn(text: string): Planned {
  const parsed = parseProjectFile(text);
  if (!parsed.ok) throw new ServiceError('input');
  const { config } = parsed.project;
  if (config.meta.running) throw new ServiceError('running');
  const network = planNetwork(config);
  const servers = allNodes(config).map((n) => ({
    index: n.index,
    hostname: n.hostname,
    address: roleIp(network, 'management', n) ?? '',
    hostKey: null,
  }));
  if (servers.some((s) => !splitAddress(s.address))) throw new ServiceError('addresses');
  const cluster = config.cluster.deployment === 'cluster' ? config.cluster.clusterName : '';
  const names = [...servers.map((s) => s.hostname), ...(cluster ? [cluster] : [])];
  if (names.some((n) => !/^[A-Za-z0-9-]+$/.test(n))) throw new ServiceError('names');
  return { project: parsed.project, cluster, servers };
}

export class Deployments {
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly user: string;
  private readonly reach: (address: string) => string;
  private stored: Stored | null = null;
  private agent: Agent | null = null;
  /** While a passphrase is worked on, so a second request cannot start another agent. */
  private working = false;
  /** By server: one step at a time on each. */
  private readonly running = new Map<number, AbortController>();

  constructor(
    dataDir: string,
    log: (line: string) => void,
    { user = 'root', reach = (a) => a }: Options = {},
  ) {
    this.dir = join(dataDir, 'deploy');
    this.log = log;
    this.user = user;
    this.reach = reach;
    mkdirSync(join(this.dir, 'logs'), { recursive: true, mode: 0o700 });
    try {
      this.stored = JSON.parse(readFileSync(this.file, 'utf8')) as Stored;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    // Steps the service did not see the end of.
    for (const r of this.stored?.runs ?? [])
      if (!r.end) Object.assign(r, { end: new Date().toISOString(), result: 'stopped' });
  }

  private get file() {
    return join(this.dir, 'deployment.json');
  }
  private logFile = (n: number) => join(this.dir, 'logs', `${n}.log`);

  private save() {
    writePrivate(this.file, `${JSON.stringify(this.stored, null, 1)}\n`);
  }

  private get current(): Stored {
    if (!this.stored) throw new ServiceError('notFound');
    return this.stored;
  }

  private server(index: number): StoredServer {
    const s = this.current.servers.find((x) => x.index === index);
    if (!s) throw new ServiceError('notFound');
    return s;
  }

  state(): Deployment | null {
    if (!this.stored) return null;
    const { project, cluster, createdAt, publicKey, servers, runs } = this.stored;
    return {
      ...{ project, cluster, createdAt, publicKey, runs },
      open: this.agent !== null,
      servers: servers.map(({ hostKey, ...s }) => ({
        ...s,
        fingerprint: hostKey && fingerprintOf(hostKey),
      })),
    };
  }

  private async alone(work: () => Promise<void>): Promise<void> {
    if (this.working) throw new ServiceError('busy');
    this.working = true;
    try {
      await work();
    } finally {
      this.working = false;
    }
  }

  create(project: string, passphrase: string): Promise<void> {
    return this.alone(() => this.begin(project, passphrase));
  }

  private async begin(project: string, passphrase: string): Promise<void> {
    if (this.stored) throw new ServiceError('exists');
    const planned = plannedIn(project);
    if (passphrase.length < PASSPHRASE_MIN) throw new ServiceError('short');
    const key = newSshKey();
    const sealed = await seal(key.privateKey, passphrase);
    this.agent = await Agent.start(this.dir, key.privateKey);
    writeFileSync(join(this.dir, 'key.pub'), `${key.publicKey}\n`, { mode: 0o600 });
    this.stored = {
      version: 1,
      project: planned.project.config.meta.name,
      cluster: planned.cluster,
      createdAt: new Date().toISOString(),
      publicKey: key.publicKey,
      sealed,
      servers: planned.servers,
      runs: [],
    };
    this.save();
    this.log(`Deployment started: ${planned.servers.map((s) => s.hostname).join(', ')}`);
  }

  open(passphrase: string): Promise<void> {
    return this.alone(async () => {
      const key = await unseal(this.current.sealed, passphrase);
      if (!key) throw new ServiceError('passphrase');
      if (!this.agent) this.agent = await Agent.start(this.dir, key);
      this.log('Deployment opened');
    });
  }

  close() {
    for (const r of this.running.values()) r.abort();
    this.agent?.stop();
    this.agent = null;
  }

  async scan(index: number): Promise<{ hostKey: string; fingerprint: string }> {
    const { host, port } = splitAddress(this.reach(this.server(index).address))!;
    const hostKey = await scanHostKey(host, port);
    if (!hostKey) throw new ServiceError('noAnswer');
    return { hostKey, fingerprint: fingerprintOf(hostKey) };
  }

  connect(index: number, hostKey: string) {
    const server = this.server(index);
    if (!isHostKey(hostKey)) throw new ServiceError('input');
    server.hostKey = hostKey;
    this.save();
    this.log(`Deployment: ${server.hostname} connected`);
  }

  /** The plan as it is now may differ from the one at the start, but not for whom it is. */
  private script(step: DeployStep, index: number, project: string, locale: Locale): string {
    if (step === 'check') return '';
    const planned = plannedIn(project);
    const whom = (p: { cluster: string; servers: StoredServer[] }) =>
      JSON.stringify([p.cluster, p.servers.map((s) => [s.index, s.hostname, s.address])]);
    if (whom(planned) !== whom(this.current)) throw new ServiceError('differs');
    const { config, servers } = planned.project;
    const network = planNetwork(config);
    if (step === 'cluster') return renderClusterScript(config, network, servers, locale).code;
    const node = allNodes(config).find((n) => n.index === index)!;
    return renderSetupScript(config, network, node, locale).code;
  }

  /** Starts a step; `state()` and `output()` tell how it goes. */
  run(index: number, step: string, project: string, locale: Locale): Promise<void> {
    const known = DEPLOY_STEPS.find((s) => s === step);
    const server = this.server(index);
    if (!known || (known === 'cluster' && index !== this.current.servers[0]!.index))
      throw new ServiceError('input');
    if (!this.agent) throw new ServiceError('closed');
    if (!server.hostKey) throw new ServiceError('input');
    if (this.running.has(index)) throw new ServiceError('busy');
    const script = this.script(known, index, project, locale);

    const stored = this.current;
    const run: DeployRun = {
      n: (stored.runs[0]?.n ?? 0) + 1,
      server: index,
      step: known,
      at: new Date().toISOString(),
      end: null,
      result: null,
      refused: null,
      detail: '',
    };
    stored.runs.unshift(run);
    for (const old of stored.runs.splice(KEEP_RUNS)) rmSync(this.logFile(old.n), { force: true });
    writeFileSync(this.logFile(run.n), '', { mode: 0o600 });
    this.save();
    let size = 0;
    const stop = new AbortController();
    this.running.set(index, stop);
    const command = `${known === 'check' ? 'check' : 'dry-run'} ${server.hostname}`;
    return this.step(server, command, script, stop.signal, (chunk) => {
      size += chunk.length;
      if (size <= MAX_LOG) appendFileSync(this.logFile(run.n), chunk);
    })
      .then((r) => {
        run.end = new Date().toISOString();
        if (stop.signal.aborted) run.result = 'stopped';
        else if (r.refused) {
          run.result = 'refused';
          run.refused = REFUSED.includes(r.refused.code) ? (r.refused.code as RefusedCode) : 'pve';
          run.detail = r.refused.detail.slice(0, 100);
        } else if (r.failure) {
          run.result = r.failure.kind;
          run.detail = r.failure.detail;
        } else run.result = 'ok';
      })
      .catch((e: unknown) => {
        Object.assign(run, { end: new Date().toISOString(), result: 'failed', detail: String(e) });
      })
      .finally(() => {
        this.running.delete(index);
        if (this.stored === stored) this.save();
        this.log(`Deployment: ${known} on ${server.hostname}: ${run.result}`);
      });
  }

  private step(
    server: StoredServer,
    command: string,
    script: string,
    signal: AbortSignal,
    onOutput: (chunk: Buffer) => void,
  ) {
    const { host, port } = splitAddress(this.reach(server.address))!;
    return deployStep(
      this.dir,
      { id: server.hostname, host, port, hostKey: server.hostKey!, user: this.user },
      { file: join(this.dir, 'key.pub'), agent: this.agent!.socket },
      command,
      script,
      onOutput,
      signal,
    );
  }

  stopRun(index: number) {
    this.running.get(index)?.abort();
  }

  /** The output of a run from byte `from` on. */
  output(n: number, from: number): Buffer {
    if (!this.current.runs.some((r) => r.n === n)) throw new ServiceError('notFound');
    const size = statSync(this.logFile(n)).size;
    if (!Number.isSafeInteger(from) || from < 0 || from >= size) return Buffer.alloc(0);
    const out = Buffer.alloc(size - from);
    const fd = openSync(this.logFile(n), 'r');
    try {
      readSync(fd, out, 0, out.length, from);
    } finally {
      closeSync(fd);
    }
    return out;
  }

  /**
   * Takes the key off every connected server and forgets the deployment. Returns the servers
   * where that failed; then nothing is forgotten, unless `force`.
   */
  async end(force: boolean): Promise<string[]> {
    const stored = this.current;
    if (this.running.size > 0 || this.working) throw new ServiceError('busy');
    const connected = stored.servers.filter((s) => s.hostKey);
    if (!force && connected.length > 0 && !this.agent) throw new ServiceError('closed');
    const left: string[] = [];
    for (const s of this.agent ? connected : []) {
      const signal = AbortSignal.timeout(30_000);
      const r = await this.step(s, `remove ${s.hostname}`, '', signal, () => undefined);
      // Not accepted any more: somebody removed the key on the server.
      if (r.code !== 0 && r.failure?.kind !== 'denied') left.push(s.hostname);
    }
    if (left.length > 0 && !force) return left;
    this.close();
    this.stored = null;
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(join(this.dir, 'logs'), { recursive: true, mode: 0o700 });
    this.log('Deployment ended, its key is deleted');
    return left;
  }
}

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import {
  splitAddress,
  type ServiceErrorCode,
  type ServiceServer,
  type ServiceState,
} from '../src/lib/serviceTypes.ts';
import { writePrivate } from './login.ts';
import {
  fingerprintOf,
  isHostKey,
  readKey,
  readServer,
  runWithPassword,
  scanHostKey,
} from './ssh.ts';

/**
 * The servers that may be read (PLAN.md v2.0 item 3): `servers.json` with their confirmed
 * host keys, and the newest read of each in `reads/`. A failed read never replaces a good one.
 */

interface Stored extends Omit<ServiceServer, 'fingerprint' | 'reading' | 'outdated'> {
  hostKey: string;
  /** SHA-256 of the collector that made the newest read. */
  collector: string;
}

const MAX_SERVERS = 100;
const CURRENT = createHash('sha256').update(COLLECTOR_SCRIPT).digest('hex');

export class ServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Name and number of servers in what the collector printed, or null if it is no such file. */
function describe(text: string): { name: string; servers: number; failed: number } | null {
  try {
    const d = JSON.parse(text) as Record<string, unknown>;
    if (d.strataprox === 'collector') {
      const system = d.system as { hostname?: unknown } | undefined;
      return { name: String(system?.hostname ?? ''), servers: 1, failed: 0 };
    }
    if (d.strataprox === 'collector-bundle' && Array.isArray(d.servers))
      return {
        name: String(d.name ?? ''),
        servers: d.servers.length,
        failed: Array.isArray(d.errors) ? d.errors.length : 0,
      };
  } catch {
    // Not JSON.
  }
  return null;
}

export class Servers {
  private readonly dataDir: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly user: string;
  private readonly running = new Map<string, AbortController>();
  private list: Stored[];

  /** `user` is another one than root only in the tests. */
  constructor(
    dataDir: string,
    log: (line: string) => void,
    { now = Date.now, user = 'root' }: { now?: () => number; user?: string } = {},
  ) {
    this.dataDir = dataDir;
    this.log = log;
    this.now = now;
    this.user = user;
    mkdirSync(join(dataDir, 'reads'), { recursive: true, mode: 0o700 });
    try {
      this.list = JSON.parse(readFileSync(join(dataDir, 'servers.json'), 'utf8')) as Stored[];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      this.list = [];
    }
  }

  private save() {
    writePrivate(join(this.dataDir, 'servers.json'), `${JSON.stringify(this.list, null, 1)}\n`);
  }

  private get(id: string): Stored {
    const server = this.list.find((s) => s.id === id);
    if (!server) throw new ServiceError('notFound');
    return server;
  }

  private path = (id: string) => join(this.dataDir, 'reads', `${id}.json`);

  state(): ServiceState {
    return {
      key: readKey(this.dataDir),
      servers: this.list.map(({ hostKey, collector, ...s }) => ({
        ...s,
        fingerprint: fingerprintOf(hostKey),
        reading: this.running.has(s.id),
        outdated: collector !== '' && collector !== CURRENT,
      })),
    };
  }

  async scan(address: string): Promise<{ hostKey: string; fingerprint: string }> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    const hostKey = await scanHostKey(at.host, at.port);
    if (!hostKey) throw new ServiceError('noAnswer');
    return { hostKey, fingerprint: fingerprintOf(hostKey) };
  }

  /** `hostKey` is the one whose fingerprint was compared. */
  add(address: string, hostKey: string): string {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(hostKey)) throw new ServiceError('input');
    const name = at.port === 22 ? at.host : `${at.host}:${at.port}`;
    if (this.list.some((s) => s.address === name)) throw new ServiceError('known');
    if (this.list.length >= MAX_SERVERS) throw new ServiceError('input');
    const id = randomBytes(8).toString('hex');
    this.list.push({ id, address: name, hostKey, collector: '', last: null, error: null });
    this.save();
    this.log(`Server added: ${name}`);
    return id;
  }

  remove(id: string) {
    const { address } = this.get(id);
    this.running.get(id)?.abort();
    this.list = this.list.filter((s) => s.id !== id);
    this.save();
    rmSync(this.path(id), { force: true });
    this.log(`Server removed: ${address}`);
  }

  /** Starts a read; `state()` tells when it is over. */
  /**
   * Reads a whole cluster once from one of its servers, signing in with the root password: the
   * collector reads the others over the cluster's own SSH. Nothing stays on the servers, and the
   * password is used for this one connection and kept nowhere. `hostKey` is the compared one.
   */
  async readCluster(
    address: string,
    hostKey: string,
    password: string,
  ): Promise<{ text: string } | { output: string }> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    if (!isHostKey(hostKey) || password === '' || password.length > 1024)
      throw new ServiceError('input');
    const key = `cluster ${at.host}:${at.port}`;
    if (this.running.has(key)) throw new ServiceError('busy');
    const stop = new AbortController();
    this.running.set(key, stop);
    const name = at.port === 22 ? at.host : `${at.host}:${at.port}`;
    try {
      const target = { id: 'cluster', host: at.host, port: at.port, hostKey, user: this.user };
      const r = await runWithPassword(
        this.dataDir,
        target,
        password,
        COLLECTOR_SCRIPT,
        stop.signal,
        '--cluster --stdout',
      );
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      if (r.failure?.kind === 'hostKey' || r.failure?.kind === 'unreachable')
        throw new ServiceError('noAnswer');
      this.log(`Cluster read with password: ${name}${r.code === 0 ? '' : ' (failed)'}`);
      return r.code === 0 && r.stdout.trim() ? { text: r.stdout } : { output: r.output };
    } finally {
      this.running.delete(key);
    }
  }

  read(id: string, peers: string[]): Promise<void> {
    const server = this.get(id);
    if (peers.length > 500 || peers.some((p) => !/^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?$/.test(p)))
      throw new ServiceError('input');
    if (this.running.has(id)) throw new ServiceError('busy');
    const stop = new AbortController();
    this.running.set(id, stop);
    const { host, port } = splitAddress(server.address)!;
    readKey(this.dataDir);
    return readServer(
      this.dataDir,
      { id, host, port, hostKey: server.hostKey, user: this.user },
      peers,
      stop.signal,
    )
      .then((r) => {
        // Removed in the meantime.
        if (!this.list.includes(server)) return;
        const at = new Date(this.now()).toISOString();
        const found = 'text' in r ? describe(r.text) : null;
        if ('text' in r && found) {
          writePrivate(this.path(id), r.text);
          server.last = { at, ...found };
          server.error = null;
          server.collector = r.collector;
          this.log(`Read ${server.address}: ${found.servers} servers, ${found.failed} failed`);
        } else {
          server.error =
            'text' in r ? { at, kind: 'data', detail: '' } : { at, kind: r.kind, detail: r.detail };
          this.log(`Read ${server.address}: ${server.error.kind} ${server.error.detail}`.trim());
        }
        this.save();
      })
      .catch((e: unknown) => this.log(`Read ${server.address}: ${String(e)}`))
      .finally(() => this.running.delete(id));
  }

  /** The newest good read, as the collector printed it. */
  newest(id: string): Buffer {
    if (!this.get(id).last) throw new ServiceError('notFound');
    return readFileSync(this.path(id));
  }

  /** Ends running reads when the service stops. */
  stop() {
    for (const r of this.running.values()) r.abort();
  }
}

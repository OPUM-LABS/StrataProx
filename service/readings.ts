import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectLabel } from '../src/lib/ownNumbers.ts';
import { bareFacts, sameMachine } from '../src/engine/bareServers.ts';
import { reportedFrom } from '../src/engine/reportedNetwork.ts';
import { readCollectorFile } from '../src/engine/collector.ts';
import type {
  DhcpSettings,
  DhcpState,
  ReadingState,
  ReadMachine,
} from '../src/lib/serviceTypes.ts';
import { ServerFactsSchema } from '../src/model/serverFacts.ts';
import type { Activity } from './activity.ts';
import type { InstallDhcp } from './dhcp.ts';
import { IsoBuilder } from './isoBuild.ts';
import type { IsoStore } from './isoStore.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * Reading servers that have no Proxmox VE yet, for the design (PLAN.md, “Read the servers”). A
 * machine that starts from the ISO tells what is in it and switches itself off: before there is a
 * deployment there is nothing to install, and no key and no passphrase are needed. The token in
 * the ISO is the project's: a deployment that is started later takes it over, so the same stick
 * installs then. Only the hardware is kept, one folder per project under reading/.
 */

/** Of one project; a deployment and its reading never have two tokens. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_MACHINES = 64;
/** What a machine reports: 40 kB for a small one, more with many disks. */
export const MAX_READ = 4 * 1024 * 1024;
/** DHCP that nobody needs any more is a risk for the network it is in. */
export const DHCP_IDLE = 4 * 3600_000;
const LOOK_EVERY = 60_000;

interface Stored {
  version: 1;
  secret: string;
  since: string;
  machines: ReadMachine[];
}

export interface ReadingOptions {
  isos: IsoStore;
  dhcp: InstallDhcp;
  fingerprint: () => string;
  /** Whether the project is still there. */
  known: (project: string) => boolean;
  /** The token and the ISO of its deployment; null when it has none. */
  deployment: (project: string) => { secret: string; iso: IsoBuilder } | null;
  /** The projects with a deployment. */
  deployed: () => string[];
  label?: ((project: string) => ProjectLabel | null) | undefined;
  isoTool?: string;
  isoPacker?: string;
  now?: () => number;
}

const isStored = (v: unknown): v is Stored =>
  typeof v === 'object' && v !== null && Array.isArray((v as Stored).machines);

/** The same for one machine whichever program lists its cards. */
export const machineId = (macs: readonly string[]): string =>
  createHash('sha256')
    .update([...macs].sort().join(','))
    .digest('hex')
    .slice(0, 16);

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export class Readings {
  private readonly root: string;
  private readonly log: (line: string) => void;
  private readonly options: ReadingOptions;
  private readonly now: () => number;
  private readonly stored = new Map<string, Stored>();
  private readonly isos = new Map<string, IsoBuilder>();
  /** Projects whose DHCP server was stopped here. */
  private readonly idle = new Set<string>();
  private said: Activity | null = null;

  constructor(dataDir: string, log: (line: string) => void, options: ReadingOptions) {
    this.root = join(dataDir, 'reading');
    this.log = log;
    this.options = options;
    this.now = options.now ?? Date.now;
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    for (const id of readdirSync(this.root)) {
      if (!ID.test(id)) continue;
      const read = readPrivate(this.file(id), log, isStored) as Stored | null;
      if (!read) continue;
      // What another version kept may not fit any more: read once more, then.
      const machines = read.machines.filter((m) => ServerFactsSchema.safeParse(m.facts).success);
      this.stored.set(id, { ...read, machines });
    }
    setInterval(() => this.look(), LOOK_EVERY).unref();
  }

  set activity(activity: Activity) {
    this.said = activity;
    for (const [id, iso] of this.isos) this.tell(id, iso);
  }
  private tell(id: string, iso: IsoBuilder) {
    iso.begin =
      this.said &&
      ((name) => this.said!.begin({ kind: 'isoBuild', project: id, name, reading: true }));
  }

  private dir = (id: string) => join(this.root, id);
  private file = (id: string) => join(this.dir(id), 'reading.json');
  private stamp = () => new Date(this.now()).toISOString();

  private save(id: string) {
    mkdirSync(this.dir(id), { recursive: true, mode: 0o700 });
    writePrivate(this.file(id), JSON.stringify(this.stored.get(id)));
  }

  private need(id: string): Stored {
    const s = this.stored.get(id);
    if (!s) throw new ServiceError('notFound');
    return s;
  }

  state(id: string): ReadingState {
    const s = this.stored.get(id);
    return {
      since: s?.since ?? null,
      machines: s?.machines ?? [],
      installs: this.options.deployment(id) !== null,
    };
  }

  /** What the ISO of the project says who it is; made with the first use of it. */
  begin(id: string) {
    if (!ID.test(id) || !this.options.known(id)) throw new ServiceError('notFound');
    if (this.stored.has(id)) return;
    const secret = this.options.deployment(id)?.secret ?? randomBytes(24).toString('base64url');
    this.stored.set(id, { version: 1, secret, since: this.stamp(), machines: [] });
    this.save(id);
    this.log('Reading servers without Proxmox VE: begun');
  }

  /** The token for a deployment that starts; null = the project never had one. */
  secretOf = (id: string): string | null => this.stored.get(id)?.secret ?? null;

  /** Of the deployment, once there is one: the project has one ISO at a time. */
  iso(id: string): IsoBuilder {
    this.need(id);
    return this.options.deployment(id)?.iso ?? this.own(id);
  }

  private own(id: string): IsoBuilder {
    let iso = this.isos.get(id);
    if (!iso) {
      const { isos, fingerprint, isoTool, isoPacker } = this.options;
      iso = new IsoBuilder(
        this.dir(id),
        isos,
        {
          active: () => this.stored.has(id),
          token: () => `strataprox:${this.need(id).secret}`,
          label: () => this.options.label?.(id) ?? null,
          fingerprint,
        },
        this.log,
        { ...(isoTool && { tool: isoTool }), ...(isoPacker && { packer: isoPacker }) },
      );
      this.isos.set(id, iso);
      this.tell(id, iso);
    }
    return iso;
  }

  /** A deployment was started: the ISO that is there installs its servers. */
  handOver(id: string, to: IsoBuilder) {
    if (this.stored.has(id)) to.takeFrom(this.own(id));
  }

  dhcpState(id: string): DhcpState {
    this.need(id);
    const state = this.options.dhcp.state(id);
    return this.idle.has(id) && !state.running ? { ...state, idle: true } : state;
  }

  async dhcpStart(id: string, settings: DhcpSettings): Promise<void> {
    this.need(id);
    await this.options.dhcp.start(id, settings);
    this.idle.delete(id);
  }

  /** Where one runs for servers that are read, and no deployment tells about it. */
  dhcps = (): { project: string; card: string; at: string }[] =>
    [...this.stored.keys()].flatMap((project) => {
      const since = this.options.deployment(project) ? null : this.options.dhcp.since(project);
      return since ? [{ project, ...since }] : [];
    });

  dhcpStop(id: string) {
    this.need(id);
    this.options.dhcp.stop(id);
    this.idle.delete(id);
  }

  /**
   * A machine reports itself; nobody signs in there, the token in the ISO is what counts. `off`:
   * there is nothing to install yet.
   */
  take(authorization: string, body: string): { status: number; then?: 'off' | 'install' } {
    const id = this.projectWith(authorization);
    if (!id) return { status: 401 };
    // A deployment from before the projects: there is none to keep it for.
    if (!ID.test(id)) return { status: 200, then: 'install' };
    const [read] = readCollectorFile(body);
    if (!read?.parse.ok) return { status: 400 };
    const facts = bareFacts(read.parse.value);
    const kept = ServerFactsSchema.safeParse(facts);
    const macs = facts.nics.map((n) => n.mac.toLowerCase()).filter(Boolean);
    if (!kept.success || macs.length === 0) return { status: 400 };
    this.begin(id);
    const s = this.need(id);
    const at = this.stamp();
    const before = s.machines.find((m) => sameMachine(m.facts, facts));
    if (!before && s.machines.length >= MAX_MACHINES) return { status: 429 };
    // The clock of a new server can be anywhere.
    const from = reportedFrom(read.parse.value);
    const now = { at, facts: { ...kept.data, collectedAt: at }, ...(from && { from }) };
    if (before) {
      delete before.from;
      Object.assign(before, now);
    } else s.machines.push({ id: machineId(macs), firstSeen: at, ...now });
    this.save(id);
    const { hardware } = facts;
    this.log(`Machine read: ${hardware.product || 'unknown'} (${hardware.serial || macs[0]})`);
    return { status: 200, then: this.options.deployment(id) ? 'install' : 'off' };
  }

  private projectWith(authorization: string): string | null {
    const has = (secret?: string) =>
      secret !== undefined && same(authorization, `Bearer strataprox:${secret}`);
    for (const [id, s] of this.stored) if (has(s.secret) && this.options.known(id)) return id;
    // The ISO of a deployment that nobody read with before.
    return this.options.deployed().find((id) => has(this.options.deployment(id)?.secret)) ?? null;
  }

  /** Whether the token is one of a project; then the installer hears why it gets no answer. */
  knows = (authorization: string): boolean => this.projectWith(authorization) !== null;

  /** What was read of the machine with these cards. */
  machine(id: string, macs: readonly string[]): ReadMachine | null {
    const all = new Set(macs.map((m) => m.toLowerCase()));
    return (
      this.stored
        .get(id)
        ?.machines.find((m) => m.facts.nics.some((n) => all.has(n.mac.toLowerCase()))) ?? null
    );
  }

  forget(id: string, machine: string) {
    const s = this.need(id);
    if (!s.machines.some((m) => m.id === machine)) throw new ServiceError('notFound');
    s.machines = s.machines.filter((m) => m.id !== machine);
    this.save(id);
  }

  /** Nobody reads any more: the token counts for nothing, the ISO and what was read are gone. */
  end(id: string) {
    this.need(id);
    if (this.options.deployment(id)) throw new ServiceError('running');
    if (this.isoBusy(id)) throw new ServiceError('busy');
    this.drop(id);
    this.log('Reading servers without Proxmox VE: ended');
  }

  private isoBusy = (id: string) => this.isos.get(id)?.busy ?? false;

  private drop(id: string) {
    this.options.dhcp.stop(id);
    this.idle.delete(id);
    this.stored.delete(id);
    this.isos.delete(id);
    rmSync(this.dir(id), { recursive: true, force: true });
  }

  /** Stops what nobody needs any more, and forgets the projects that are gone. */
  look() {
    for (const [id, s] of [...this.stored]) {
      if (this.options.deployment(id)) continue;
      if (!this.options.known(id)) {
        if (!this.isoBusy(id)) this.drop(id);
        continue;
      }
      const dhcp = this.options.dhcp.since(id);
      if (!dhcp) continue;
      const last = Math.max(Date.parse(dhcp.at), ...s.machines.map((m) => Date.parse(m.at)));
      if (this.now() - last < DHCP_IDLE) continue;
      this.options.dhcp.stop(id);
      this.idle.add(id);
      this.log('DHCP stopped: no new machine was read for 4 hours');
    }
  }
}

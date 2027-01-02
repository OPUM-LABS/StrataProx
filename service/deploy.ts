// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { scriptOfDesign } from '../src/engine/scriptOfDesign.ts';
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { basename, join } from 'node:path';
import {
  FIREWALL_TAG,
  PBS_FINGERPRINT_TAG,
  PBS_SECRET_TAG,
  renderClusterScript,
} from '../src/engine/clusterScript.ts';
import type { ProjectLabel } from '../src/lib/ownNumbers.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import {
  deployInstaller,
  deployableWitness,
  deployScript,
  SERVER_KEY,
  witnessScript,
  type DeployTarget,
} from '../src/engine/deployScript.ts';
import { deployableBackup, renderPbsScript } from '../src/engine/pbsScript.ts';
import { renderRestoreScript } from '../src/engine/restoreScript.ts';
import { renderJoinScript } from '../src/engine/joinScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { checkPeers } from '../src/engine/verifyServers.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import type { Locale } from '../src/i18n/types.ts';
import {
  BACKUP_SERVER,
  QDEVICE_SERVER,
  DEPLOY_STEPS,
  hasDryRun,
  letsIn,
  mayApply,
  splitAddress,
  type Deployment,
  type DeployQuestion,
  type DeployRun,
  type DeployStep,
  type RefusedCode,
} from '../src/lib/serviceTypes.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { AutoInstall } from './autoInstall.ts';
import { IsoBuilder } from './isoBuild.ts';
import { IsoStore } from './isoStore.ts';
import type { InstallDhcp } from './dhcp.ts';
import { DEFAULT_SAFETY_MINUTES } from '../src/engine/netback.ts';
import {
  disksLeftIn,
  leftOutIn,
  missingIn,
  nothingIn,
  openIn,
  problemsIn,
} from '../src/lib/scriptOutput.ts';
import type { DhcpSettings, DhcpState, ReadMachine } from '../src/lib/serviceTypes.ts';
import type { Projects } from './projects.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { newSshKey, seal, unseal, type Sealed } from './seal.ts';
import { ServiceError } from './servers.ts';
import { canClearDisks, renderDiskScript, usedDisksIn } from '../src/engine/diskScript.ts';
import {
  Agent,
  deployStep,
  fingerprintOf,
  isHostKey,
  scanHostKey,
  runWithPassword,
  type StepResult,
} from './ssh.ts';

/**
 * A deployment (PLAN.md v2.0 item 5): the plan it carries out, its key and what was run. One
 * at a time. The scripts are made here from the project, the same ones the app offers for
 * download. What changes a server needs a dry run first, runs on the server on its own and
 * asks its questions in the app.
 */

const PASSPHRASE_MIN = 12;
const MAX_LOG = 5 * 1024 * 1024;
/** The exit code of a script that has to wait for something else first. */
const BLOCKED = 3;
/** A read takes some seconds, of a large server up to a few minutes. */
const KEY_TRIES = 120;
const KEY_WAIT_MS = 2000;
const KEEP_RUNS = 50;
/** How long a read waits for a server that restarts. */
const RESTART_MS = 15 * 60_000;
const REFUSED: readonly string[] = ['pve', 'host', 'guests', 'cluster', 'pbs', 'datastore'];

interface StoredServer {
  index: number;
  hostname: string;
  address: string;
  hostKey: string | null;
  /** Hash of the scripts the server is known to have. */
  script?: string;
  /** The backup server only: whether the plan names it. */
  named?: boolean;
  /** Of the backup server, when its datastore is not called store1. */
  store?: string;
}
interface StoredRun extends DeployRun {
  /** Of the script, so that what applies is what the dry run showed. */
  hash?: string;
  /** Names the run on the server. */
  token?: string;
  /** Its last question, and when it was heard first. */
  asked?: { id: number; at: string };
}
interface Stored extends Omit<Deployment, 'open' | 'servers' | 'backup' | 'witness' | 'runs'> {
  version: 1;
  sealed: Sealed;
  runs: StoredRun[];
  /** The highest number of a run that was forgotten. */
  lastRun?: number;
  servers: StoredServer[];
  /** Missing in deployments from before the backup server came into them. */
  backup?: StoredServer | null;
  /** The QDevice witness; missing in deployments from before. */
  witness?: StoredWitness | null;
  /** The storage is set up without the backup server; it follows when there is one. */
  backupLater?: boolean;
}
interface StoredWitness extends StoredServer {
  prepared?: boolean;
}
interface Planned {
  project: ProjectData;
  cluster: string;
  servers: StoredServer[];
  backup: StoredServer | null;
  witness: StoredWitness | null;
}

export interface Options {
  user?: string;
  /** Only for the tests: where a planned address is reached. */
  reach?: (address: string) => string;
  restartPause?: number;
  /** The projects the service keeps: a deployment's scripts are made from its stored copy. */
  projects?: Projects;
  /** SHA-256 of the service's certificate, for installing by itself (item 6). */
  fingerprint?: () => string;
  now?: () => number;
  /** Proxmox's ISO tool; tests give a stand-in. */
  isoTool?: string;
  /** What adds the reading to the ISO; the same. */
  isoPacker?: string;
  /** The Proxmox VE ISOs kept for every project; by default next to the deployments. */
  isos?: IsoStore;
  /** What a project is called in its ISO. */
  labelOf?: (project: string) => ProjectLabel | null;
  /** That of this deployment. */
  label?: () => ProjectLabel | null;
  /** What was read of its servers before (readings.ts). */
  read?: { secret: () => string | null; machine: (macs: readonly string[]) => ReadMachine | null };
  /** The installer's DHCP server, one for all deployments; none in the tests that need none. */
  dhcp?: InstallDhcp;
}

/** The planned addresses a server should reach, as the collector takes them. */
function peersIn(text: string): string {
  const { config } = plannedIn(text).project;
  return checkPeers(config, planNetwork(config)).join(',').slice(0, 4000);
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

/** As the page gets it. */
const shown = ({ hostKey, ...s }: StoredServer) => ({
  ...s,
  fingerprint: hostKey && fingerprintOf(hostKey),
});

/** ssh ended without the server having said how the step went. */
const lostConnection = (r: StepResult) => r.code === null || r.failure?.kind === 'unreachable';

/** A question as the script writes it: `ID KIND[:HOST][@TAG] TEXT-IN-BASE64`. */
export function questionIn(text: string): DeployQuestion | null {
  const m =
    /^(\d+) (confirm|text|secret|erase|disks)(?::([A-Za-z0-9-]+))?(?:@([a-z-]+))? ([A-Za-z0-9+/=]*)$/.exec(
      text,
    );
  if (!m) return null;
  return {
    id: Number(m[1]),
    kind: m[2] as DeployQuestion['kind'],
    host: m[3] ?? '',
    ...(m[4] && { tag: m[4] }),
    text: Buffer.from(m[5]!, 'base64').toString('utf8'),
  };
}

/** The firewall goes off again by itself: the clock of whoever reads this may be another one. */
export function withTime(q: DeployQuestion, now = Date.now()): DeployQuestion {
  if (q.tag !== FIREWALL_TAG || !q.at) return q;
  // The script asked a few seconds after it had started the timer.
  const over = (now - Date.parse(q.at)) / 1000 + 15;
  return { ...q, left: Math.max(0, Math.round(DEFAULT_SAFETY_MINUTES * 60 - over)) };
}

/** The QDevice witness, when the plan has one with an address. */
function witnessIn(config: ProjectData['config']): StoredWitness | null {
  const witness = deployableWitness(config);
  if (!witness || !splitAddress(witness.address)) return null;
  return { index: QDEVICE_SERVER, ...witness, hostKey: null };
}

/** The backup server, when the app can set it up. */
function backupIn(config: ProjectData['config']): StoredServer | null {
  const b = deployableBackup(config);
  const { datastore } = config.backup;
  return b && { index: BACKUP_SERVER, ...b, ...(datastore && { store: datastore }), hostKey: null };
}

/** Checks the project and takes from it whom the deployment is for. */
export function plannedIn(text: string): Planned {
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
  const backup = backupIn(config);
  if (backup && !splitAddress(backup.address)) throw new ServiceError('addresses');
  const names = [
    ...servers.map((s) => s.hostname),
    ...(cluster ? [cluster] : []),
    ...(backup ? [backup.hostname] : []),
  ];
  if (names.some((n) => !/^[A-Za-z0-9-]+$/.test(n))) throw new ServiceError('names');
  return { project: parsed.project, cluster, servers, backup, witness: witnessIn(config) };
}

/**
 * What the service answers itself; undefined = it asks in the app. Empty where the backup server comes
 * later: both questions are about it, and the script then leaves that part out.
 */
export function answerKnown(
  tag: string | undefined,
  carried: { secret?: string | undefined; fingerprint?: string | undefined },
  later: boolean,
): string | undefined {
  const known = tag === PBS_SECRET_TAG ? carried.secret : tag === PBS_FINGERPRINT_TAG ? carried.fingerprint : undefined; // prettier-ignore
  const about = tag === PBS_SECRET_TAG || tag === PBS_FINGERPRINT_TAG;
  return about && !known && later ? '' : known;
}

/** One deployment: the servers of one project, its key and its runs, in a folder of its own. */
export class ProjectDeployment {
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly user: string;
  private readonly reach: (address: string) => string;
  private readonly restartPause: number;
  private readonly projects: Projects | null;
  private stored: Stored | null = null;
  private agent: Agent | null = null;
  /** While a passphrase is worked on, so a second request cannot start another agent. */
  private working = false;
  /** By server: one step at a time on each. */
  private readonly running = new Map<number, AbortController>();
  private readonly installing = new Set<number>();
  /**
   * What the backup server's script handed over for the cluster: its token's secret and its
   * fingerprint. Only in memory, and the secret only until the cluster script has taken it.
   */
  private carried: { secret?: string; fingerprint?: string } = {};
  /** Installing by itself (item 6). */
  readonly auto: AutoInstall;
  /** Its ISO, built here. */
  readonly iso: IsoBuilder;
  private readonly dhcp: InstallDhcp | null;

  constructor(
    dir: string,
    log: (line: string) => void,
    {
      user = 'root',
      reach = (a) => a,
      restartPause = 15_000,
      projects,
      fingerprint = () => '',
      now = Date.now,
      isoTool,
      label,
      isoPacker,
      isos,
      dhcp,
      read,
    }: Options = {},
  ) {
    this.projects = projects ?? null;
    this.dir = dir;
    this.dhcp = dhcp ?? null;
    this.log = log;
    this.user = user;
    this.reach = reach;
    this.restartPause = restartPause;
    mkdirSync(join(this.dir, 'logs'), { recursive: true, mode: 0o700 });
    this.auto = new AutoInstall(
      this.dir,
      {
        createdAt: () => this.stored?.createdAt ?? null,
        ...(read && { secret: read.secret, read: read.machine }),
        servers: () =>
          (this.stored?.servers ?? []).map(({ index, hostname }) => ({ index, hostname })),
        project: (given) => this.projectText(this.stored?.projectId, given),
        pin: (index, hostKey) => this.connect(index, hostKey),
        forget: (index) => this.forgetServer(index),
        anybody: async (index) => {
          const { host, port } = splitAddress(this.reach(this.server(index).address))!;
          return (await scanHostKey(host, port)) !== null;
        },
        up: async (index) => {
          const { address, hostKey } = this.server(index);
          const { host, port } = splitAddress(this.reach(address))!;
          return hostKey !== '' && (await scanHostKey(host, port)) === hostKey;
        },
        letIn: (index) => this.letIn(index),
        connected: (index) => letsIn(shown(this.server(index)), this.current.runs),
        // Fetched while it is being installed.
        block: (index) => deployScript({ ...this.target(this.server(index)), fresh: true }),
      },
      log,
      { now, fingerprint },
    );
    this.iso = new IsoBuilder(
      this.dir,
      isos ?? new IsoStore(join(dir, '..', '..', 'isos'), log),
      {
        active: () => this.stored !== null,
        token: () => this.auto.state().token,
        fingerprint,
        label,
      },
      log,
      { ...(isoTool && { tool: isoTool }), ...(isoPacker && { packer: isoPacker }) },
    );
    this.stored = readPrivate(
      this.file,
      log,
      (v) => typeof v === 'object' && v !== null && Array.isArray((v as Stored).servers),
    ) as Stored | null;
    // A read that was cut off is simply done again; the rest are dry runs the service did not see the
    // end of. Scripts that apply go on on the server.
    if (this.stored)
      this.stored.runs = this.stored.runs.filter((r) => r.end || r.apply || r.step !== 'read');
    for (const r of this.stored?.runs ?? [])
      if (!r.end && !r.apply)
        Object.assign(r, { end: new Date().toISOString(), result: 'stopped' });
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
    const { servers, backup } = this.current;
    const s =
      index === BACKUP_SERVER
        ? backup
        : index === QDEVICE_SERVER
          ? this.current.witness
          : servers.find((x) => x.index === index);
    if (!s) throw new ServiceError('notFound');
    return s;
  }

  state(): Deployment | null {
    if (!this.stored) return null;
    const { project, projectId, cluster, createdAt, publicKey, servers, backup, witness, runs } =
      this.stored;
    return {
      ...{ project, projectId, cluster, createdAt, publicKey },
      runs: runs.map(
        (r) =>
          ({
            ...r,
            ...(r.question && { question: withTime(r.question) }),
            ...(r.step === 'setup' ? { scriptHash: r.hash } : {}),
            hash: undefined,
            token: undefined,
            asked: undefined,
          }) as DeployRun,
      ),
      open: this.agent !== null,
      servers: servers.map(shown),
      backup: backup ? { ...shown(backup), ...(this.stored.backupLater && { later: true as const }) } : null, // prettier-ignore
      witness: witness ? { ...shown(witness), prepared: witness.prepared === true } : null,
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

  /** `projectId`: the project the service keeps, whose stored copy the scripts then follow. */
  create(project: string, passphrase: string, projectId = ''): Promise<void> {
    return this.alone(() =>
      this.begin(this.projectText(projectId, project), passphrase, projectId),
    );
  }

  /** The stored copy of the project when the service keeps it, else what the page sent. */
  private projectText(id: string | undefined, given: string): string {
    if (!id || !this.projects) return given;
    try {
      return this.projects.get(id).text;
    } catch {
      return given;
    }
  }

  private async begin(project: string, passphrase: string, projectId: string): Promise<void> {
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
      ...(projectId && this.projects ? { projectId } : {}),
      cluster: planned.cluster,
      createdAt: new Date().toISOString(),
      publicKey: key.publicKey,
      sealed,
      servers: planned.servers,
      backup: planned.backup,
      witness: planned.witness,
      runs: [],
    };
    this.save();
    const all = [...planned.servers, ...(planned.backup ? [planned.backup] : [])];
    this.log(`Deployment started: ${all.map((s) => s.hostname).join(', ')}`);
  }

  open(passphrase: string): Promise<void> {
    return this.alone(async () => {
      const key = await unseal(this.current.sealed, passphrase);
      if (!key) throw new ServiceError('passphrase');
      if (!this.agent) this.agent = await Agent.start(this.dir, key);
      this.log('Deployment opened');
      this.resume();
    });
  }

  /** The deployment's name for the DHCP server: its folder, the project's id. */
  private get owner() {
    return basename(this.dir);
  }

  dhcpState(): DhcpState {
    if (!this.stored) throw new ServiceError('notFound');
    if (!this.dhcp) throw new ServiceError('noDhcp');
    return this.dhcp.state(this.owner);
  }

  dhcpSince = () => (this.stored ? (this.dhcp?.since(this.owner) ?? null) : null);

  async dhcpStart(settings: DhcpSettings): Promise<void> {
    if (!this.stored) throw new ServiceError('notFound');
    if (!this.dhcp) throw new ServiceError('noDhcp');
    await this.dhcp.start(this.owner, settings);
  }

  dhcpStop() {
    this.dhcp?.stop(this.owner);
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
    // Another key: the server was installed anew, so nothing done on it before counts any more.
    if (server.hostKey && server.hostKey !== hostKey) this.forgetRuns(index);
    server.hostKey = hostKey;
    this.save();
    this.log(`Deployment: ${server.hostname} connected`);
  }

  /** To be installed again: what is known of it is of before, its key too. */
  private forgetServer(index: number) {
    this.forgetRuns(index);
    this.server(index).hostKey = null;
    this.save();
  }

  private forgetRuns(index: number) {
    const stored = this.current;
    this.running.get(index)?.abort();
    // Numbers are never used twice: the page keeps the output it has by them.
    stored.lastRun = Math.max(stored.lastRun ?? 0, stored.runs[0]?.n ?? 0);
    for (const r of stored.runs) if (r.server === index) rmSync(this.logFile(r.n), { force: true });
    stored.runs = stored.runs.filter((r) => r.server !== index);
  }

  /**
   * Runs the block on a server with its root password instead of by hand: once, after its host
   * key is confirmed. The password is used for this one connection and kept nowhere.
   */
  async install(index: number, password: string): Promise<{ ok: boolean; output: string }> {
    const server = this.server(index);
    if (!server.hostKey || password === '' || password.length > 1024)
      throw new ServiceError('input');
    if (this.running.has(index) || this.installing.has(index)) throw new ServiceError('busy');
    const block = deployScript(this.target(server));
    const { host, port } = splitAddress(this.reach(server.address))!;
    const target = { id: server.hostname, host, port, hostKey: server.hostKey, user: this.user };
    this.installing.add(index);
    try {
      const r = await runWithPassword(
        this.dir,
        target,
        password,
        block,
        AbortSignal.timeout(300_000),
      );
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      this.log(`Deployment: block ${r.code === 0 ? 'run' : 'failed'} on ${server.hostname}`);
      return { ok: r.code === 0, output: r.output };
    } finally {
      this.installing.delete(index);
    }
  }

  /**
   * The block that prepares the QDevice witness: it lets the first server in, so it needs that
   * server's key, which only the first server can show.
   */
  async witnessBlock(): Promise<string> {
    const { servers, cluster, witness } = this.current;
    const first = servers[0]!;
    if (!witness || !cluster) throw new ServiceError('notFound');
    if (!this.agent) throw new ServiceError('closed');
    if (!first.hostKey) throw new ServiceError('input');
    if (this.running.has(first.index)) throw new ServiceError('busy');
    let key = '';
    const signal = AbortSignal.timeout(30_000);
    const r = await this.step(first, `show-key ${first.hostname}`, '', signal, (c) => {
      key += c.toString('utf8');
    });
    if (r.code !== 0 || !SERVER_KEY.test(key.trim())) throw new ServiceError('noAnswer');
    return witnessScript(key.trim(), cluster);
  }

  /** Runs the witness's block with its root password, used once and kept nowhere. */
  async prepareWitness(password: string): Promise<{ ok: boolean; output: string }> {
    const witness = this.current.witness;
    if (!witness?.hostKey || password === '' || password.length > 1024)
      throw new ServiceError('input');
    if (this.installing.has(QDEVICE_SERVER)) throw new ServiceError('busy');
    this.installing.add(QDEVICE_SERVER);
    try {
      const block = await this.witnessBlock();
      const { host, port } = splitAddress(this.reach(witness.address))!;
      const target = {
        id: witness.hostname,
        host,
        port,
        hostKey: witness.hostKey,
        user: this.user,
      };
      const r = await runWithPassword(
        this.dir,
        target,
        password,
        block,
        AbortSignal.timeout(600_000),
      );
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      if (r.code === 0) this.witnessReady();
      this.log(`Deployment: QDevice witness ${r.code === 0 ? 'prepared' : 'not prepared'}`);
      return { ok: r.code === 0, output: r.output };
    } finally {
      this.installing.delete(QDEVICE_SERVER);
    }
  }

  /** Nobody has the backup server at hand today: the rest goes on, and it is connected afterwards. */
  backupLater(later: boolean) {
    if (!this.current.backup) throw new ServiceError('notFound');
    this.current.backupLater = later;
    this.save();
  }

  /** The witness was prepared by hand; the cluster script tells if it was not. */
  witnessReady() {
    const witness = this.current.witness;
    if (!witness?.hostKey) throw new ServiceError('input');
    witness.prepared = true;
    this.save();
  }

  /**
   * Whether a server that starts for the first time takes the key yet. As long as it does not,
   * that is no failed run: nobody did anything wrong. Once it does, the check shows it connected.
   */
  private async letIn(index: number): Promise<boolean | null> {
    if (!this.agent || this.running.has(index) || this.installing.has(index)) return null;
    const server = this.server(index);
    const signal = AbortSignal.timeout(20_000);
    const r = await this.step(server, `check ${server.hostname}`, '', signal, () => undefined);
    if (lostConnection(r) || r.failure?.kind === 'denied' || r.refused?.code === 'pve')
      return false;
    if (!this.agent || this.running.has(index)) return null;
    await this.run(index, 'check', '', 'en');
    return true;
  }

  /** What the block and the bound script of a server are made for. */
  private target(server: StoredServer): DeployTarget {
    const { publicKey, cluster, servers } = this.current;
    if (server.index === BACKUP_SERVER)
      return {
        kind: 'pbs',
        publicKey,
        cluster: '',
        hosts: server.named ? [server.hostname] : [],
        ...(server.store && { store: server.store }),
      };
    return {
      publicKey,
      cluster,
      hosts: servers.map((s) => s.hostname),
      fresh: this.auto.installed(server.index),
    };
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
    if (step === 'backup') {
      const now = planned.backup;
      const was = this.current.backup;
      const same = (a: StoredServer, b: StoredServer) =>
        a.hostname === b.hostname &&
        a.address === b.address &&
        !a.named === !b.named &&
        a.store === b.store;
      if (!now || !was || !same(now, was)) throw new ServiceError('differs');
      return renderPbsScript(config, network, locale)!.code;
    }
    if (step === 'restore') {
      const restore = renderRestoreScript(planned.project, network, locale);
      if (!restore) throw new ServiceError('input');
      return restore.code;
    }
    if (step === 'read') return COLLECTOR_SCRIPT;
    if (step === 'disks') {
      if (!canClearDisks(config)) throw new ServiceError('input');
      return renderDiskScript(this.server(index).hostname, locale);
    }
    if (step === 'cluster') {
      // The QDevice from the app: the host key confirmed on the page, once it takes the key.
      const w = this.current.witness;
      const pinned = w?.prepared && w.hostKey && planned.witness?.address === w.address;
      return renderClusterScript(config, network, servers, locale, pinned ? w.hostKey! : '').code;
    }
    const node = allNodes(config).find((n) => n.index === index)!;
    if (step === 'join')
      return renderJoinScript(config, network, node, this.current.servers[0]!.hostKey!, locale);
    return renderSetupScript(config, network, node, locale).code;
  }

  /**
   * Starts a step; `state()` and `output()` tell how it goes. With `apply` the step changes
   * the server, which needs a dry run of exactly this script first.
   */
  run(index: number, step: string, given: string, locale: Locale, apply = false): Promise<void> {
    const project = this.projectText(this.stored?.projectId, given);
    const known = DEPLOY_STEPS.find((s) => s === step);
    const server = this.server(index);
    const stored = this.current;
    const first = stored.servers[0]!;
    const onFirst = known === 'cluster' || known === 'restore';
    if (!known || (onFirst && index !== first.index)) throw new ServiceError('input');
    // The witness has no key of the deployment; the backup server only its check and script.
    if (index === QDEVICE_SERVER) throw new ServiceError('input');
    const backup = index === BACKUP_SERVER;
    if (backup ? known !== 'check' && known !== 'backup' : known === 'backup')
      throw new ServiceError('input');
    // The joining server's key goes to the first one, which can do one thing at a time.
    // A read of it ends by itself, and the join waits for that (`patient`).
    const onFirstNow = stored.runs.find((r) => r.server === first.index && !r.end);
    if (known === 'join' && this.running.has(first.index) && onFirstNow?.step !== 'read')
      throw new ServiceError('busy');
    if (known === 'join' && (!apply || index === first.index || !stored.cluster || !first.hostKey))
      throw new ServiceError('input');
    // It asks which disks before it does anything. Only on servers this deployment installed: what
    // the disks hold is of before. In the cluster the script leaves out what belongs to that.
    if (known === 'disks' && (!apply || !this.auto.installed(index)))
      throw new ServiceError('input');
    if (apply && known !== 'join' && known !== 'disks' && !hasDryRun(known))
      throw new ServiceError('input');
    if (!this.agent) throw new ServiceError('closed');
    if (!server.hostKey) throw new ServiceError('input');
    if (this.running.has(index)) throw new ServiceError('busy');
    // The cluster changes in one place at a time.
    const inCluster = (r: StoredRun) => r.apply && (r.step === 'cluster' || r.step === 'join');
    if (
      (known === 'cluster' || known === 'join') &&
      stored.runs.some((r) => !r.end && inCluster(r))
    )
      throw new ServiceError('busy');
    const script = this.script(known, index, project, locale);
    const hash = createHash('sha256').update(script).digest('hex');
    if (apply && hasDryRun(known)) {
      const last = stored.runs.find((r) => r.server === index && r.step === known);
      if (!mayApply(stored.runs, index, known) || last!.hash !== hash)
        throw new ServiceError('dryFirst');
    }

    const run: StoredRun = {
      n: Math.max(stored.lastRun ?? 0, stored.runs[0]?.n ?? 0) + 1,
      server: index,
      step: known,
      apply,
      at: new Date().toISOString(),
      end: null,
      result: null,
      refused: null,
      detail: '',
      hash,
      ...(known === 'cluster' || known === 'backup'
        ? { designHash: scriptOfDesign(plannedIn(project).project.config, known) }
        : {}),
      token: randomBytes(8).toString('hex'),
    };
    if (known === 'read') run.restarting = stored.runs.find((r) => r.server === index)?.reboot;
    stored.runs.unshift(run);
    for (const old of stored.runs.splice(KEEP_RUNS)) rmSync(this.logFile(old.n), { force: true });
    writeFileSync(this.logFile(run.n), '', { mode: 0o600 });
    this.save();
    return this.track(server, run, async (signal) => {
      // A server coming back from a restart cannot take them yet; reading needs none.
      if (!run.restarting) {
        const old =
          (await this.refresh(server, signal)) ??
          (known === 'join' ? await this.patient(signal, () => this.refresh(first, signal)) : null);
        if (old) return old;
      }
      if (apply) return this.apply(server, run, script, signal);
      const r = await this.show(
        server,
        run,
        script,
        signal,
        known === 'read' ? peersIn(project) : '',
      );
      if (hasDryRun(known) && r?.code === 0) {
        run.nothing = nothingIn(this.output(run.n, 0).toString('utf8'));
      }
      return r;
    });
  }

  /** Notes how a run ends. An applying one that only this service leaves stays open. */
  private async track(
    server: StoredServer,
    run: StoredRun,
    work: (signal: AbortSignal) => Promise<StepResult | null>,
  ): Promise<void> {
    const stored = this.current;
    const stop = new AbortController();
    this.running.set(run.server, stop);
    const { signal } = stop;
    try {
      const r = await work(signal);
      // The backup server's token, for the cluster script; never in a log.
      if (r?.code === 0 && run.apply && run.step === 'backup') await this.takeOver(server, run);
      if (r?.code === BLOCKED) run.result = 'blocked';
      else if (r?.refused) {
        run.result = 'refused';
        run.refused = REFUSED.includes(r.refused.code) ? (r.refused.code as RefusedCode) : 'pve';
        run.detail = r.refused.detail.slice(0, 100);
      } else if (r?.failure) {
        const old = r.failure.detail === 'This key cannot do that.';
        run.result = old ? 'outdated' : r.failure.kind;
        run.detail = old ? '' : r.failure.detail;
      } else if (r) {
        run.result = 'ok';
        if (hasDryRun(run.step)) {
          const said = this.output(run.n, 0).toString('utf8');
          run.problems = problemsIn(said);
          if (run.step === 'cluster') {
            const hosts = stored.servers.map((s) => s.hostname);
            run.missing = missingIn(said, hosts);
            if (run.apply) run.leftDisks = disksLeftIn(said, hosts);
          }
          if (run.apply && leftOutIn(said) > 0) run.leftOut = leftOutIn(said);
          if (openIn(said).length > 0) run.open = openIn(said);
        }
        if (run.step === 'check')
          run.inCluster = !/ is in no cluster\.$/m.test(this.output(run.n, 0).toString('utf8'));
      }
      if (stored.runs.includes(run) && (run.step === 'check' || run.step === 'disks'))
        run.usedDisks = usedDisksIn(this.output(run.n, 0).toString('utf8'));
    } catch (e) {
      Object.assign(run, { result: 'failed', detail: String(e) });
    }
    // Forgotten meanwhile: the server was installed anew, and another run may be on it.
    if (!stored.runs.includes(run)) {
      if (this.running.get(run.server) === stop) this.running.delete(run.server);
      return;
    }
    if (signal.aborted && !run.apply) Object.assign(run, { result: 'stopped', detail: '' });
    if (run.result) run.end = new Date().toISOString();
    run.question = null;
    run.waiting = false;
    run.restarting = false;
    this.running.delete(run.server);
    try {
      if (this.stored === stored) this.save();
    } catch (e) {
      // A full disk, say: the page still shows how it ended, until StrataProx starts again.
      this.log(`Deployment: the end of a run could not be saved: ${String(e)}`);
    }
    const how = `${run.step}${run.apply ? '' : ' (dry run)'}`;
    this.log(`Deployment: ${how} on ${server.hostname}: ${run.result ?? 'goes on there'}`);
  }

  /** Adds output to the log of a run, up to its limit. */
  private writer(run: StoredRun) {
    let size = statSync(this.logFile(run.n)).size;
    return {
      add: (chunk: Buffer) => {
        if (size < MAX_LOG) appendFileSync(this.logFile(run.n), chunk);
        size += chunk.length;
      },
      size: () => size,
    };
  }

  private async show(
    server: StoredServer,
    run: StoredRun,
    script: string,
    signal: AbortSignal,
    peers: string,
  ) {
    const verb = run.step === 'check' || run.step === 'read' ? run.step : 'dry-run';
    const command = `${verb} ${server.hostname}${peers && ` ${peers}`}`;
    const attempt = () => this.step(server, command, script, signal, this.writer(run).add);
    if (!run.restarting) return attempt();
    const until = Date.now() + RESTART_MS;
    for (;;) {
      // It goes down a few seconds after its script has ended.
      await pause(this.restartPause, signal);
      const r = await attempt();
      const starting =
        lostConnection(r) || r.failure?.kind === 'denied' || r.refused?.code === 'pve';
      if (!starting || signal.aborted || Date.now() > until) return r;
    }
  }

  private async apply(
    server: StoredServer,
    run: StoredRun,
    script: string,
    signal: AbortSignal,
  ): Promise<StepResult | null> {
    if (run.step === 'join') {
      const failed = await this.introduce(server, signal);
      if (failed) return failed;
    }
    const command = `apply ${server.hostname} ${run.token}`;
    const r = await this.step(server, command, script, signal, () => undefined);
    // With the connection lost here nobody knows whether it has started; following it tells.
    if (r.code !== 0 && !lostConnection(r)) return r;
    return this.follow(server, run, signal);
  }

  /** Gives the first server the key a joining one signs in with. */
  private async introduce(server: StoredServer, signal: AbortSignal): Promise<StepResult | null> {
    let key = '';
    const add = (c: Buffer) => (key += c.toString('utf8'));
    const shown = await this.step(server, `show-key ${server.hostname}`, '', signal, add);
    if (shown.code !== 0) return shown;
    const first = this.current.servers[0]!;
    const command = `take-key ${first.hostname} ${key.trim()}`;
    return this.patient(signal, async () => {
      const taken = await this.step(first, command, '', signal, () => undefined);
      return taken.code === 0 ? null : taken;
    });
  }

  /**
   * A page that is open reads the first server by itself right after the cluster was made, and that
   * one does one thing at a time. Nobody did anything wrong, so a join waits for it to end.
   */
  private async patient(signal: AbortSignal, work: () => Promise<StepResult | null>) {
    for (let tries = 1; ; tries++) {
      const r = await work();
      if (r?.code !== BLOCKED || tries >= KEY_TRIES || signal.aborted) return r;
      await pause(KEY_WAIT_MS, signal);
    }
  }

  /**
   * Follows a script that applies until it ends, over as many connections as it takes. null
   * when the service leaves: the script goes on, and `open()` follows it again.
   */
  private async follow(
    server: StoredServer,
    run: StoredRun,
    signal: AbortSignal,
  ): Promise<StepResult | null> {
    const out = this.writer(run);
    let denied = 0;
    for (let wait = 2000; !signal.aborted; wait = Math.min(wait * 2, 30_000)) {
      let exit: string | null = null;
      const command = `follow ${server.hostname} ${run.token} ${out.size()}`;
      const r = await this.step(
        server,
        command,
        '',
        signal,
        (chunk) => {
          run.waiting = false;
          out.add(chunk);
        },
        (line) => {
          run.waiting = false;
          wait = 2000;
          if (line === 'strataprox-reboot') run.reboot = true;
          exit = /^strataprox-exit (\w+)$/.exec(line)?.[1] ?? exit;
          const asked = /^strataprox-question(.*)$/.exec(line);
          if (asked) {
            const q = questionIn(asked[1]!.trim());
            const known = q && this.knownAnswer(q);
            // Also an empty one: it means “later”, and was taken for none (round 31).
            if (q && typeof known === 'string') void this.reply(server, run, q, known);
            else {
              // Sent again after every lost connection, also after a restart: its time runs on.
              if (q && run.asked?.id !== q.id) {
                run.asked = { id: q.id, at: new Date().toISOString() };
                this.save();
              }
              run.question = q && { ...q, at: run.asked!.at };
            }
          }
        },
      );
      if (signal.aborted) return null;
      if (exit === '0') return { code: 0, failure: null, refused: null };
      if (exit === 'stopped' || exit === 'lost') {
        run.result = exit;
        return null;
      }
      if (exit === String(BLOCKED)) {
        run.result = 'blocked';
        return null;
      }
      if (exit !== null)
        return { code: Number(exit), failure: { kind: 'failed', detail: '' }, refused: null };
      // While a server joins, the folder with its keys is away for a moment.
      if (r.failure?.kind === 'denied') denied += 1;
      else denied = 0;
      if (!lostConnection(r) && (denied === 0 || denied > 8)) return r;
      run.waiting = true;
      await pause(wait, signal);
    }
    return null;
  }

  /** Follows what was still running when the service left. */
  private resume() {
    for (const run of this.current.runs) {
      if (run.end || this.running.has(run.server)) continue;
      const server = this.server(run.server);
      void this.track(server, run, (signal) => this.follow(server, run, signal));
    }
  }

  /** Takes what the backup server's script kept for the cluster, once. */
  private async takeOver(server: StoredServer, run: StoredRun): Promise<void> {
    let text = '';
    const command = `hand-over ${server.hostname} ${run.token}`;
    const signal = AbortSignal.timeout(30_000);
    const r = await this.step(server, command, '', signal, (c) => (text += c.toString('utf8')));
    if (r.code !== 0) return;
    for (const line of text.split('\n')) {
      const [key, value] = [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)];
      if (!/^[\x21-\x7e]{1,500}$/.test(value)) continue;
      if (key === 'secret') this.carried.secret = value;
      if (key === 'fingerprint') this.carried.fingerprint = value;
    }
    if (this.carried.secret)
      this.log(`Deployment: token of ${server.hostname} kept for the cluster`);
  }

  /** An answer the service has itself: what the backup server handed over. */
  private knownAnswer(q: DeployQuestion): string | undefined {
    return answerKnown(q.tag, this.carried, this.current.backupLater === true);
  }

  /** Answers a question itself; asks in the app if that fails. */
  private async reply(server: StoredServer, run: StoredRun, q: DeployQuestion, answer: string) {
    const command = `answer ${server.hostname} ${run.token} ${q.id}`;
    const r = await this.step(server, command, answer, AbortSignal.timeout(30_000), () => {});
    if (r.code !== 0) run.question = q;
    else if (q.tag === PBS_SECRET_TAG) {
      this.carried.secret = undefined;
      this.log(`Deployment: token handed to the cluster script on ${server.hostname}`);
    }
  }

  async answer(index: number, question: number, answer: string): Promise<void> {
    const server = this.server(index);
    const run = this.current.runs.find((r) => r.server === index && !r.end);
    if (!this.agent) throw new ServiceError('closed');
    if (run?.question?.id !== question) throw new ServiceError('answered');
    // eslint-disable-next-line no-control-regex
    if (answer.length > 1000 || /[\x00-\x1f\x7f]/.test(answer)) throw new ServiceError('input');
    const command = `answer ${server.hostname} ${run.token} ${question}`;
    const signal = AbortSignal.timeout(30_000);
    const r = await this.step(server, command, answer, signal, () => undefined);
    if (r.code === 5) throw new ServiceError('answered');
    if (r.code !== 0) throw new ServiceError('noAnswer');
    if (run.question?.id === question) run.question = null;
  }

  private step(
    server: StoredServer,
    command: string,
    script: string,
    signal: AbortSignal,
    onOutput: (chunk: Buffer) => void,
    onLine?: (line: string) => void,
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
      onLine,
    );
  }

  /** Gives a server the scripts of this version of the service, unless it has them. */
  private async refresh(server: StoredServer, signal: AbortSignal): Promise<StepResult | null> {
    const installer = deployInstaller(this.target(server));
    const hash = createHash('sha256').update(installer).digest('hex');
    if (server.script === hash) return null;
    const r = await this.step(server, `update ${server.hostname}`, installer, signal, () => {});
    if (r.code !== 0) return r;
    server.script = hash;
    this.save();
    return null;
  }

  /** A script that applies is stopped on the server; following it then tells the end. */
  async stopRun(index: number): Promise<void> {
    const run = this.current.runs.find((r) => r.server === index && !r.end);
    if (!run?.apply) return this.running.get(index)?.abort();
    if (!this.agent) throw new ServiceError('closed');
    const server = this.server(index);
    const signal = AbortSignal.timeout(30_000);
    const command = `stop ${server.hostname} ${run.token}`;
    const r = await this.step(server, command, '', signal, () => undefined);
    if (r.code !== 0) throw new ServiceError('noAnswer');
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
   * Runs the block that lets StrataProx read the servers from now on, on the first one: in a
   * cluster one is enough. With the key of the deployment, so before that is taken away.
   */
  async letRead(block: string): Promise<{ address: string; hostKey: string } | { output: string }> {
    const first = this.current.servers[0]!;
    if (!this.agent) throw new ServiceError('closed');
    if (!first.hostKey) throw new ServiceError('input');
    if (this.running.has(first.index)) throw new ServiceError('busy');
    const signal = AbortSignal.timeout(60_000);
    await this.refresh(first, signal);
    let output = '';
    // What that verb runs is up to the script it gets: this one changes only its own files.
    const r = await this.step(first, `dry-run ${first.hostname}`, block, signal, (c) => {
      output += c.toString('utf8');
    });
    if (r.code === 0) return { address: first.address, hostKey: first.hostKey };
    this.log(`Deployment: reading not set up on ${first.hostname}`);
    return {
      output: (output || (r.failure?.detail ?? '') || (r.refused?.code ?? '')).slice(-2000),
    };
  }

  /**
   * Takes the key off every connected server and forgets the deployment. Returns the servers
   * where that failed; then nothing is forgotten, unless `force`.
   */
  async end(force: boolean): Promise<string[]> {
    const stored = this.current;
    if (this.working) throw new ServiceError('busy');
    // Ending is always possible: a script still followed stops being followed. A server that
    // was reinstalled or is gone would never answer, and the deployment could never end.
    for (const r of this.running.values()) r.abort();
    for (const r of stored.runs)
      if (!r.end) Object.assign(r, { end: new Date().toISOString(), result: 'lost' });
    const connected = stored.servers.filter((s) => s.hostKey);
    const backup = stored.backup?.hostKey ? [stored.backup] : [];
    if (!force && connected.length + backup.length > 0 && !this.agent)
      throw new ServiceError('closed');
    const left: string[] = [];
    // The first server last: in a cluster all share its keys, and without the key no other
    // one could be cleaned up any more. The backup server shares nothing.
    const order = this.agent ? [...backup, ...connected.slice(1), ...connected.slice(0, 1)] : [];
    for (const s of order) {
      if (s === order.at(-1) && left.length > 0 && !force) {
        left.push(s.hostname);
        break;
      }
      const signal = AbortSignal.timeout(30_000);
      const command = `${s === order.at(-1) ? 'remove' : 'clean'} ${s.hostname}`;
      // An older script may not remove everything; one without `update` is tried as it is.
      await this.refresh(s, signal);
      const r = await this.step(s, command, '', signal, () => undefined);
      // Not accepted any more, or its script is gone: it was removed already.
      const detail = r.failure?.detail ?? '';
      const gone =
        r.failure?.kind === 'denied' || (r.code === 127 && /no such file|not found/i.test(detail));
      if (r.code === 0 || gone) continue;
      left.push(detail ? `${s.hostname} (${detail})` : s.hostname);
      this.log(`Deployment: key not removed from ${s.hostname}: ${detail}`);
    }
    if (left.length > 0 && !force) return left;
    this.dhcpStop();
    this.close();
    this.carried = {};
    this.stored = null;
    rmSync(this.dir, { recursive: true, force: true });
    this.log('Deployment ended, its key is deleted');
    return left;
  }
}

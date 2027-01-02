// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Activity } from './activity.ts';
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DeploymentSummary } from '../src/lib/serviceTypes.ts';
import { notReadText, type InstallAnswer } from './autoInstall.ts';
import { InstallDhcp } from './dhcp.ts';
import { IsoStore } from './isoStore.ts';
import { Readings } from './readings.ts';
import { plannedIn, ProjectDeployment, type Options } from './deploy.ts';
import { readPrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The deployments of the projects (PLAN.md v2.0 item 5): one per project, each in a folder of
 * its own under deploy/, with its own key, passphrase, runs and installer ISO. Two of them
 * never share a server: a deployment is refused while another one plans the same name or
 * address. What a project shows belongs to it; the list of all is for the Projects menu.
 */

/** A project's id as the service keeps it, or the one deployment from before ids. */
const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|legacy)$/;
export const LEGACY = 'legacy';

export class Deployments {
  private said: Activity | null = null;
  /** Where the store of ISOs and the builds say what they do. */
  set activity(activity: Activity) {
    this.said = activity;
    this.options.isos!.activity = activity;
    this.readings.activity = activity;
    for (const [id, d] of this.made) this.tell(id, d);
  }
  private tell(id: string, d: ProjectDeployment) {
    d.iso.begin =
      this.said && ((name) => this.said!.begin({ kind: 'isoBuild', project: id, name }));
  }

  private readonly root: string;
  private readonly log: (line: string) => void;
  private readonly options: Options;
  /** Servers that are read before there is a deployment. */
  readonly readings: Readings;
  private readonly made = new Map<string, ProjectDeployment>();
  /** While one is being created, so a second request cannot take the same servers. */
  private creating = false;

  constructor(dataDir: string, log: (line: string) => void, options: Options = {}) {
    this.root = join(dataDir, 'deploy');
    this.log = log;
    // One store of Proxmox VE ISOs for all of them.
    this.options = {
      ...options,
      isos: options.isos ?? new IsoStore(join(dataDir, 'isos'), log),
      dhcp: options.dhcp ?? new InstallDhcp(join(dataDir, 'dhcp'), log),
    };
    const { projects } = options;
    this.readings = new Readings(dataDir, log, {
      ...{ isos: this.options.isos!, dhcp: this.options.dhcp! },
      fingerprint: options.fingerprint ?? (() => ''),
      known: (id) =>
        !projects ||
        projects.ids().includes(id) ||
        projects.deletedProjects().some((p) => p.id === id),
      deployment: (id) => {
        const d = this.made.get(id);
        return d?.state() ? { secret: d.auto.secret, iso: d.iso } : null;
      },
      deployed: () => [...this.made.keys()],
      label: options.labelOf,
      ...(options.isoTool && { isoTool: options.isoTool }),
      ...(options.isoPacker && { isoPacker: options.isoPacker }),
      ...(options.now && { now: options.now }),
    });
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    this.moveOld();
    for (const name of readdirSync(this.root))
      if (ID.test(name) && existsSync(join(this.root, name, 'deployment.json')))
        // One that could not be read is set aside: the project can start another.
        if (this.load(name).state() === null) this.made.delete(name);
  }

  /**
   * Up to now there was one deployment, right in deploy/: it moves into the folder of its
   * project, or of `legacy` when it was started before the service kept the projects.
   */
  private moveOld() {
    const old = join(this.root, 'deployment.json');
    if (!existsSync(old)) {
      // What an ended one left behind: only empty folders.
      rmSync(join(this.root, 'logs'), { recursive: true, force: true });
      return;
    }
    const kept = readPrivate(old, this.log, (v) => typeof v === 'object' && v !== null);
    if (!kept) return;
    const { projectId } = kept as { projectId?: string };
    const id = projectId && ID.test(projectId) ? projectId : LEGACY;
    const to = join(this.root, id);
    mkdirSync(to, { recursive: true, mode: 0o700 });
    for (const name of readdirSync(this.root))
      if (name !== id && !ID.test(name)) renameSync(join(this.root, name), join(to, name));
    this.log(`Deployment moved into its own folder: ${id}`);
  }

  private load(id: string): ProjectDeployment {
    const d = this.make(id);
    this.made.set(id, d);
    this.tell(id, d);
    return d;
  }

  private make = (id: string) =>
    new ProjectDeployment(join(this.root, id), this.log, {
      ...this.options,
      label: () => this.options.labelOf?.(id) ?? null,
      read: {
        secret: () => this.readings.secretOf(id),
        machine: (macs) => this.readings.machine(id, macs),
      },
    });

  /** The deployment of a project; null when it has none. */
  get(id: string): ProjectDeployment | null {
    return this.made.get(id) ?? null;
  }

  private need(id: string): ProjectDeployment {
    const d = this.get(id);
    if (!d) throw new ServiceError('notFound');
    return d;
  }

  each = () => [...this.made].map(([id, deployment]) => ({ id, deployment }));

  /** All open deployments, for the Projects menu. */
  list(): DeploymentSummary[] {
    return [...this.made].flatMap(([projectId, d]) => {
      const s = d.state();
      if (!s) return [];
      const hosts = [...s.servers, ...(s.backup ? [s.backup] : [])].map((x) => x.hostname);
      return [
        {
          projectId,
          project: s.project,
          createdAt: s.createdAt,
          open: s.open,
          running: s.runs.filter((r) => !r.end).length,
          hosts,
        },
      ];
    });
  }

  /**
   * Starts the deployment of a project the service keeps; scripts are made from its stored
   * copy. Refused while another deployment plans one of its servers' names or addresses.
   */
  async create(id: string, given: string, passphrase: string): Promise<void> {
    if (!ID.test(id) || id === LEGACY) throw new ServiceError('input');
    if (this.made.has(id)) throw new ServiceError('exists');
    if (this.creating) throw new ServiceError('busy');
    this.creating = true;
    try {
      const text = this.options.projects ? this.options.projects.get(id).text : given;
      const planned = plannedIn(text);
      const mine = [...planned.servers, ...(planned.backup ? [planned.backup] : [])];
      const theirs = [...this.made.values()].flatMap((d) => {
        const s = d.state();
        return s ? [...s.servers, ...(s.backup ? [s.backup] : [])] : [];
      });
      const used = (x: { hostname: string; address: string }) =>
        theirs.some(
          (o) =>
            o.hostname === x.hostname ||
            (x.address !== '' && o.address.split(':')[0] === x.address.split(':')[0]),
        );
      if (mine.some(used)) throw new ServiceError('overlap');
      const dir = join(this.root, id);
      const d = this.make(id);
      try {
        await d.create(text, passphrase, id);
      } catch (e) {
        d.close();
        rmSync(dir, { recursive: true, force: true });
        throw e;
      }
      // The stick the servers were read with installs them.
      this.readings.handOver(id, d.iso);
      this.made.set(id, d);
      this.tell(id, d);
    } finally {
      this.creating = false;
    }
  }

  /** Of a backup, for a project without one. It is locked until somebody enters its passphrase. */
  takeBack(dir: string, id: string) {
    if (!ID.test(id)) throw new ServiceError('input');
    if (this.made.has(id)) throw new ServiceError('exists');
    const to = join(this.root, id);
    cpSync(join(dir, 'deploy', id), to, { recursive: true });
    if (this.load(id).state()) return;
    this.made.delete(id);
    rmSync(to, { recursive: true, force: true });
    throw new ServiceError('input');
  }

  /** Ends a deployment; it is forgotten once nothing is left of it. */
  async end(id: string, force: boolean): Promise<string[]> {
    const d = this.need(id);
    const left = await d.end(force);
    if (!d.state()) this.made.delete(id);
    return left;
  }

  /** The deployment a request is for; notFound when the project has none. */
  of(id: string): ProjectDeployment {
    return this.need(id);
  }

  /** The installer's request for its answer: the deployment whose token it carries. */
  answer(authorization: string, body: string, base: string): InstallAnswer {
    // Every other deployment refuses the token (401); the one it belongs to answers.
    let refused = false;
    for (const d of this.made.values()) {
      const r = d.auto.answer(authorization, body, base);
      if (!('status' in r) || r.status !== 401) return r;
      refused = true;
    }
    // The ISO of a reading, on a machine it could not read: there is nothing to install yet.
    if (this.readings.knows(authorization)) return { status: 404, message: notReadText() };
    return { status: refused ? 401 : 404 };
  }

  /** The installer's report; each machine's token is its own. */
  report(body: string): boolean {
    return [...this.made.values()].some((d) => d.auto.report(body));
  }

  firstBoot(token: string): string | null {
    for (const d of this.made.values()) {
      const script = d.auto.firstBoot(token);
      if (script) return script;
    }
    return null;
  }

  close() {
    for (const d of this.made.values()) d.close();
    this.options.dhcp?.close();
  }
}

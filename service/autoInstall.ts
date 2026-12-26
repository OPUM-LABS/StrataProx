import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootDisksOk, fetchedAnswer } from '../src/engine/answerFile.ts';
import { regionProblems } from '../src/engine/installRegions.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { ANSWER_MINUTES, type InstallMachine, type InstallState } from '../src/lib/serviceTypes.ts';
import { sha512Crypt } from './crypt.ts';
import { writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';
import { isHostKey } from './ssh.ts';

/**
 * Installing by itself (PLAN.md v2.0 item 6). One ISO for all servers asks the service for its
 * answer; the service answers only a machine that someone assigned to a planned server, once,
 * and within ANSWER_FOR of the assignment. Every other machine is only listed. At the end the
 * installer reports its SSH host keys, which are pinned at once, and at the first boot the
 * server fetches the block that lets the deploy key in.
 *
 * These are the only requests the service answers without a login; the installer cannot sign
 * in. `install.json` lives in the deployment's folder and goes with it.
 */

/** How long an assignment waits for its installer. */
export const ANSWER_FOR = ANSWER_MINUTES * 60_000;

/** A disk's size as the installer reports it (bytes), for people: 480 GB, 1.9 TB. */
export function sizeOf(bytes: unknown): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  const [n, unit] = bytes >= 1e12 ? [bytes / 1e12, 'TB'] : [bytes / 1e9, 'GB'];
  return `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} ${unit}`;
}

/**
 * What the installer shows when it gets no answer yet. Its own "ERROR: Aborting" follows, so
 * this says that nothing is broken and what to do next. Plain ASCII: the console has no fonts.
 */
export function waitingText(
  m: { assigned: unknown; answeredAt: string | null; reported?: unknown },
  minutes: number,
): string {
  const lines = m.reported
    ? [
        'Proxmox VE is installed on this machine, but it started from the ISO again.',
        'Remove the ISO or USB stick, then type "exit" here:',
        'it then starts from its disk, and StrataProx goes on.',
      ]
    : m.answeredAt
      ? [
          'This machine got its answer already, but did not report that it was installed.',
          'To install it again: on the StrataProx page take it back, assign it again,',
          'then restart it from the ISO.',
        ]
      : m.assigned
        ? [
            `The assignment of this machine ran out (it is kept for ${minutes} minutes).`,
            'On the StrataProx page take it back and assign it again,',
            'then restart it from the ISO.',
          ]
        : [
            'Nothing is wrong: this is the first step.',
            'This machine is now listed in StrataProx under "Machines that asked".',
            'Assign it to a planned server there, then restart it from the ISO',
            `(type "exit" here) within ${minutes} minutes. It then installs by itself.`,
          ];
  return `\n\n===== StrataProx =====\n${lines.join('\n')}\n======================\n\n`;
}
/** How long after its answer a server may fetch its first-boot script and report. */
const AFTER_ANSWER = 24 * 3600_000;
/** Machines nobody assigned are forgotten after a day. */
const FORGET_AFTER = 24 * 3600_000;
/** How often an installed machine is looked for until it has started from its disk. */
const LOOK_EVERY = 10_000;
const MAX_MACHINES = 64;
const PASSWORD_MIN = 8;
/** Placeholders some firmware has instead of a serial number. */
const NO_SERIAL =
  /^(|0+|none|n\/a|default string|to be filled by o\.e\.m\.?|system serial number|not specified|0123456789)$/i;

interface StoredMachine extends InstallMachine {
  reportToken: string;
  firstBootToken: string;
  /** The project as it was assigned, so the answer does not change after. */
  project?: string;
}

interface Stored {
  /** The deployment this belongs to. */
  deployment: string;
  secret: string;
  passwordHash: string | null;
  machines: StoredMachine[];
}

/** What the deployment tells about itself. */
export interface InstallHost {
  /** Null when there is no deployment. */
  createdAt: () => string | null;
  /** Planned servers: index and host name. */
  servers: () => { index: number; hostname: string }[];
  /** The project for the answers: the stored copy when the service keeps it. */
  project: (given: string) => string;
  /** Pins the host key the installer reported. */
  pin: (index: number, hostKey: string) => void;
  /** Whether the server answers over SSH with the key that was pinned. */
  up: (index: number) => Promise<boolean>;
  /** The block that lets the deploy key in. */
  block: (index: number) => string;
}

const random = () => randomBytes(24).toString('base64url');
const str = (v: unknown, max = 128): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;

/** Its first start: only after it reported, as the installer fetches the script for it before. */
const startedAt = (m: StoredMachine): string | null =>
  m.firstBootAt && m.reported && Date.parse(m.firstBootAt) >= Date.parse(m.reported.at)
    ? m.firstBootAt
    : null;

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export class AutoInstall {
  private readonly file: string;
  private readonly host: InstallHost;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly fingerprint: () => string;
  private data: Stored | null = null;
  /** When each installed machine was last looked for. */
  private readonly looked = new Map<string, number>();

  constructor(
    dir: string,
    host: InstallHost,
    log: (line: string) => void,
    { now = Date.now, fingerprint = () => '' }: { now?: () => number; fingerprint?: () => string },
  ) {
    this.file = join(dir, 'install.json');
    this.host = host;
    this.log = log;
    this.now = now;
    this.fingerprint = fingerprint;
  }

  /** What belongs to the current deployment; nothing without one. */
  private get stored(): Stored {
    const deployment = this.host.createdAt();
    if (!deployment) throw new ServiceError('notFound');
    if (this.data?.deployment !== deployment) {
      try {
        const read = JSON.parse(readFileSync(this.file, 'utf8')) as Stored;
        this.data = read.deployment === deployment ? read : null;
      } catch {
        this.data = null;
      }
      this.data ??= { deployment, secret: random(), passwordHash: null, machines: [] };
    }
    return this.data;
  }

  private save() {
    writePrivate(this.file, JSON.stringify(this.stored));
  }

  private stamp = () => new Date(this.now()).toISOString();

  state(): InstallState {
    const s = this.stored;
    this.forget();
    this.look();
    return {
      token: `strataprox:${s.secret}`,
      fingerprint: this.fingerprint(),
      password: s.passwordHash !== null,
      machines: s.machines.map((m) => ({
        id: m.id,
        firstSeen: m.firstSeen,
        lastSeen: m.lastSeen,
        serial: m.serial,
        vendor: m.vendor,
        model: m.model,
        // Machines listed before 2026-12-21 kept a link flag instead of the name.
        nics: m.nics.map((n) => ({ mac: n.mac, name: typeof n.name === 'string' ? n.name : '' })),
        assigned: m.assigned,
        answeredAt: m.answeredAt,
        reported: m.reported,
        firstBootAt: startedAt(m),
      })),
    };
  }

  /** The root password of the installed servers; only its hash is kept. */
  setPassword(password: string) {
    if (password.length < PASSWORD_MIN || password.length > 1024) throw new ServiceError('short');
    this.stored.passwordHash = sha512Crypt(password);
    this.save();
    this.log('Install: root password set');
  }

  /** Whether this deployment installed the server, by the installer's own report. */
  installed(server: number): boolean {
    return this.stored.machines.some((m) => m.assigned?.server === server && m.reported !== null);
  }

  /** Assigns a machine to a planned server; its next request gets the answer. */
  assign(
    id: string,
    server: number,
    managementMac: string,
    bootDisks: { property: string; pattern: string },
    project: string,
  ) {
    const s = this.stored;
    if (!s.passwordHash) throw new ServiceError('noPassword');
    const machine = s.machines.find((m) => m.id === id);
    if (!machine) throw new ServiceError('notFound');
    const planned = this.host.servers().find((x) => x.index === server);
    if (!planned) throw new ServiceError('input');
    if (!machine.nics.some((n) => n.mac === managementMac)) throw new ServiceError('input');
    if (!bootDisksOk(bootDisks)) throw new ServiceError('input');
    if (s.machines.some((m) => m !== machine && m.assigned?.server === server && !m.reported))
      throw new ServiceError('taken');
    const text = this.host.project(project);
    const parsed = parseProjectFile(text);
    if (!parsed.ok) throw new ServiceError('input');
    if (!bootDisksOk(bootDisks, parsed.project.config.storage.bootDisk === 'zfs-mirror'))
      throw new ServiceError('input');
    // The installer would stop at it, on a server that nobody stands in front of.
    if (regionProblems(parsed.project.config.install).length > 0) throw new ServiceError('input');
    Object.assign(machine, {
      assigned: {
        server,
        managementMac,
        bootDisks: { property: bootDisks.property, pattern: bootDisks.pattern },
        at: this.stamp(),
      },
      answeredAt: null,
      reported: null,
      firstBootAt: null,
      reportToken: random(),
      firstBootToken: random(),
      project: text,
    });
    this.save();
    this.log(`Install: ${machine.serial || machine.nics[0]?.mac} assigned to ${planned.hostname}`);
  }

  /** Takes an assignment back, or forgets a machine that is not assigned. */
  release(id: string) {
    const s = this.stored;
    const machine = s.machines.find((m) => m.id === id);
    if (!machine) throw new ServiceError('notFound');
    // Also an installed one, to install it again: nothing of the last time counts any more.
    if (machine.assigned)
      Object.assign(machine, {
        assigned: null,
        project: undefined,
        answeredAt: null,
        reported: null,
        firstBootAt: null,
      });
    else s.machines = s.machines.filter((m) => m !== machine);
    this.save();
  }

  /**
   * Looks whether installed machines have started from their disk; while the page is open, as
   * it asks for the state every few seconds. The installer itself has no SSH.
   */
  private look() {
    for (const m of this.stored.machines) {
      const { assigned, reported } = m;
      if (!assigned || !reported || startedAt(m)) continue;
      if (this.now() - (this.looked.get(m.id) ?? 0) < LOOK_EVERY) continue;
      this.looked.set(m.id, this.now());
      void this.host.up(assigned.server).then(
        (up) => {
          // Taken back or ended meanwhile: this no longer counts.
          if (!up || m.reported !== reported || !this.data?.machines.includes(m)) return;
          if (startedAt(m)) return;
          m.firstBootAt = this.stamp();
          this.save();
          this.log(`Install: ${this.name(assigned.server)} started from its disk`);
        },
        () => undefined,
      );
    }
  }

  private forget() {
    const s = this.stored;
    const old = this.now() - FORGET_AFTER;
    const kept = s.machines.filter((m) => m.assigned || Date.parse(m.lastSeen) > old);
    if (kept.length !== s.machines.length) {
      s.machines = kept;
      this.save();
    }
  }

  /**
   * The installer asks. `authorization` is its header, `base` the address it reached the
   * service at. The answer for an assigned machine; any other gets only a status, and is
   * listed when the token was right.
   */
  answer(
    authorization: string,
    body: string,
    base: string,
  ): { text: string } | { status: number; message?: string } {
    let s: Stored;
    try {
      s = this.stored;
    } catch {
      return { status: 404 };
    }
    if (!same(authorization, `Bearer strataprox:${s.secret}`)) return { status: 401 };
    let info: Record<string, unknown>;
    try {
      info = obj(JSON.parse(body));
    } catch {
      return { status: 400 };
    }
    const system = obj(obj(info.dmi).system);
    const nics = (Array.isArray(info.network_interfaces) ? info.network_interfaces : [])
      .map(obj)
      .map((n) => ({
        mac: str(n.mac).toLowerCase(),
        // `link` is the card's name (ens18), not whether a cable is in.
        name: str(n.link, 32),
      }))
      .filter((n) => MAC.test(n.mac))
      .slice(0, 32);
    if (nics.length === 0) return { status: 400 };
    const serial = str(system.serial);
    const id = createHash('sha256')
      .update(
        nics
          .map((n) => n.mac)
          .sort()
          .join(','),
      )
      .digest('hex')
      .slice(0, 16);
    const at = this.stamp();
    let machine = s.machines.find((m) => m.id === id);
    if (!machine) {
      this.forget();
      if (s.machines.length >= MAX_MACHINES) return { status: 429 };
      machine = {
        id,
        firstSeen: at,
        lastSeen: at,
        serial: NO_SERIAL.test(serial) ? '' : serial,
        vendor: str(system.manufacturer ?? system.vendor ?? system.sys_vendor),
        model: str(system.name ?? system.product_name ?? system.product),
        nics,
        assigned: null,
        answeredAt: null,
        reported: null,
        firstBootAt: null,
        reportToken: random(),
        firstBootToken: random(),
      };
      s.machines.push(machine);
      this.log(`Install: unknown machine asked (${machine.serial || nics[0]!.mac})`);
    }
    machine.lastSeen = at;
    const a = machine.assigned;
    const due = a && !machine.answeredAt && this.now() - Date.parse(a.at) < ANSWER_FOR;
    if (!a || !due || !machine.project || !s.passwordHash) {
      this.save();
      return { status: 404, message: waitingText(machine, ANSWER_MINUTES) };
    }
    const parsed = parseProjectFile(machine.project);
    if (!parsed.ok) return { status: 404, message: waitingText(machine, ANSWER_MINUTES) };
    const text = fetchedAnswer(parsed.project.config, a.server, {
      passwordHash: s.passwordHash,
      managementMac: a.managementMac,
      bootDisks: a.bootDisks,
      base,
      fingerprint: this.fingerprint(),
      reportToken: machine.reportToken,
      firstBootToken: machine.firstBootToken,
    });
    machine.answeredAt = at;
    this.save();
    this.log(`Install: answer sent to ${this.name(a.server)}`);
    return { text };
  }

  private name(index: number) {
    return this.host.servers().find((x) => x.index === index)?.hostname ?? String(index);
  }

  /** Who may still report or fetch: answered, and not long ago. */
  private answered(match: (m: StoredMachine) => boolean): StoredMachine | null {
    let s: Stored;
    try {
      s = this.stored;
    } catch {
      return null;
    }
    const m = s.machines.find(match);
    if (!m?.assigned || !m.answeredAt) return null;
    return this.now() - Date.parse(m.answeredAt) < AFTER_ANSWER ? m : null;
  }

  /** The installer's report at the end: pins the server's host key. */
  report(body: string): boolean {
    let info: Record<string, unknown>;
    try {
      info = obj(JSON.parse(body));
    } catch {
      return false;
    }
    const token = str(info.token, 256);
    const m = token ? this.answered((x) => same(x.reportToken, token)) : null;
    if (!m) return false;
    const key = str(obj(info['ssh-public-host-keys']).ed25519, 2048)
      .split(/\s+/)
      .slice(0, 2)
      .join(' ');
    if (!isHostKey(key)) return false;
    this.host.pin(m.assigned!.server, key);
    const disks = (Array.isArray(info.disks) ? info.disks : [])
      .map(obj)
      .filter((d) => d['is-bootdisk'] === true)
      .map((d) => {
        const udev = obj(d['udev-properties']);
        const name = str(udev.DEVNAME ?? udev.ID_SERIAL ?? udev.ID_MODEL).replace(/^\/dev\//, '');
        const about = [str(udev.ID_MODEL), sizeOf(d.size)].filter(Boolean).join(', ');
        return name && about ? `${name} (${about})` : name;
      })
      .filter(Boolean)
      .slice(0, 8);
    m.reported = { at: this.stamp(), fqdn: str(info.fqdn, 253), bootDisks: disks };
    this.save();
    this.log(`Install: ${this.name(m.assigned!.server)} installed, host key pinned`);
    return true;
  }

  /** The block that lets the deploy key in; the installer fetches it, the first boot runs it. */
  firstBoot(token: string): string | null {
    const m = this.answered((x) => same(x.firstBootToken, token));
    if (!m) return null;
    this.log(`Install: ${this.name(m.assigned!.server)} fetched its first-boot script`);
    return `#!/bin/bash\n# StrataProx: lets the deploy key in at the first boot.\nset -e\n${this.host.block(m.assigned!.server)}`;
  }
}

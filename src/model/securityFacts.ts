// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What StrataProx knows about holes in the software of the servers and guests (engine/securityCheck.ts). */

export interface Hole {
  /** CVE-2026-1234, or the number a maker gave it. */
  id: string;
  title: string;
  /** What a notice of its maker stands for. */
  cves?: string[];
  /** Known to be used in attacks (CISA). */
  attacked?: boolean;
  /** How likely an attack in the next 30 days is, 0 to 1 (EPSS); missing = not rated. */
  likely?: number;
  /** When it was first found here, ISO; `initial`: at the first comparison ever, so it is not new. */
  since?: string;
  initial?: true;
  url: string;
}

/**
 * `update`: a repaired version is there. `restart`: it is installed, but the old one still runs.
 * `newer`: only a newer series or release has the repair. `pro`: Ubuntu gives it only to those with Ubuntu Pro.
 * `waiting`: no repair yet.
 */
export const HOLE_STATES = ['update', 'restart', 'newer', 'pro', 'waiting'] as const;
export type HoleState = (typeof HOLE_STATES)[number];

/** The holes of one source package on one machine that have the same answer. */
export interface Finding {
  package: string;
  installed: string;
  state: HoleState;
  /** From here on it is repaired. */
  fixed?: string;
  /** Who says so. */
  from:
    | 'debian'
    | 'proxmox'
    | 'alpine'
    | 'ubuntu'
    | 'almalinux'
    | 'rocky'
    | 'rhel'
    | 'fedora'
    | 'suse'
    | 'opensuse'
    | 'synology'
    | 'qnap'
    | 'truenas'
    | 'freebsd'
    | 'opnsense'
    | 'pfsense'
    | 'ipfire'
    | 'unifi';
  holes: Hole[];
}

/** A service that was started before its files were replaced by an update. */
export interface Stale {
  unit: string;
  files: string[];
}
export interface ProcessorHoles {
  /** Not protected, in the words of the kernel. */
  open: { id: string; text: string }[];
  /** Somebody switched the protection off (`mitigations=off`). */
  off: boolean;
  /** Its updates for the processor are not installed as a package. */
  noMicrocode: boolean;
}

export interface CheckedMachine {
  /**
   * `app`: a container of Docker or Podman, inside of a guest or a server. `device`: a Linux
   * machine StrataProx reads by itself, beside the cluster or a VM from the inside.
   */
  kind: 'server' | 'container' | 'vm' | 'app' | 'device';
  /** Of a guest, or of the one it runs in. */
  id?: number;
  /** The server it runs on, or its own name. */
  node: string;
  name: string;
  /** “Debian 13”; '' = not told. */
  system: string;
  /** Of a guest or a device: the addresses of its network cards, to tell that they are the same. */
  macs?: string[];
  /** Packages that were compared. */
  checked: number;
  findings: Finding[];
  /** Holes the maker calls minor and repairs with the next bigger update. */
  minor: number;
  /** Packages nobody has a list for: from another source than the system itself. */
  elsewhere: string[];
  /** Of an `app`: `nginx:1.27`, and the guest it runs in ('' = on the server itself). */
  image?: string;
  inside?: string;
  /** Docker or Podman is there, but none of its containers was read. */
  docker: boolean;
  /** A NAS: who made it. `noApps`: which apps it has is not known. */
  nas?: 'truenas' | 'synology' | 'qnap';
  noApps?: true;
  /** A firewall: which one. `noApps`: its packages are not known; `noBase`: nor the FreeBSD below. */
  firewall?: 'opnsense' | 'pfsense' | 'ipfire' | 'unifi';
  /** Its maker publishes no list of holes: only a few are known. */
  noList?: true;
  /** The newest version of a firewall, when it is not that one. */
  newest?: string;
  noBase?: true;
  /** The day its maker last named this line of versions, long ago; '' = never. */
  quietSince?: string;
  /** Its list of packages is not complete, so there can be more. */
  cut?: true;
  /** The advisories of Proxmox could not be fetched so far, and it has packages of Proxmox. */
  noAdvisories?: true;
  /** Missing = not read. */
  stale?: Stale[];
  /** Of a server; missing = not read. */
  cpu?: ProcessorHoles;
  /** The list of its maker names only what is repaired, not what still waits for it. */
  onlyFixed?: true;
  /** Since when its system gets no more free security updates. */
  ended?: string;
  /**
   * Why nothing could be said at all; missing = it was compared. Of a VM: its `agent` does not
   * answer, it `refused` to hand out files, or the list of its packages was not found (`files`).
   * An `image` with nothing but a program has no list of packages; that of others lies in a
   * `database` that could not be read there. Of a NAS: its maker has said nothing about this very
   * `release`. The read took too long (`late`),
   * or the server could not be read (`unread`).
   */
  unknown?:
    | 'system'
    | 'old'
    | 'list'
    | 'packages'
    | 'agent'
    | 'refused'
    | 'files'
    | 'image'
    | 'database'
    | 'release'
    | 'late'
    | 'unread';
}

/** A hole somebody decided to live with for a while. */
export interface AcceptedHole {
  key: string;
  package: string;
  hole: string;
  reason: string;
  /** There was no update to install for it then; as soon as there is one, it counts again. */
  waiting: boolean;
  at: string;
  until: string;
  /** '' = with a single login. */
  by: string;
}

export interface SecurityReport {
  /** When it was compared, and of when the read is. */
  at: string;
  readAt: string;
  machines: CheckedMachine[];
  /** Of the first comparison ever: what was there then is not new. */
  first?: string;
  /** How it stood some weeks ago. */
  before?: { day: string; attacked: number; repair: number; waiting: number };
  /** Guests that run, but of which nothing was read: VMs, or containers of a server that failed. */
  unread: {
    id: number;
    name: string;
    kind: 'vm' | 'container';
    node: string;
    macs?: string[];
    /**
     * Of a VM: nobody has allowed it yet (`allow`), there is no list for its `system`, its
     * `agent` does not answer, or it is allowed and the next read will tell (`soon`).
     * Of any guest: it was `off`.
     */
    why?: 'allow' | 'system' | 'agent' | 'soon' | 'off';
  }[];
  /** VMs that run with the QEMU from before an update. */
  oldVms: { id: number; name: string; node: string }[];
  /** Lists that were never fetched so far. */
  missing?: ('proxmox' | 'attacked')[];
  /** Containers of Docker beyond the number that is read. */
  appsLeft?: number;
  /** Of devices: containers neither Docker nor Podman told about, such as those of Kubernetes. */
  appsOther?: number;
  /** Advisories about installed packages that no program can read. */
  look: { id: string; title: string; url: string }[];
}

/** What StrataProx knows about holes in the software of the servers and guests (engine/securityCheck.ts). */

export interface Hole {
  /** CVE-2026-1234, or the number a maker gave it. */
  id: string;
  title: string;
  /** Known to be used in attacks (CISA). */
  attacked?: boolean;
  /** How likely an attack in the next 30 days is, 0 to 1 (EPSS); missing = not rated. */
  likely?: number;
  url: string;
}

/**
 * `update`: a repaired version is there. `restart`: it is installed, but the old one still runs.
 * `newer`: only a newer series or release has the repair. `waiting`: no repair yet.
 */
export const HOLE_STATES = ['update', 'restart', 'newer', 'waiting'] as const;
export type HoleState = (typeof HOLE_STATES)[number];

/** The holes of one source package on one machine that have the same answer. */
export interface Finding {
  package: string;
  installed: string;
  state: HoleState;
  /** From here on it is repaired. */
  fixed?: string;
  /** Who says so. */
  from: 'debian' | 'proxmox';
  holes: Hole[];
}

export interface CheckedMachine {
  kind: 'server' | 'container';
  /** Of a guest. */
  id?: number;
  /** The server it runs on, or its own name. */
  node: string;
  name: string;
  /** “Debian 13”; '' = not told. */
  system: string;
  /** Packages that were compared. */
  checked: number;
  findings: Finding[];
  /** Holes the maker calls minor and repairs with the next bigger update. */
  minor: number;
  /** Packages nobody has a list for: from another source than the system itself. */
  elsewhere: string[];
  /** Docker or Podman is there; what is in its images was not looked at. */
  docker: boolean;
  /** Why nothing could be said at all; missing = it was compared. */
  unknown?: 'system' | 'old' | 'list' | 'packages';
}

export interface SecurityReport {
  /** When it was compared, and of when the read is. */
  at: string;
  readAt: string;
  machines: CheckedMachine[];
  /** Guests that run, but of which nothing was read: VMs, or containers of a server that failed. */
  unread: { id: number; name: string; kind: 'vm' | 'container'; node: string }[];
  /** Advisories about installed packages that no program can read. */
  look: { id: string; title: string; url: string }[];
}

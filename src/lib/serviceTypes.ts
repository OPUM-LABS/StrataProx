// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReportedFrom } from '../engine/reportedNetwork.ts';
import type { Brand } from '../engine/report/brand.ts';
import type { Licence, LicenceState } from './licence.ts';
import type { AcceptedHole, SecurityReport } from '../model/securityFacts.ts';
import type { ServerDisk, ServerFacts } from '../model/serverFacts.ts';
import type { Customer, Right, Rights } from './rights.ts';
import type { OpenPart } from './scriptOutput.ts';
/** What the self-hosted service and the app tell each other (PLAN.md v2.0 item 3). */

export type ReadErrorKind = 'hostKey' | 'denied' | 'unreachable' | 'failed' | 'data';

/**
 * The script on a server, as the last read told: `update` = it reads, but a newer one can do more;
 * `outdated` = it leaves out some of what this version asks for; `unknown` = no read since it was
 * put there.
 */
export type ScriptStanding = 'current' | 'update' | 'outdated' | 'unknown';

export interface ServiceServer {
  id: string;
  /** Name or address, with `:port` when it is not 22. */
  address: string;
  fingerprint: string;
  reading: boolean;
  /** When somebody stopped its latest read. */
  stopped?: string;
  /** The newest read that worked; kept when a later one fails. */
  last: {
    at: string;
    name: string;
    servers: number;
    failed: number;
    /** It is a backup server, not one of a cluster. */
    backup?: boolean;
  } | null;
  /** Why the latest attempt failed, or null. */
  error: { at: string; kind: ReadErrorKind; detail: string } | null;
  /** The collector on the server is another one than the app's. */
  outdated: boolean;
  /** Missing where nothing is read. */
  script?: ScriptStanding;
  /** A Linux machine that is no Proxmox server (engine/machineScript.ts). */
  machine?: true;
  /** A NAS: its key shows nothing but versions, and signs in as `signIn`. */
  nas?: true;
  /** OPNsense or pfSense, in the same way; its key is put in on its own page. */
  firewall?: true;
  /** One of these with a key in a file, as root. */
  ipfire?: true;
  /** Of one that was entered: which system was chosen. */
  system?: string;
  /** Entered by somebody, as there is no way in: nothing is read. */
  manual?: true;
  /** Of a machine: who signed in there when it was set up. */
  signIn?: string;
  /** Whose it is. */
  customer?: string;
  /** The projects that use it, of those whoever asks may see. */
  usedBy?: { id: string; name: string }[];
  /** Others use it as well, which they may not see. */
  usedElsewhere?: true;
  /** What whoever asks may do with it. */
  right?: Right;
}

/** Names of accounts, as Linux allows them. */
export const isAccount = (name: string): boolean => /^[a-z_][a-z0-9_.-]{0,31}$/i.test(name);

/** When the service reads every server at night, and how many days it keeps (v2.0 item 4). */
export interface ReadSchedule {
  /** HH:MM in the time zone of StrataProx. */
  at: string;
  keepDays: number;
}
export const READ_TIME_DEFAULT = '02:30';
export const READ_KEEP_DEFAULT = 90;

export interface ServiceState {
  /** The public key that may read. */
  key: string;
  schedule: ReadSchedule;
  /** Time zone of StrataProx, e.g. `Europe/Zurich`. */
  zone: string;
  servers: ServiceServer[];
}

export type ServiceErrorCode =
  /** The backup of StrataProx itself: no passphrase set, nothing can be written there. */
  | 'backupKey'
  | 'backupFolder'
  | 'backupBusy'
  /** No backup at all, not whole, or of a newer StrataProx. */
  | 'backupFile'
  | 'backupDamaged'
  | 'backupNewer'
  /** The one before a restore did not work, so nothing was restored. */
  | 'backupBefore'
  /** The other computer: the copy did not work, or its account may start nothing. */
  | 'backupCopy'
  | 'backupShell'
  /** Password and code are needed once more. */
  | 'unlock'
  | 'otherHostKey'
  | 'address'
  | 'noAnswer'
  | 'known'
  /** The number of another customer or project. */
  | 'numberKnown'
  | 'notFound'
  | 'busy'
  /** Somebody stopped it before it was over. */
  | 'stopped'
  | 'input'
  /** Deployments (item 5). */
  | 'exists'
  | 'short'
  | 'passphrase'
  | 'closed'
  | 'differs'
  /** Files of customers: their folder is not there or cannot be written; one is too large. */
  | 'filesFolder'
  /** Somebody else changed the snippet meanwhile. */
  | 'fileNewer'
  | 'fileGone'
  | 'snippetNewer'
  /** Somebody else deleted it, or it never was theirs to see. */
  | 'snippetGone'
  | 'fileSize'
  | 'running'
  | 'dryFirst'
  | 'answered'
  | 'addresses'
  | 'names'
  /** The server did not take the root password. */
  | 'password'
  /** A Linux machine: it is a Proxmox server, lets nobody in as root, or gives no root rights. */
  | 'proxmox'
  | 'rootLogin'
  | 'noSudo'
  /** IPFire: it is none. */
  | 'noIpFire'
  /** A NAS: it is none, keeps its keys itself, or has no folder for them that is safe. */
  | 'noNas'
  | 'trueNas'
  | 'noHome'
  | 'homeOpen'
  /** This is not what a version of that system looks like. */
  | 'version'
  /** Installing by itself (item 6): no root password set yet. */
  | 'noPassword'
  | 'passwordUsed'
  /** Another machine is assigned to this server already. */
  | 'taken'
  /** Proxmox's ISO tool is not installed here (only for 64-bit Intel/AMD). */
  | 'noTool'
  /** An uploaded ISO that is on none of Proxmox's lists. */
  | 'unknownIso'
  /** DHCP for the installer: dnsmasq is not installed, another server answers, no rights. */
  | 'noDhcp'
  | 'dhcpTaken'
  | 'dhcpRights'
  /** A VLAN for the installer needs a Proxmox VE ISO 9.3 or newer. */
  | 'oldIso'
  /** Too little room on the disk of StrataProx for an ISO. */
  | 'noRoom'
  /** Another project's deployment plans a server with the same name or address. */
  | 'overlap'
  /** The mail account is another one, so its password is needed. */
  | 'mailPassword'
  /** What answers there is no vCenter and no ESXi host. */
  | 'noVsphere'
  /** A connection that another project still needs. */
  | 'inUse'
  /** No licence, or none that StrataProx has issued; it is over; the picture is none. */
  | 'licence'
  | 'licenceEnded'
  | 'logo'
  /** The rights of whoever asks do not go that far. */
  | 'denied';

/** The own logo on the documents, for administrators. */
export interface BrandingState {
  licence: (Licence & { state: LicenceState }) | null;
  /** As it was set, whether it counts or not. */
  brand: Brand;
}

/** Where VMs move here from. */
export type OldPlatform = 'vmware' | 'hyperv';

/** The mail after the nightly read. */
export interface MailSettings {
  host: string;
  port: number;
  security: 'starttls' | 'tls' | 'none';
  /** '' = without signing in. */
  user: string;
  from: string;
  to: string[];
  /** Only when something is new, or every night. */
  when: 'new' | 'always';
  locale: 'en' | 'de';
}
export type MailErrorKind = 'connect' | 'certificate' | 'noTls' | 'login' | 'refused' | 'answer';
/** `refused`: it went to the others, but the mail server did not take these. */
export type MailResult =
  { ok: true; refused?: string[] } | { ok: false; kind: MailErrorKind; detail: string };
export interface MailState {
  settings: MailSettings | null;
  hasPassword: boolean;
  last: (MailResult & { at: string }) | null;
}

/** Ways besides email, for the same report (service/channels.ts). */
export const CHANNEL_KINDS = ['gotify', 'ntfy', 'apprise', 'slack', 'discord', 'webhook'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export interface Channel {
  id: string;
  kind: ChannelKind;
  name: string;
  /** Only the host where the address itself opens the door, such as for Slack. */
  where: string;
  /** For ntfy. */
  topic: string;
  hasToken: boolean;
  when: 'new' | 'always';
  /** Everything, or only how much is wrong and due, without a name. */
  says: 'all' | 'counts';
  locale: 'en' | 'de';
  last: (ChannelResult & { at: string }) | null;
}
export type ChannelErrorKind = 'connect' | 'certificate' | 'denied' | 'notFound' | 'refused';
export type ChannelResult = { ok: true } | { ok: false; kind: ChannelErrorKind; detail: string };
/** What the page sends; `url` and `token` null = the one that is there. */
export interface ChannelDraft extends Pick<
  Channel,
  'kind' | 'name' | 'topic' | 'when' | 'says' | 'locale'
> {
  id: string | null;
  url: string | null;
  token: string | null;
}

/** Where the last message of StrataProx did not get through, for administrators. */
export interface Unsent {
  /** `mail`, or that of another way (`Channel`). */
  id: string;
  /** '' = the email. */
  name: string;
  at: string;
}

/** A project kept by the service (decision (a)): what the list shows of it. */
export interface ProjectInfo {
  id: string;
  name: string;
  /** Goes up with every save. */
  revision: number;
  savedAt: string;
  /** Saved by the nightly read of its servers (v2.0 item 4). */
  byRead?: boolean;
  /** Who saved it, when several people can sign in. */
  by?: string;
  /** The state before a reset, a restore, the end of a change or other servers. */
  marked?: boolean;
  /** What somebody called this version. */
  label?: string;
  /** The change that was open in it. */
  change?: string;
  /** Names this revision: after a backup was put back, a number can stand for another one. */
  tag?: string;
  /** Whose it is. */
  customer?: string;
  /** Its own number (ownNumbers.ts). */
  number?: string;
  /** What whoever asks may do with it. */
  right?: Right;
  /** Who has it open right now, without whoever asks. */
  open?: string[];
}
/** A deleted project the service still keeps. */
export interface DeletedProject extends ProjectInfo {
  /** Its folder among the deleted ones. */
  key: string;
  deletedAt: string;
}
/** A project as the service keeps it: a project file. */
export interface StoredProject {
  id: string;
  revision: number;
  text: string;
  /** The tags of its revisions so far, its own last. */
  tags?: string[];
  /** Who saved it, when several people can sign in. */
  by?: string;
  /** Nobody did: StrataProx wrote down what it has read from the servers. */
  byRead?: boolean;
  /** They went back to an older version: when that one was saved. */
  back?: string;
}

/** What the container was installed for: only to read, or also to set up new servers. */
export type ServiceMode = 'read' | 'deploy';

export const DEPLOY_STEPS = [
  'check',
  'setup',
  'cluster',
  'join',
  'read',
  'backup',
  'disks',
  'restore',
] as const;
/**
 * Asks the server whether it is empty; the setup or the cluster script, first as a dry run;
 * lets it join the cluster; reads it with the collector; the backup server's script; clears
 * the data disks chosen in its question; brings the guests of a lost cluster back.
 */
export type DeployStep = (typeof DEPLOY_STEPS)[number];
export type RefusedCode = 'pve' | 'host' | 'guests' | 'cluster' | 'pbs' | 'datastore';

/** The number of the backup server in a deployment; the planned servers count from 1. */
export const BACKUP_SERVER = 0;
/** The number of the QDevice witness, which has no key of the deployment. */
export const QDEVICE_SERVER = -1;

/** What a running script wants to know. */
export interface DeployQuestion {
  id: number;
  /** `disks`: which of the listed ones to clear, see lib/usedDisks.ts. */
  kind: 'confirm' | 'erase' | 'text' | 'secret' | 'disks';
  /** The server whose disks are erased. */
  host: string;
  /** A question the service may answer itself, such as the backup token's secret. */
  tag?: string;
  text: string;
  /** When the service heard of it first. */
  at?: string;
  /** Seconds until its script goes on without the answer, for the one about the firewall. */
  left?: number;
}

export interface DeployRun {
  n: number;
  /** 1-based number of the server. */
  server: number;
  step: DeployStep;
  /** It changes the server; otherwise a dry run. Missing in runs from before part 2. */
  apply?: boolean;
  question?: DeployQuestion | null;
  /** The connection is lost at the moment; the script goes on. */
  waiting?: boolean;
  /** What a check found: whether the server is in a cluster. */
  inCluster?: boolean;
  /** Disks besides the system's that hold data, as a check or the clearing left them. */
  usedDisks?: string[];
  /** A read that waits until the server has restarted. */
  restarting?: boolean;
  /** The server restarts after it. */
  reboot?: boolean;
  /** A dry run that found nothing left to change. */
  nothing?: boolean;
  /** How many problems its output names, though it ran to its end. */
  problems?: number;
  /** By name of a server: what the cluster script misses there. */
  missing?: Record<string, string[]>;
  /** By name of a server: its disks that were not to be used. */
  leftDisks?: Record<string, string[]>;
  /** Disks somebody said no to when it asked whether it may use them. */
  leftOut?: number;
  /** What the script left open: refused when it asked, or still waiting. A dry run tells as well. */
  open?: OpenPart[];
  /** SHA-256 of the setup script it ran, to tell whether the design has changed since. */
  scriptHash?: string;
  /** The same for the cluster and the backup server's script: of the design alone. */
  designHash?: string;
  at: string;
  /** null while it runs. */
  end: string | null;
  /** `blocked`: the script stopped before something else is done, which its output says. */
  result: 'ok' | 'stopped' | 'refused' | 'outdated' | 'lost' | 'blocked' | ReadErrorKind | null;
  /** Why it was refused; `detail` is the number of guests, the cluster or the host name. */
  refused: RefusedCode | null;
  detail: string;
}

export interface DeployServer {
  index: number;
  hostname: string;
  address: string;
  /** Of the confirmed host key; null until it is connected. */
  fingerprint: string | null;
  /** The backup server only: whether the plan names it, which its key then checks. */
  named?: boolean;
  /** The backup server only: its datastore, when that is not called store1. */
  store?: string;
}

/** How long an assignment waits for its installer (v2.0 item 6). */
export const ANSWER_MINUTES = 120;

/** A machine that booted the installer ISO and asked the service (v2.0 item 6). */
export interface InstallMachine {
  id: string;
  firstSeen: string;
  lastSeen: string;
  /** From the firmware; empty when it is a placeholder. */
  serial: string;
  vendor: string;
  model: string;
  /** `name` as the installer saw the card (ens18); the installer does not say which have a link. */
  nics: { mac: string; name: string }[];
  /** The planned server it becomes, once someone assigned it. */
  assigned: {
    server: number;
    managementMac: string;
    bootDisks: {
      property: 'ID_SERIAL' | 'ID_MODEL' | 'list';
      pattern: string;
      /** Of disks that were read: found again by these, as names can change with every start. */
      serials?: string[];
    };
    at: string;
  } | null;
  /** When the installer got its answer. */
  answeredAt: string | null;
  /** Its disks, when the ISO read it, and those a RAID controller hands over as one. */
  disks?: Pick<
    ServerDisk,
    'name' | 'sizeBytes' | 'rotational' | 'transport' | 'model' | 'serial'
  >[];
  bundled?: string[];
  /** Its boot disks were not in it any more when it asked: it got no answer. */
  disksGone?: boolean;
  /** The installer's report at the end: the boot disks it used. */
  reported: { at: string; fqdn: string; bootDisks: string[] } | null;
  /** When it had started from its disk and let StrataProx in, or was given up on (`keyMissing`). */
  firstBootAt: string | null;
  /** It runs, but did not take the deploy key by itself: its root password is needed once. */
  keyMissing?: boolean;
  /**
   * Assigned, but something answers over SSH at the address of its server before the machine got
   * its answer: most likely it started from its disk, with an older installation.
   */
  occupied?: boolean;
  /**
   * Taken back after it had its answer: it installs as this server all the same, as nothing here
   * can stop it. Until it asks again.
   */
  goesOn?: number;
  /** Taken back after it was installed as this server: it asks again only once it starts from the ISO. */
  installedAs?: number;
}

/** Installing by itself: what the ISO needs and who asked (v2.0 item 6). */
/** An open deployment, as the Projects menu lists it: one per project. */
export interface DeploymentSummary {
  /** The project it belongs to, or `legacy` for one started before projects had ids. */
  projectId: string;
  /** The project's name when it was started. */
  project: string;
  createdAt: string;
  /** Whether its key is unlocked. */
  open: boolean;
  /** Scripts still marked as running. */
  running: number;
  hosts: string[];
}

/** Whether the installer of this Proxmox VE ISO knows --vlan-id (9.3); an unnamed upload may. */
export function vlanReady(name: string): boolean {
  const v = /^proxmox-ve_(\d+)\.(\d+)-\d+\.iso$/.exec(name);
  return !v || Number(v[1]) > 9 || (Number(v[1]) === 9 && Number(v[2]) >= 3);
}

/** A network card of the container, for the installer's DHCP server. */
export interface DhcpCard {
  name: string;
  addresses: { address: string; prefix: number }[];
  /** It carries the default route: most likely the LAN, not the install network. */
  defaultRoute: boolean;
}

export interface DhcpSettings {
  card: string;
  from: string;
  to: string;
  /** Empty: none sent. */
  gateway: string;
  dns: string;
}

/** The optional DHCP server for the installer (v2.0 item 6), as one deployment sees it. */
export interface DhcpState {
  /** Whether it can be started: dnsmasq is there, and Docker does not keep it from the network. */
  available: boolean;
  /** It runs with Docker, without the install network and the rights for it. */
  closedIn: boolean;
  /** Where StrataProx itself answers; Docker can show it to browsers on another one. */
  port: number;
  cards: DhcpCard[];
  /** `mine`: started by this deployment; otherwise another one uses it. */
  running: (DhcpSettings & { at: string; mine: boolean }) | null;
  leases: { mac: string; ip: string; hostname: string | null; expires: string }[];
  /** Why it stopped by itself, e.g. dnsmasq could not open its port. */
  error: string | null;
  /** Stopped because no new server was read for hours, and nobody installs one. */
  idle?: boolean;
}

/** A Proxmox VE ISO in the service's store. */
export interface StoredIso {
  name: string;
  size: number;
  /** null until an ISO copied in by hand is checked. */
  sha256: string | null;
  /** Whether its SHA-256 is on Proxmox's list. */
  verified: boolean;
  at: string;
}

/** The installer ISO the service builds (v2.0 item 6). */
export interface IsoState {
  /** Whether proxmox-auto-install-assistant is installed in the container. */
  tool: boolean;
  /** Proxmox VE ISOs 9.2 or newer on Proxmox's server, newest first; null if not reached. */
  offered: { name: string; sha256: string }[] | null;
  /** The Proxmox VE ISOs the service keeps, for every project. */
  stored: StoredIso[];
  /** A download or upload into the store; done > total when it ended well. */
  job: {
    kind: 'download' | 'upload';
    name: string | null;
    done: number;
    total: number;
    error: string | null;
  } | null;
  /** The build of this deployment's ISO, while it runs or when it failed. */
  building: { running: boolean; from: string; error: string | null } | null;
  /** The ISO built for this deployment. */
  built: {
    name: string;
    size: number;
    at: string;
    url: string;
    /** The tag of the network the installer asks in, when it is tagged. */
    vlan: number | null;
    from: string;
    /** It reads a machine first; missing in one built before, or from an unknown Proxmox VE ISO. */
    reads?: boolean;
  } | null;
}

/** A machine without Proxmox VE that started from the ISO and told what is in it. */
export interface ReadMachine {
  id: string;
  firstSeen: string;
  /** When it was read last. */
  at: string;
  /** Only its hardware (engine/bareServers.ts). */
  facts: ServerFacts;
  /** Where it reported from; missing = not told, or read before StrataProx kept it. */
  from?: ReportedFrom;
}

/** One port of a machine that stays on, as it is just now. */
export interface LivePort {
  name: string;
  /** It has a link. */
  up: boolean;
  speedMbps: number | null;
  /** Seconds since its cable was plugged in or pulled; null = not since it is watched. */
  ago: number | null;
  /** What the switch at its other end says (LLDP); '' = not told. */
  neighbour: { name: string; port: string } | null;
}
/** A machine that stays on after it was read, to find out which port is which. */
export interface LiveMachine {
  id: string;
  /** Seconds since it reported last. */
  silent: number;
  /** The port it reports through; '' = not known. */
  via: string;
  ports: LivePort[];
  blinking: string | null;
  /** Its card cannot blink. */
  cannotBlink: string[];
  /** It was told to go on. */
  leaving: boolean;
}

/** Reading the servers of a project before there is a deployment. */
export interface ReadingState {
  /** Since when; null = not begun. */
  since: string | null;
  machines: ReadMachine[];
  /** The project has a deployment: a machine goes on with the installation once it was read. */
  installs: boolean;
  /** A machine stays on once it was read, to find out which port is which. */
  stay: boolean;
  /** One came from an ISO of before that, so it did not. */
  oldIso?: true;
  /** Machines that are on just now. */
  live: string[];
}

export interface InstallState {
  /** For prepare-iso --answer-auth-token; anyone with the ISO can read it. */
  token: string;
  /** SHA-256 of the service's certificate, for --cert-fingerprint. */
  fingerprint: string;
  /** Whether a root password is set for the installed servers. */
  password: boolean;
  machines: InstallMachine[];
}

/** Creating one guest of a project on a server (engine/guestCreate.ts), as far as it is. */
export interface GuestJob {
  guest: number;
  name: string;
  /** Number and name of the server. */
  server: number;
  host: string;
  /** `preview` only checks and shows; `read` follows once the guest is created. */
  phase: 'preview' | 'create' | 'read';
  /** null while it runs. `lost`: the connection broke, but the server goes on. */
  result: 'ok' | 'blocked' | 'failed' | 'lost' | 'password' | 'noAnswer' | null;
  /** What the script printed, without the read. */
  output: string;
  /** The read after it worked, to be fetched. */
  read: boolean;
}
/** `known`: this host key was confirmed before; `changed`: another one was. */
export interface GuestScan {
  hostKey: string;
  fingerprint: string;
  known: boolean;
  changed: boolean;
}

/**
 * What StrataProx runs itself in the rounds through the servers of a running cluster. `list`,
 * `restore`, `start`, `ask` and `remove` belong to the test of a restore.
 */
export const ROUND_STEPS = {
  // `server`: all of it for one server, one after the other. `lists`: what is there to install.
  // `off`: only while one server is out for maintenance.
  updates: ['lists', 'server', 'noout', 'empty', 'update', 'restart', 'off', 'back', 'noout-off'],
  nics: ['noout', 'empty', 'update', 'prepare', 'restart', 'undo', 'back', 'done', 'noout-off'],
  restore: ['list', 'restore', 'start', 'ask', 'remove'],
  // In which order Proxmox VE starts the guests of the services; and which VMs StrataProx may look
  // into to suggest them, or no longer: `guests` says which.
  services: ['order', 'look', 'look-off'],
  // One guest that does not work (Emergency); `guest` says which.
  guest: ['guest-start', 'guest-reboot', 'guest-force'],
  // Guests without a backup get into a job (engine/coverGuests.ts); `guests` says which.
  // One guest is backed up right now (engine/backupNow.ts); `guest` says which.
  backups: ['cover', 'save'],
} as const;
export type RoundKind = keyof typeof ROUND_STEPS;
export type RoundStep = (typeof ROUND_STEPS)[RoundKind][number];

export interface RoundJob {
  kind: RoundKind;
  step: RoundStep;
  /** Number and name of the server. */
  server: number;
  host: string;
  /** Whose backups were looked for. */
  guest?: number;
  /** Of a restart: `wait` until it is back, then `read`. After updates without one: `read`. */
  phase: 'run' | 'wait' | 'read' | 'settle';
  /** Of a whole server: what it is at. `check` = it was read, and is being judged. */
  at?: RoundStep | 'check';
  /**
   * null while it runs. `blocked`: nothing was done, or something is left to look at. `lost`: the
   * connection broke for good, the server may go on. `notBack`: it did not come back in time.
   * `unwell`: it is back, but not everything is right or known.
   */
  result:
    'ok' | 'blocked' | 'failed' | 'lost' | 'password' | 'noAnswer' | 'notBack' | 'unwell' | null;
  output: string;
  /** Of updates: whether the server has to restart now, and whether there was anything to install. */
  restart?: boolean;
  nothing?: boolean;
  /** Of a whole server: what is not well yet, or was not at the end, in words. */
  waits?: string[];
  /** The read after the restart, or after updates that need none, to be fetched. */
  read: boolean;
  startedAt: string;
  endedAt?: string;
}

export interface Deployment {
  /** The project's name as it was started. */
  project: string;
  /** The project the service keeps (decision (a)); missing in deployments from before. */
  projectId?: string;
  cluster: string;
  createdAt: string;
  publicKey: string;
  /** The key is decrypted in memory; needed for every step. */
  open: boolean;
  servers: DeployServer[];
  /** The Proxmox Backup Server, when the plan has one of its own with an address. */
  backup?: (DeployServer & { later?: true }) | null;
  /**
   * The QDevice witness, when the plan has one with an address. `prepared`: it takes the first
   * server's key, so the cluster script sets it up without a password.
   */
  witness?: (DeployServer & { prepared: boolean }) | null;
  /** Newest first. */
  runs: DeployRun[];
}

/**
 * Whether the server last let the deploy key in. A confirmed host key alone does not tell: the
 * block may have refused there, or the server was set back since. `runs` is newest first.
 */
export function letsIn(server: DeployServer, runs: DeployRun[]): boolean {
  if (!server.fingerprint) return false;
  for (const r of runs) {
    if (r.server !== server.index || !r.end) continue;
    if (r.result === 'denied' || r.result === 'hostKey') return false;
    // Nothing was learnt about the key.
    if (r.result === 'unreachable' || r.result === 'stopped') continue;
    return true;
  }
  return false;
}

/** Is the server in the planned cluster, by the latest run that tells? null = not known. */
export function isMember(runs: DeployRun[], server: number): boolean | null {
  for (const r of runs) {
    if (r.server !== server || r.result !== 'ok') continue;
    if (r.step === 'join' || (r.step === 'cluster' && r.apply)) return true;
    // Also tells when a server was set back to an earlier state.
    if (r.step === 'check' && r.inCluster !== undefined) return r.inCluster;
  }
  return null;
}

/**
 * Disks from before that still hold data on a server; once it is in the cluster or its storage was
 * set up only those the cluster script named, as what the others hold is then its own.
 */
export function oldDisks(
  runs: DeployRun[],
  server: number,
  /** What the cluster script says is not complete there: it names those that were not empty. */
  missing: readonly string[] = [],
): string[] {
  const check = runs.find((r) => r.server === server && r.usedDisks);
  const known = check?.usedDisks ?? [];
  const named = known.filter((d) => missing.some((m) => new RegExp(`\\b${d}\\b`).test(m)));
  if (named.length > 0) return named;
  // Joining touches no data disk: only the cluster script uses them, or names those it left out. Until
  // then they are as they were, and the warning went away too early (round 31).
  if (runs.some((r) => r.step === 'cluster' && r.apply)) return [];
  return check?.inCluster ? [] : known;
}

/**
 * Servers that a script changed after they were last read: the cluster script changes every
 * member. A failed read counts as one, so it is not repeated for ever.
 */
export function toRead({ runs, servers }: Pick<Deployment, 'runs' | 'servers'>): number[] {
  const changed = (r: DeployRun) =>
    r.apply && r.end && r.result !== 'refused' && r.result !== 'outdated' && r.result !== 'denied';
  // A join changes what the members see too. They are read once, after the last one: while the first
  // server is read, no other one could join.
  const all = servers.every((s, i) => i === 0 || isMember(runs, s.index) === true);
  const joined = (r: DeployRun) => all && r.step === 'join' && r.result === 'ok';
  return servers
    .filter((s) => {
      if (runs.some((r) => r.server === s.index && !r.end)) return false;
      const member = s === servers[0] || isMember(runs, s.index) === true;
      const last = runs.find(
        (r) =>
          changed(r) && (r.server === s.index || (member && (r.step === 'cluster' || joined(r)))),
      );
      const read = runs.find((r) => r.server === s.index && r.step === 'read');
      return last !== undefined && (read?.n ?? 0) < last.n && letsIn(s, runs);
    })
    .map((s) => s.index);
}

/** Steps that show what they would do before they may do it. */
export const hasDryRun = (step: DeployStep) =>
  step === 'setup' || step === 'cluster' || step === 'backup' || step === 'restore';

/** Where a server is in the order of the page. */
export type DeployStage = 'connect' | 'setup' | 'create' | 'join' | 'services' | 'backup' | 'done';

export interface ServerProgress {
  stage: DeployStage;
  /** Its turn now. */
  next: boolean;
  /** Problems the last run of a finished stage reported: something of the plan is missing. */
  left?: Partial<Record<DeployStage, number>>;
  /** Of these, what somebody said no to; without any real problem. */
  chosen?: number;
  /** Of these, how many problems the scripts reported. */
  problems?: number;
  /** Disks that were left out, and what the scripts left open. */
  disks?: number;
  open?: OpenPart[];
  /** What the cluster script, which runs on the first server, misses here. */
  missing?: string[];
  /** Disks of this server that were not to be used. */
  leftDisks?: string[];
  /** What it waits for when it is not its turn: every server set up, the cluster, a join. */
  waits: null | {
    for: 'setup' | 'create' | 'join' | 'members' | 'backup' | 'qdevice';
    host: string;
  };
}

/** Has the script nothing left to do? Its last run (after `after`) says so, or ran it all. */
function scriptDone(runs: DeployRun[], server: number, step: DeployStep, after = 0): boolean {
  const r = runs.find((x) => x.server === server && x.step === step && x.n > after);
  if (!r?.end || r.result !== 'ok') return false;
  // The cluster runs over the planned network, so without it the others need not even start.
  if (r.open?.includes('network')) return false;
  return r.apply ? !r.reboot : r.nothing === true;
}

/**
 * Each server's place in the order: connect, the setup script until nothing is left, then the
 * first server creates the cluster, the others join one after the other, and the first one sets
 * up storage and services. A single server goes from its setup straight to its storage.
 */
export const deployProgress = (d: Deployment): ServerProgress[] =>
  stagesOf(d).map((p, i) => {
    const { index, hostname } = d.servers[i]!;
    const script = d.runs.find((r) => r.step === 'cluster' && r.result === 'ok');
    // A dry run asks nothing, so it does not name the disks.
    const asked = d.runs.find((r) => r.step === 'cluster' && r.result === 'ok' && r.apply);
    const [missing, leftDisks] = p.stage === 'done' ? [script?.missing?.[hostname], asked?.leftDisks?.[hostname]] : []; // prettier-ignore
    return {
      ...withLeft(p, d.runs, index),
      ...(missing ? { missing } : {}),
      ...(leftDisks ? { leftDisks } : {}),
    };
  });

/**
 * Goes on now: a script runs, or its key is unlocked and a server is not through yet. One that was
 * left lying with its key locked does not count.
 */
export const stillSettingUp = (d: Deployment): boolean =>
  d.runs.some((r) => !r.end) || (d.open && deployProgress(d).some((p) => p.stage !== 'done'));

const SCRIPT_OF: Partial<Record<DeployStage, DeployStep>> = {
  setup: 'setup',
  services: 'cluster',
  backup: 'backup',
};

/** Adds what the last run of each finished script could not do. */
function withLeft(p: ServerProgress, runs: DeployRun[], server: number): ServerProgress {
  const left: ServerProgress['left'] = {};
  let problems = 0;
  let disks = 0;
  // While it restarts, the next run says what is still open.
  const setup = runs.find((x) => x.server === server && x.step === 'setup' && x.result === 'ok');
  const open = p.stage === 'connect' || setup?.reboot ? [] : [...(setup?.open ?? [])];
  for (const [stage, step] of Object.entries(SCRIPT_OF) as [DeployStage, DeployStep][]) {
    if (p.stage === stage || p.stage === 'connect' || (stage !== 'setup' && p.stage !== 'done'))
      continue;
    const r = runs.find((x) => x.server === server && x.step === step && x.result === 'ok');
    const n = (r?.problems ?? 0) + (r?.leftOut ?? 0) + (r?.open?.length ?? 0);
    if (n) left[stage] = n;
    problems += r?.problems ?? 0;
    disks += r?.leftOut ?? 0;
    if (stage !== 'setup') open.push(...(r?.open ?? []));
  }
  const all = Object.values(left).reduce((sum, n) => sum + n, 0);
  return {
    ...p,
    ...(all > 0 ? { left, ...(problems === 0 ? { chosen: all } : {}) } : {}),
    ...(problems > 0 ? { problems } : {}),
    ...(disks > 0 ? { disks } : {}),
    ...(open.length > 0 ? { open } : {}),
  };
}

function stagesOf({ runs, servers, cluster, backup, witness }: Deployment): ServerProgress[] {
  // The storage step connects the backup server, with the token its script made.
  const saved = backup ? runs.find((r) => r.server === BACKUP_SERVER && r.step === 'backup' && r.apply && r.result === 'ok') : undefined; // prettier-ignore
  // Ceph, the jobs and the firewall need no backup server: somebody may say that it comes later.
  const backupLeft = backup && !backup.later && !scriptDone(runs, BACKUP_SERVER, 'backup') ? backup.hostname : ''; // prettier-ignore
  const first = servers[0]!;
  const ready = servers.map((s) => letsIn(s, runs) && scriptDone(runs, s.index, 'setup'));
  const allReady = ready.every(Boolean);
  const done = (stage: DeployStage, next: boolean, waits: ServerProgress['waits'] = null) => ({
    stage,
    next,
    waits: next ? null : waits,
  });
  const created = runs.findLast(
    (r) => r.server === first.index && r.step === 'cluster' && r.apply && r.result === 'ok',
  );
  const member = (i: number) =>
    i === 0
      ? cluster === '' || isMember(runs, first.index) === true
      : isMember(runs, servers[i]!.index) === true;
  const notJoined = servers.findIndex((_, i) => i > 0 && !member(i));
  const joins = runs.filter((r) => r.step === 'join' && r.result === 'ok').map((r) => r.n);
  // It was left for later and is there now: the storage script runs once more, to connect it.
  const after = Math.max(created?.n ?? 0, backup?.later && saved ? saved.n : 0, ...joins);
  return servers.map((s, i) => {
    if (!letsIn(s, runs)) return done('connect', true);
    if (!ready[i]) return done('setup', true);
    if (i === 0) {
      if (!member(0)) return done('create', allReady, { for: 'setup', host: '' });
      if (
        scriptDone(runs, s.index, 'cluster', cluster ? after : backup?.later && saved ? saved.n : 0)
      )
        return done('done', false);
      if (notJoined < 0 && backupLeft)
        return done('services', false, { for: 'backup', host: backupLeft });
      if (notJoined < 0 && witness && !witness.prepared)
        return done('services', false, { for: 'qdevice', host: witness.address });
      return done('services', notJoined < 0, {
        for: 'members',
        host: servers[notJoined]?.hostname ?? '',
      });
    }
    if (member(i)) return done('done', false);
    if (!member(0)) return done('join', false, { for: 'create', host: first.hostname });
    const busy = runs.some((r) => r.server === first.index && !r.end);
    return done('join', notJoined === i && !busy, {
      for: 'join',
      host: servers[notJoined]?.hostname ?? first.hostname,
    });
  });
}

/** Did the script that restores the guests of a lost cluster end, on the first server? */
export const guestsRestored = ({ runs, servers }: Pick<Deployment, 'runs' | 'servers'>): boolean =>
  scriptDone(runs, servers[0]!.index, 'restore');

/** The backup server: connect, then its script until nothing is left. It waits for nobody. */
export function backupProgress(server: DeployServer, runs: DeployRun[]): ServerProgress {
  if (!letsIn(server, runs)) return { stage: 'connect', next: true, waits: null };
  if (!scriptDone(runs, server.index, 'backup'))
    return { stage: 'backup', next: true, waits: null };
  return withLeft({ stage: 'done', next: false, waits: null }, runs, server.index);
}

/** May the step change the server now? Only right after a dry run of it that worked. */
export function mayApply(runs: DeployRun[], server: number, step: DeployStep): boolean {
  const last = runs.find((r) => r.server === server && r.step === step);
  return last?.result === 'ok' && !last.apply;
}

/** `name`, `10.0.0.1` or either with `:port`. */
export function splitAddress(text: string): { host: string; port: number } | null {
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::(\d{1,5}))?$/.exec(text.trim());
  if (!m) return null;
  const port = m[2] ? Number(m[2]) : 22;
  return port >= 1 && port <= 65535 ? { host: m[1]!, port } : null;
}

/** Why the login was refused. */
export type LoginError =
  | {
      error:
        | 'login'
        | 'busy'
        | 'setupCode'
        | 'invitation'
        | 'short'
        | 'long'
        | 'different'
        | 'code'
        | 'expired'
        | 'name'
        | 'taken'
        | 'unknownUser'
        | 'role'
        /** People and certificate are locked: password and code first. */
        | 'unlock';
    }
  | { error: 'locked'; minutes: number };

/** What happened to the login: `in`, `recovery` and `setup` are sign-ins. */
export type AccessEvent =
  | 'in'
  | 'recovery'
  | 'setup'
  | 'failed'
  /** Somebody who was signed in, with a wrong password or code. */
  | 'notUnlocked'
  | 'password'
  | 'authenticator'
  | 'codes'
  | 'ended'
  | 'unlocked'
  | 'userAdded'
  | 'userRole'
  | 'userInvited'
  | 'userRemoved'
  | 'customerAdded'
  | 'customerRemoved';

/** An administrator may do everything; what a member may do stands in the rights. */
export const USER_ROLES = ['admin', 'member'] as const;
export type UserRole = (typeof USER_ROLES)[number];
/** The account that is there from the start. */
export const FIRST_USER = 'admin';
export interface User {
  /** The one to sign in with; it stays as it is. */
  name: string;
  role: UserRole;
  /** Empty for an administrator. */
  rights: Rights;
  /** What the first account wants to be called, as its own name says nothing. */
  shown?: string;
  /** Knows Proxmox VE: no explanations and no score (lib/expert.ts). */
  expert?: boolean;
}
export const shownName = (u: Pick<User, 'name' | 'shown'>): string => u.shown || u.name;
/** Who gets the report about one customer after the nightly read, and nothing about the others. */
export interface CustomerMail {
  to: string[];
  when: 'new' | 'always';
  locale: 'en' | 'de';
}

/** A customer with what belongs to them, for administrators. */
export interface CustomerState extends Customer {
  mail?: CustomerMail;
  projects: { id: string; name: string }[];
  /** Deleted projects that are still kept. */
  deleted: number;
  servers: { id: string; name: string; address: string }[];
  /** Files that are kept for them; missing = this StrataProx keeps none. */
  files?: number;
  snippets?: number;
}
/** A customer has left; on these addresses the key of StrataProx is still let in. */
export interface CustomerLeft {
  keys: string[];
}

/** Someone who can sign in, or was invited to. */
export interface UserInfo extends User {
  /** `expired`: invited, and the code no longer works. */
  state: 'ready' | 'invited' | 'expired';
  since: string;
}

export interface SignInRecord {
  at: string;
  event: AccessEvent;
  address: string;
  /** `Firefox, macOS`; '' = unknown. */
  browser: string;
  /** Failed attempts in a row; missing = one. */
  count?: number;
  /** Who; missing = the first account, or nobody was signed in. */
  user?: string;
  /** Whose account was changed. */
  about?: string;
}

/** What the page “Settings” shows. */
export interface AccessState {
  /** The newest first. */
  sessions: {
    id: string;
    user: string;
    address: string;
    browser: string;
    since: string;
    current: boolean;
  }[];
  /** Who asks. */
  me: User;
  /**
   * Seconds this session may still change people and the certificate without being asked again;
   * 0 = locked. A duration, as the clocks of page and service can differ.
   */
  unlocked: number;
  /** Everybody else, for administrators only. */
  users: UserInfo[];
  /** Recovery codes that are left; `madeAt` null = never made. */
  recovery: { left: number; madeAt: string | null };
  /** The newest first. */
  records: SignInRecord[];
  passwordMin: number;
  /** So long it stays unlocked without a change. */
  unlockMinutes: number;
  zone: string;
  docker: boolean;
  /** Docker shows its own address instead of that of the browser. */
  addressHidden: boolean;
  steps: { backup: boolean; hidden: boolean };
  certificate: CertificateState | null;
}

export interface CertificateState {
  /** Made by StrataProx itself, so every browser warns once. */
  selfMade: boolean;
  /** SHA-256. */
  fingerprint: string;
  until: string;
  issuer: string;
  names: string[];
  /** It holds the name or address the page was opened with. */
  covers: boolean;
  /** One is in the data folder and cannot be used, so StrataProx made its own. */
  unusable: boolean;
}

/** Why a certificate cannot be used. */
export type CertificateProblem = 'certificate' | 'key' | 'encrypted' | 'mismatch' | 'ended';

/** The public lists of known holes. */
export type ListId = 'debian' | 'proxmox' | 'attacked' | 'likely';
export interface ListState {
  /** Last fetched; null = never. */
  at: string | null;
  /** The last attempt failed, with the reason. */
  error?: string;
}
export interface SecurityState {
  on: boolean;
  working: boolean;
  lists: Record<ListId, ListState>;
  /** By `alpine-3.22`: the lists of the other systems. */
  makers: Record<string, ListState>;
  report: SecurityReport | null;
  accepted: AcceptedHole[];
  /** The last comparison ended without a result; the report is an older one. */
  broken?: string;
  /** It is about the newest read and the newest lists. */
  fresh: boolean;
}

/** Something that takes a while, on whichever page it was started. */
export interface ActivityItem {
  id: string;
  /**
   * `read`: a connected machine. `readOnce`: a cluster with its password. `connect`: the way in is
   * set up or taken away. `machine`: a new one that asks which server it becomes.
   */
  kind:
    | 'read'
    | 'readOnce'
    | 'connect'
    | 'security'
    | 'isoDownload'
    | 'isoUpload'
    | 'isoBuild'
    | 'guest'
    | 'round'
    | 'deploy'
    | 'machine'
    /** Proxmox VE is being installed on one that has its answer. */
    | 'install'
    | 'dhcp'
    /** The list of the VMs of another platform. */
    | 'oldVms'
    /** Of StrataProx itself: made, copied to another computer, put back. */
    | 'backup'
    | 'backupCopy'
    | 'restore';
  /** `waiting`: nothing goes on until somebody answers. */
  state: 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
  /** A host, a guest or a file. */
  name: string;
  /** The project it belongs to, or the connection (`server`) that a project uses. */
  project?: string;
  projectName?: string;
  server?: string;
  /** Of a read: what is read. */
  of?: 'cluster' | 'backup' | 'device';
  /** Of a guest, and what it is called where `name` is its server. */
  guest?: number;
  about?: string;
  phase?: 'preview' | 'create';
  /** Of servers that are read for the design, before there is a deployment. */
  reading?: true;
  /** Of a step in a round through the servers. */
  round?: RoundKind;
  does?: RoundStep;
  /** Of a script in a deployment: on which server, and whether it changes something. */
  number?: number;
  step?: DeployStep;
  apply?: boolean;
  /**
   * `unlock`: the key of the deployment is needed again before anybody can follow it.
   * `password`: the server does not know StrataProx yet, so its root password is needed once.
   * `iso`: an installed server started from the ISO again instead of its disk.
   * `disk`: a machine to be installed started from its disk instead of the ISO.
   */
  question?: {
    kind: DeployQuestion['kind'] | 'unlock' | 'password' | 'iso' | 'disk';
    text: string;
  };
  /** Of a script that failed: how, as the page of the deployment says it. */
  result?: Exclude<DeployRun['result'], null>;
  since: string;
  end?: string;
  /** From 0 to 1. */
  progress?: number;
  /** What went wrong, as the machine says it. */
  detail?: string;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { FitChange } from './customerFit.ts';
import type { PublishedVersion } from './versionTypes.ts';
import type { BackupResult, BackupStanding } from './backupTypes.ts';
import type { JournalState } from './journalEvents.ts';
import type { KnownAttack } from '../engine/handDevices.ts';
import { projectLibrary } from '../store/projectLibrary.ts';
import type { DaySummary } from '../engine/readHistory.ts';
import type { Brand } from '../engine/report/brand.ts';
import type {
  ReadErrorKind,
  BrandingState,
  Unsent,
  OldPlatform,
  Channel,
  ChannelDraft,
  ChannelResult,
  ActivityItem,
  Deployment,
  DeploymentSummary,
  DhcpSettings,
  DhcpState,
  DeployStep,
  GuestJob,
  GuestScan,
  InstallState,
  IsoState,
  LiveMachine,
  MailResult,
  MailSettings,
  MailState,
  ReadSchedule,
  ReadingState,
  RoundJob,
  RoundKind,
  RoundStep,
  SecurityState,
  ServiceErrorCode,
  ServiceState,
} from './serviceTypes.ts';

/** Requests to the self-hosted service, which is where the page comes from (v2.0 item 3). */

export class ServiceFailure extends Error {
  /** `missing`: StrataProx answers, but has no such function, as without a login. */
  readonly code: ServiceErrorCode | 'signedOut' | 'offline' | 'missing';
  constructor(code: ServiceFailure['code']) {
    super(code);
    this.code = code;
  }
}

/** What an answer that is none of what was asked for means. */
export const failureOf = (status: number, error?: ServiceErrorCode): ServiceFailure =>
  new ServiceFailure(status === 401 ? 'signedOut' : (error ?? (status === 404 ? 'missing' : 'offline'))); // prettier-ignore

/**
 * A deployment belongs to its project (one per project): `deploy/…` goes to the one of the
 * open project, unless `deployOf` names another. So does `reading/…`, for its servers that have no
 * Proxmox VE yet.
 */
const deployPath = (path: string, id = projectLibrary().getIndex().activeId) =>
  path.replace(/^(deploy|reading)(?=\/|$)/, (area) => `${area}/${id}`);

/** Something was asked for that can take a while (store/activity.ts). */
export const ASKED = 'strataprox:asked';

async function ask(path: string, body?: unknown, project?: string): Promise<Response> {
  let r: Response;
  const asked = () => window.dispatchEvent(new Event(ASKED));
  // Some answer only when all is done: what began shows before.
  if (body !== undefined) window.setTimeout(asked, 300);
  try {
    r = await fetch(`./api/${deployPath(path, project)}`, {
      cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
  } catch {
    throw new ServiceFailure('offline');
  }
  if (body !== undefined) asked();
  if (r.ok) return r;
  const answer = (await r.json().catch(() => ({}))) as { error?: ServiceErrorCode };
  throw failureOf(r.status, answer.error);
}

export const readJson = async <T>(path: string): Promise<T> =>
  (await (await ask(path)).json()) as T;
export const postJson = async <T = object>(path: string, body: object): Promise<T> =>
  (await (await ask(path, body)).json()) as T;

/** Who did what in the last `days`, for administrators. */
export const journal = (days: number) => readJson<JournalState>(`journal?days=${days}`);

export const activityNow = async () =>
  (await (await ask('activity')).json()) as {
    items: ActivityItem[];
    unsent?: Unsent[];
    backup?: BackupResult | null;
    self?: BackupStanding | null;
    newer?: PublishedVersion | null;
  };
export const serviceState = async () => (await (await ask('servers')).json()) as ServiceState;
export const scanServer = async (address: string) =>
  (await (await ask('servers/scan', { address })).json()) as {
    hostKey: string;
    fingerprint: string;
  };
/** Connects a server and returns its ID. */
export const addServer = async (
  address: string,
  hostKey: string,
  as: { machine?: true; nas?: true; firewall?: true; ipfire?: true; user?: string } = {},
) => ((await (await ask('servers', { address, hostKey, ...as })).json()) as { id: string }).id;
/** What waits on the page “Security”: holes used in attacks, and packages to update. */
export interface SecurityCount {
  on: boolean;
  attacked: number;
  repair: number;
  /** Connections nothing was compared of yet. */
  waiting: number;
}
export const securityCount = async (servers: readonly string[]) =>
  (await (
    await ask(`security/count?${new URLSearchParams(servers.map((id) => ['of', id]))}`)
  ).json()) as SecurityCount;
/** What is attacked of makers of devices; `names`: of makers StrataProx does not know. */
export const knownAttacks = async (names: readonly string[]) => {
  const query = new URLSearchParams(names.map((n) => ['maker', n]));
  return (await (await ask(`security/attacks${names.length > 0 ? `?${query}` : ''}`)).json()) as {
    on: boolean;
    /** When the list was fetched; null = not yet. */
    at: string | null;
    attacks: KnownAttack[];
  };
};
/** A NAS or a firewall without a way in, or its new version (`id`). */
export const enterNas = async (given: {
  id?: string;
  name: string;
  system: string;
  version: string;
}) => ((await (await ask('servers/nas', given)).json()) as { id: string }).id;
/** Lets StrataProx read a server from now on; `output` = what its block printed when it failed. */
export type Connected = { id: string } | { output: string };
export const connectServer = async (address: string, hostKey: string, password: string) =>
  (await (await ask('servers/connect', { address, hostKey, password })).json()) as Connected;
/** A Linux machine that is no Proxmox server; `user` signs in there and becomes root. */
export const connectMachine = async (
  address: string,
  hostKey: string,
  user: string,
  password: string,
  nas = false,
  ipfire = false,
) =>
  (await (
    await ask('servers/connect', { address, hostKey, user, password, machine: true, nas, ipfire })
  ).json()) as Connected;
/** The same for a server that is in the list, to repair it; `user` only of a machine. */
export const reconnectServer = async (id: string, password: string, user = '') =>
  (await (await ask(`servers/${id}/connect`, { password, user })).json()) as Connected;
const openId = () => projectLibrary().getIndex().activeId;

/** Takes the key off the server too. */
export const disconnectServer = async (
  id: string,
  password: string,
  user = '',
  others: readonly string[] = [],
) =>
  // prettier-ignore
  (await (await ask(`servers/${id}/disconnect`, { password, user, others, project: openId() })).json()) as
    { ok: true } | { output: string };
/** `others`: the projects that use it as well, as the page has named them. */
export const removeServer = (id: string, others: readonly string[] = []) =>
  ask(`servers/${id}/remove`, { others, project: openId() });
export const startRead = (id: string, peers: string[]) => ask(`servers/${id}/read`, { peers });
export const newestRead = async (id: string) => (await ask(`servers/${id}/read`)).text();
/** The summary of every kept day of a server, oldest first (v2.0 item 4). */
export const readDays = async (id: string) =>
  ((await (await ask(`servers/${id}/history`)).json()) as { days: DaySummary[] }).days;
/** The kept read of a day, as the collector printed it. */
export const dayRead = async (id: string, day: string) =>
  (await ask(`servers/${id}/history/${day}`)).text();
export const setReadSchedule = (schedule: ReadSchedule) => ask('servers/schedule', schedule);

/** The mail after the nightly read; the password only goes there, never back. */
export const mailState = async () => (await (await ask('mail')).json()) as MailState;
export const saveMail = (settings: MailSettings & { password: string | null }) =>
  ask('mail', settings);
export const testMail = async () => (await (await ask('mail/test', {})).json()) as MailResult;
/** The certificate or host key of the old platform, to compare before a password goes there. */
export const lookAtOld = (platform: OldPlatform, address: string) =>
  postJson<{ proof: string; fingerprint: string; trusted: boolean }>('old-vms/look', {
    platform,
    address,
  });
export const readOldVms = (given: {
  platform: OldPlatform;
  address: string;
  proof: string;
  user: string;
  password: string;
}) => postJson<{ csv: string } | { output: string }>('old-vms/read', given);
export const channels = async () => (await readJson<{ channels: Channel[] }>('channels')).channels;
export const saveChannel = async (draft: ChannelDraft) =>
  (await postJson<{ id: string }>('channels', draft)).id;
export const testChannel = (id: string) => postJson<ChannelResult>('channels/test', { id });
export const removeChannel = (id: string) => postJson('channels/remove', { id });
/** The own logo on the documents; `all` only for administrators. */
export const branding = () => readJson<{ brand: Brand | null; all?: BrandingState }>('branding');
export const saveBranding = (change: { logo?: string | null; color?: string; credit?: boolean }) =>
  postJson('branding', change);
export const addLicence = (text: string) => postJson('branding/licence', { text });
export const removeLicence = () => postJson('branding/remove', {});
export const mailOff = () => ask('mail/off', {});

/** Creating a guest of the open project on a server; the password is kept nowhere. */
const guestPath = (path = '') => `guests/${projectLibrary().getIndex().activeId}${path}`;
export const guestJob = async () =>
  ((await (await ask(guestPath())).json()) as { job: GuestJob | null }).job;
export const guestRead = async () => (await ask(guestPath('/read'))).text();
export const scanGuestServer = async (address: string) =>
  (await (await ask(guestPath('/scan'), { address })).json()) as GuestScan;
export const runGuest = (given: {
  project: string;
  guest: number;
  server: number;
  address: string;
  hostKey: string;
  password: string;
  locale: string;
  apply: boolean;
}) => ask(guestPath('/run'), given);
export const forgetGuestJob = () => ask(guestPath('/forget'), {});

/** The steps of a round through the servers of the open project; the password is kept nowhere. */
const roundPath = (path = '') => `rounds/${projectLibrary().getIndex().activeId}${path}`;
const ofKinds = (kinds: readonly RoundKind[]) => `?kinds=${kinds.join(',')}`;
/** What runs, whatever it is, else the last step of these kinds. */
export const roundJob = async (kinds: readonly RoundKind[]) =>
  ((await (await ask(roundPath(ofKinds(kinds)))).json()) as { job: RoundJob | null }).job;
export const roundRead = async (kinds: readonly RoundKind[]) =>
  (await ask(roundPath(`/read${ofKinds(kinds)}`))).text();
export const runRoundStep = (given: {
  project: string;
  kind: RoundKind;
  step: RoundStep;
  server: number;
  guest?: number;
  guests?: readonly number[];
  address: string;
  hostKey: string;
  password: string;
  locale: string;
}) => ask(roundPath('/run'), given);
export const forgetRoundJob = (kinds: readonly RoundKind[]) =>
  ask(roundPath(`/forget${ofKinds(kinds)}`), {});
/** Waits no longer until a server is well. */
export const stopRoundWaiting = () => ask(roundPath('/stop'), {});

/** All open deployments, of every project. */
export const deployments = async () =>
  (
    (await (await fetch('./api/deploy', { cache: 'no-store' })).json()) as {
      deployments: DeploymentSummary[];
    }
  ).deployments;
/** Ends the deployment of another project, e.g. one whose project is gone. */
export const openDeploymentOf = (project: string, passphrase: string) =>
  ask('deploy/open', { passphrase }, project);
export const endDeploymentOf = async (project: string, force: boolean) =>
  ((await (await ask('deploy/end', { force }, project)).json()) as { left: string[] }).left;
export const deployment = async () =>
  ((await (await ask('deploy')).json()) as { deployment: Deployment | null }).deployment;
/** Starts the deployment of the open project, from the copy the service keeps of it. */
export const startDeployment = (project: string, passphrase: string) =>
  ask('deploy', { project, passphrase });
export const openDeployment = (passphrase: string) => ask('deploy/open', { passphrase });
export const closeDeployment = () => ask('deploy/close', {});
export const scanDeployServer = async (server: number) =>
  (await (await ask('deploy/scan', { server })).json()) as {
    hostKey: string;
    fingerprint: string;
  };
export const connectDeployServer = (server: number, hostKey: string) =>
  ask('deploy/connect', { server, hostKey });
/** Reads a whole cluster once with the root password of one server, which the service keeps nowhere. */
export const readClusterWithPassword = async (address: string, hostKey: string, password: string) =>
  (await (await ask('servers/cluster', { address, hostKey, password })).json()) as
    { text: string } | { output: string };
/** What was read last stays. */
export const stopRead = (id: string) => ask(`servers/${id}/stop`, {});
export const stopClusterRead = (address: string) => ask('servers/cluster/stop', { address });
/** How the servers of a connection are just now (engine/lookNow.ts); nothing of it is kept. */
export const lookAt = async (id: string) =>
  (await (await ask(`servers/${id}/look`, {})).json()) as
    { text: string } | { failed: ReadErrorKind | 'outdated'; detail: string };
/** The same over any server of the cluster, with its root password. */
export const lookWithPassword = async (address: string, hostKey: string, password: string) =>
  (await (await ask('servers/look', { address, hostKey, password })).json()) as
    { text: string } | { output: string };
/** Runs the block on the server with its root password, which the service keeps nowhere. */
export const installDeployBlock = async (server: number, password: string) =>
  (await (await ask('deploy/install', { server, password })).json()) as {
    ok: boolean;
    output: string;
  };
/** The block that prepares the QDevice witness, with the first server's key in it. */
export const witnessBlock = async () =>
  ((await (await ask('deploy/witness/block', {})).json()) as { block: string }).block;
/** Runs that block with the witness's root password, which the service keeps nowhere. */
export const prepareWitness = async (password: string) =>
  (await (await ask('deploy/witness/prepare', { password })).json()) as {
    ok: boolean;
    output: string;
  };
/** The block was run on the witness by hand. */
/** Goes on without the backup server, or waits for it again. */
export const backupLater = (later: boolean) => ask('deploy/backup/later', { later });
export const witnessReady = () => ask('deploy/witness/ready', {});
/** Installing by itself (v2.0 item 6). */
export const autoInstall = async () => (await (await ask('deploy/auto')).json()) as InstallState;
export const setInstallPassword = (password: string) => ask('deploy/auto/password', { password });
export const assignMachine = (
  machine: string,
  server: number,
  managementMac: string,
  bootDisks: { property: 'ID_SERIAL' | 'ID_MODEL' | 'list'; pattern: string; serials?: string[] },
  project: string,
) => ask('deploy/auto/assign', { machine, server, managementMac, bootDisks, project });
export const releaseMachine = (machine: string) => ask('deploy/auto/release', { machine });
/** Whose ISO and DHCP: of the deployment, or of the reading before there is one. */
export type InstallArea = 'deploy' | 'reading';
export const isoState = async (of: InstallArea = 'deploy') =>
  (await (await ask(`${of}/iso`)).json()) as IsoState;
export const downloadIso = (name: string, of: InstallArea = 'deploy') =>
  ask(`${of}/iso/download`, { name });
export const buildIso = (
  name: string,
  url: string,
  vlan: number | null,
  of: InstallArea = 'deploy',
) => ask(`${of}/iso/build`, { name, url, vlan });
export const dhcpState = async (of: InstallArea = 'deploy') =>
  (await (await ask(`${of}/dhcp`)).json()) as DhcpState;
export const startDhcp = (settings: DhcpSettings, of: InstallArea = 'deploy') =>
  ask(`${of}/dhcp/start`, settings);
export const stopDhcp = (of: InstallArea = 'deploy') => ask(`${of}/dhcp/stop`, {});
/** Removes a Proxmox VE ISO from the service's store, for every project. */
export const removeIso = (name: string, of: InstallArea = 'deploy') =>
  ask(`${of}/iso/remove`, { name });
export const cancelIso = (of: InstallArea = 'deploy') => ask(`${of}/iso/cancel`, {});
/** The Proxmox VE ISO itself, streamed as it is. */
export async function uploadIso(file: File, of: InstallArea = 'deploy'): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`./api/${deployPath(`${of}/iso/upload`)}`, {
      method: 'POST',
      body: file,
      cache: 'no-store',
    });
  } catch {
    throw new ServiceFailure('offline');
  }
  if (r.ok) return;
  const answer = (await r.json().catch(() => ({}))) as { error?: ServiceErrorCode };
  throw failureOf(r.status, answer.error);
}
/** Where the browser downloads the built ISO. */
export const isoFile = (of: InstallArea = 'deploy') => `./api/${deployPath(`${of}/iso/file`)}`;

/** Servers without Proxmox VE, for the design (service/readings.ts). */
export const readingState = async () => (await (await ask('reading')).json()) as ReadingState;
export const beginReading = () => ask('reading', {});
export const endReading = () => ask('reading/end', {});
/** Whether machines stay on once they were read, to find out which port is which. */
export const stayOn = (on: boolean) => ask('reading/stay', { on });
export const livePorts = async () =>
  ((await (await ask('reading/ports')).json()) as { machines: LiveMachine[] }).machines;
export const blinkPort = (machine: string, port: string) => ask('reading/blink', { machine, port });
/** It switches itself off, or goes on with the installation. */
export const letGo = (machine: string) => ask('reading/leave', { machine });
export const forgetRead = (machine: string) => ask('reading/forget', { machine });
export const runStep = (
  server: number,
  step: DeployStep,
  project: string,
  locale: string,
  apply: boolean,
) => ask('deploy/run', { server, step, project, locale, apply });
export const answerQuestion = (server: number, question: number, answer: string) =>
  ask('deploy/answer', { server, question, answer });
export const stopStep = (server: number) => ask('deploy/stop', { server });
/** Lets StrataProx read the servers from now on, with the key of the deployment, before it ends. */
export const keepReading = async () =>
  (await (await ask('deploy/keep-reading', {})).json()) as { id: string } | { output: string };
/** Servers where the key could not be removed; with any, the deployment is kept unless forced. */
export const endDeployment = async (force: boolean) =>
  ((await (await ask('deploy/end', { force })).json()) as { left: string[] }).left;
export const runOutput = async (n: number, from: number) =>
  (await ask(`deploy/log/${n}?from=${from}`)).arrayBuffer();

/** Known holes on a connected server and in its guests. */
export const securityState = async (server: string) =>
  (await (await ask(`security/${server}`)).json()) as SecurityState;
export const checkSecurity = (server: string) => ask(`security/${server}/check`, {});
export const acceptHole = (
  server: string,
  given: { package: string; hole: string; reason: string; waiting: boolean; days: number },
) => ask(`security/${server}/accept`, given);
export const takeBackHole = (server: string, key: string) =>
  ask(`security/${server}/take-back`, { key });
export const switchSecurity = (on: boolean) => ask('security', { on });

/** What somebody says about how the clusters of a customer get along. */
export const changeFit = (customer: string, change: FitChange) =>
  ask(`customer-fit/${customer}`, change);

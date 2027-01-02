// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestVlans } from './guestVlans.ts';
import { freeSpace } from './guestRoom.ts';
import type { FitLink } from '../lib/customerFit.ts';
import { containsIp } from '../lib/ipv4.ts';
import { PBS_ID, usesPbs } from '../model/backupTargets.ts';
import { pbsStore } from '../model/derive.ts';
import { LEAVE_STEPS, type Guest, type Leaving, type LeaveStep } from '../model/guests.ts';
import { pbsSpace, pbsToken } from '../model/pbsNamespace.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { LiveGuest } from '../model/serverFacts.ts';
import { guestNetworks, guestStorages, networkCalled, type GuestNetwork } from './guestGuide.ts';
import { guestDiskGb, nextGuestId } from './guestList.ts';
import { guestNetwork, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

/**
 * One guest that goes to another cluster of the same customer: what it gets there, what has to be
 * done before, and the commands of each step. `qm remote-migrate` copies it from server to server
 * and is still marked as experimental by Proxmox (qm(1), version 9.3); a backup works without any
 * way between the servers. In both, the old one stays, switched off, until somebody deletes it.
 * Nothing here runs by itself. Pure.
 */

/** The cluster it goes to. */
export interface OtherCluster {
  id: string;
  name: string;
  config: ProjectConfig;
  /** Planned or read there. */
  guestIds: readonly number[];
}

const isContainer = (g: Guest) => g.kind === 'container';
/** Its networks here, the first one first. */
const netsOf = (g: Guest): string[] => [g.network, ...g.nets.map((n) => n.network)];

interface Net extends GuestNetwork {
  subnet: string;
}
/** The networks of a cluster with their subnets, as far as the design knows them. */
function netsIn(config: ProjectConfig, plan: NetworkPlan): Net[] {
  const { sdn, stack } = config.network;
  const beside = guestVlans(config);
  const vm = guestNetwork(config);
  return guestNetworks(config, plan).map((n) => ({
    ...n,
    subnet:
      (stack === 'sdn' ? sdn.vnets.find((v) => v.id === n.id)?.subnet : undefined) ??
      beside.find((v) => v.vlan === n.tag)?.subnet ??
      (n.tag !== null && n.tag === vm.id ? vm.subnet : ''),
  }));
}
/** The VLAN its frames have on the wire: with SDN, the VNet says it. */
const wireTag = (config: ProjectConfig, n: GuestNetwork | undefined): number | null =>
  n === undefined ? null : (config.network.sdn.vnets.find((v) => v.id === n.id)?.tag ?? n.tag);

const hostOf = (cidr: string) => cidr.split('/')[0]!;

/** What StrataProx proposes for it there. */
export function suggestLeaving(
  guest: Guest,
  from: ProjectConfig,
  to: OtherCluster,
  link: FitLink | null,
): Leaving {
  // prettier-ignore
  const range = to.config.cluster.vmIds;
  const free = !to.guestIds.includes(guest.id);
  const fits = !range || (guest.id >= range.from && guest.id <= range.to);
  const here = netsIn(from, planNetwork(from));
  const there = netsIn(to.config, planNetwork(to.config));
  const nets = netsOf(guest).map((id) => {
    const old = networkCalled(here, id || here[0]?.id || '') as Net | undefined;
    const same =
      there.find((n) => n.subnet !== '' && n.subnet === old?.subnet) ??
      there.find((n) => wireTag(to.config, n) !== null && wireTag(to.config, n) === wireTag(from, old)); // prettier-ignore
    // With one network on both sides there is nothing to choose; else a machine of a DMZ would land
    // in the only one there without a word.
    if (!same && here.filter((n) => n.subnet !== '').length > 1) return '';
    return same?.id ?? (there.filter((n) => n.subnet !== '').length === 1 ? there.find((n) => n.subnet !== '')!.id : ''); // prettier-ignore
  });
  return {
    ...{ project: to.id, name: to.name, way: link === 'none' ? 'backup' : 'direct' },
    id: free && fits ? guest.id : nextGuestId(to.guestIds, guest.kind, range),
    storage: guestStorages(to.config, isContainer(guest))[0]?.id ?? '',
    ...{ nets, address: '', done: [] },
  };
}

/** Whether its first address is none of the network it gets there. */
export function needsAddress(guest: Guest, to: OtherCluster, v: Leaving): boolean {
  if (!guest.address) return false;
  const there = netsIn(to.config, planNetwork(to.config));
  const net = networkCalled(there, v.nets[0] ?? '') as Net | undefined;
  return Boolean(net?.subnet) && !containsIp(net!.subnet, hostOf(guest.address));
}

export type LeaveNote =
  /** It cannot go like this. */
  | 'noStorage' | 'tooSmall' | 'openNet' | 'idTaken' | 'older'
  /** To do before. */
  | 'device' | 'folders' | 'ha' | 'snapshots' | 'replication' | 'address' | 'memory' | 'key'
  /** To know. */
  | 'container' | 'offline' | 'experimental' | 'backups' | 'size'; // prettier-ignore
export interface LeaveFinding {
  id: LeaveNote;
  level: 'stop' | 'do' | 'know';
}
const STOPS: readonly LeaveNote[] = ['noStorage', 'tooSmall', 'openNet', 'idTaken', 'older'];
const KNOWS: readonly LeaveNote[] = ['container', 'offline', 'experimental', 'backups', 'size'];

/** Whether it may go on running: only when nothing about its network changes. */
export function mayStayOn(
  guest: Guest,
  from: ProjectConfig,
  to: OtherCluster,
  v: Leaving,
  link: FitLink | null,
): boolean {
  // prettier-ignore
  if (isContainer(guest) || v.way !== 'direct' || link !== 'lan') return false;
  if (guest.device !== 'none' || guest.folders.length > 0) return false;
  const here = netsIn(from, planNetwork(from));
  const there = netsIn(to.config, planNetwork(to.config));
  return netsOf(guest).every((id, i) => {
    const a = networkCalled(here, id || here[0]?.id || '') as Net | undefined;
    const b = networkCalled(there, v.nets[i] ?? '') as Net | undefined;
    return a !== undefined && b !== undefined && a.tag === b.tag && a.subnet === b.subnet && wireTag(from, a) === wireTag(to.config, b); // prettier-ignore
  });
}

/** Whether a backup goes over the backup server of this cluster: the other one has to reach it. */
const overPbs = (from: ProjectConfig, link: FitLink | null): boolean =>
  usesPbs(from) && link !== 'none';

/** What stands in the way, what is to be done before, and what is good to know. */
export function leaveFindings(
  guest: Guest,
  live: LiveGuest | null,
  from: ProjectConfig,
  to: OtherCluster,
  v: Leaving,
  link: FitLink | null,
): LeaveFinding[] {
  // prettier-ignore
  const check = live?.check;
  const storage = guestStorages(from, isContainer(guest)).find((s) => s.id === guest.storage);
  const direct = v.way === 'direct';
  const ram = to.config.cluster.compute.ramPerNodeGb;
  const is: Record<LeaveNote, boolean> = {
    noStorage: !guestStorages(to.config, isContainer(guest)).some((s) => s.id === v.storage),
    // It could never fit there, however empty that one is.
    tooSmall: guestDiskGb(guest) > (freeSpace(to.config, null, v.storage) ?? Infinity),
    openNet: v.nets.some((n) => n === ''),
    idTaken: to.guestIds.includes(v.id),
    older: to.config.meta.pveVersion < from.meta.pveVersion,
    device: guest.device !== 'none' || (check?.devices ?? []).some((d) => d.type !== 'dir'),
    folders: guest.folders.length > 0 || (check?.folders ?? []).length > 0,
    ha: check?.ha ?? guest.ha,
    snapshots: (check?.snapshots?.count ?? 0) > 0,
    replication: storage?.kind === 'zfs-replication',
    address: needsAddress(guest, to, v),
    memory: ram > 0 && guest.memoryGb > ram,
    key: !direct && overPbs(from, link) && from.backup.encrypt,
    container: isContainer(guest),
    offline: !isContainer(guest) && !v.online,
    experimental: direct,
    backups: true,
    size: guestDiskGb(guest) > 0,
  };
  return (Object.keys(is) as LeaveNote[])
    .filter((id) => is[id])
    .map((id) => ({
      id,
      level: STOPS.includes(id) ? 'stop' : KNOWS.includes(id) ? 'know' : 'do',
    }));
}

export type LeavePart =
  | 'ha'
  | 'replication'
  | 'token'
  | 'print'
  | 'storage'
  | 'key'
  | 'stop'
  | 'send'
  | 'backup'
  | 'file'
  | 'restore' // prettier-ignore
  | 'nets'
  | 'cloud'
  | 'start'
  | 'again'
  | 'dropToken'
  | 'dropStorage'
  | 'delete';
export interface LeaveCommands {
  id: LeavePart;
  /** On a server of which cluster. */
  on: 'here' | 'there';
  text: string;
}

/** The name of the token for one move, and of the storage a backup comes from. */
const tokenOf = (id: number) => `move${id}`;
const FOREIGN = 'from-old';
/** Where a file from `vzdump` lies when there is no backup server. */
const DUMPS = '/var/lib/vz/dump';

/** The commands of each step; `<…>` is what StrataProx cannot know. */
export function leaveCommands(
  guest: Guest,
  live: LiveGuest | null,
  from: ProjectConfig,
  to: OtherCluster,
  v: Leaving,
  link: FitLink | null,
): Record<LeaveStep, LeaveCommands[]> {
  const ct = isContainer(guest);
  const [tool, sid] = ct ? (['pct', 'ct'] as const) : (['qm', 'vm'] as const);
  const { id } = guest;
  const here = netsIn(from, planNetwork(from));
  const planThere = planNetwork(to.config);
  const there = netsIn(to.config, planThere);
  const host = roleIp(planThere, 'management', allNodes(to.config)[0]!) ?? '<SERVER-IP>';
  const out: Record<LeaveStep, LeaveCommands[]> = { ready: [], open: [], copy: [], look: [], finish: [] }; // prettier-ignore
  const add = (step: LeaveStep, part: LeavePart, on: 'here' | 'there', ...lines: string[]) =>
    out[step].push({ id: part, on, text: lines.join('\n') });

  const watched = live?.check?.ha ?? guest.ha;
  if (watched) add('ready', 'ha', 'here', `ha-manager remove ${sid}:${id}`);
  const storage = guestStorages(from, ct).find((s) => s.id === guest.storage);
  if (storage?.kind === 'zfs-replication')
    add('ready', 'replication', 'here', `pvesr list | grep '^${id}-'`, `pvesr delete ${id}-0`);

  // Each network card: what it has when it arrives, and what it needs there.
  const wanted = netsOf(guest).map((n, i) => ({
    old: networkCalled(here, n || here[0]?.id || ''),
    next: networkCalled(there, v.nets[i] ?? ''),
  }));
  /** One bridge can only become one other bridge on the way; the rest is put right there. */
  const bridges = new Map<string, string>();
  for (const { old, next } of wanted)
    if (old && next && !bridges.has(old.bridge)) bridges.set(old.bridge, next.bridge);

  const stop = [`${tool} set ${id} --onboot 0`, `${tool} shutdown ${id} --timeout 300`];
  const direct = v.way === 'direct';
  // Without a backup server that both reach, the backup is a file that somebody carries over.
  const pbs = overPbs(from, link);
  const source = from.backup.pbsStorage ?? PBS_ID;
  const same =
    pbs &&
    usesPbs(to.config) &&
    from.backup.pbsAddress !== '' &&
    from.backup.pbsAddress === to.config.backup.pbsAddress &&
    pbsStore(from) === pbsStore(to.config) &&
    pbsSpace(from) === pbsSpace(to.config) &&
    !from.backup.encrypt;
  const seen = same ? (to.config.backup.pbsStorage ?? PBS_ID) : FOREIGN;
  if (direct) {
    add('open', 'token', 'there', `pveum user token add root@pam ${tokenOf(id)} --privsep 0 --expire "$(date -d '+2 days' +%s)"`); // prettier-ignore
    // The web interface shows its own certificate, or the one Proxmox VE made.
    add('open', 'print', 'there', `for f in pveproxy-ssl pve-ssl; do [ -e /etc/pve/local/$f.pem ] && openssl x509 -in /etc/pve/local/$f.pem -noout -fingerprint -sha256 && break; done`); // prettier-ignore
    add('copy', 'stop', 'here', ...(v.online ? stop.slice(0, 1) : stop));
    // One command to the shell, as `read` would take the lines pasted behind it. The secret is
    // outside of double quotes: a `!` in them means something else to a shell.
    add(
      'copy',
      'send',
      'here',
      [
        `read -rsp 'Secret: ' SECRET && echo && read -rp 'Fingerprint: ' PRINT &&`,
        `${tool} remote-migrate ${id} ${v.id} 'apitoken=PVEAPIToken=root@pam!${tokenOf(id)}='"$SECRET"',host=${host},fingerprint='"$PRINT"`,
        `--target-bridge ${[...bridges].map((b) => b.join(':')).join(',') || '<BRIDGE>'}`,
        `--target-storage ${v.storage || '<STORAGE>'}${v.online ? ' --online 1' : ''}`,
      ].join(' \\\n  '),
    );
    add('finish', 'dropToken', 'there', `pveum user token remove root@pam ${tokenOf(id)}`);
  } else if (pbs) {
    if (!same) {
      const space = pbsSpace(from);
      add('open', 'storage', 'there', `pvesm add pbs ${FOREIGN} --server ${from.backup.pbsAddress || '<PBS-IP>'} --datastore ${pbsStore(from)}${space ? ` --namespace ${space}` : ''} --username '${pbsToken(from)}' --password --fingerprint <PBS-FINGERPRINT>`); // prettier-ignore
      if (from.backup.encrypt)
        add('open', 'key', 'there', `scp root@<OLD-SERVER>:/etc/pve/priv/storage/${source}.enc /root/old.enc`, `pvesm set ${FOREIGN} --encryption-key /root/old.enc`, 'rm /root/old.enc'); // prettier-ignore
      add('finish', 'dropStorage', 'there', `pvesm remove ${FOREIGN}`);
    }
    add('copy', 'stop', 'here', ...stop);
    add('copy', 'backup', 'here', `vzdump ${id} --mode stop --storage ${source}`);
    const last = `"$(pvesm list ${seen} --content backup --vmid ${id} | awk 'NR > 1 { print $1 }' | sort | tail -n 1)"`;
    add('copy', 'restore', 'there', ct ? `pct restore ${v.id} ${last} --storage ${v.storage}` : `qmrestore ${last} ${v.id} --storage ${v.storage}`); // prettier-ignore
  } else {
    add('copy', 'stop', 'here', ...stop);
    add('copy', 'backup', 'here', `vzdump ${id} --mode stop --compress zstd --dumpdir ${DUMPS}`);
    const kind = ct ? 'lxc' : 'qemu';
    const file = `"$(ls ${DUMPS}/vzdump-${kind}-${id}-*.zst | tail -n 1)"`;
    add('copy', 'file', 'here', `scp ${file} root@${host}:${DUMPS}/`);
    add('copy', 'restore', 'there', ct ? `pct restore ${v.id} ${file} --storage ${v.storage}` : `qmrestore ${file} ${v.id} --storage ${v.storage}`); // prettier-ignore
  }

  const moved = needsAddress(guest, to, v) ? v.address : '';
  const gateway = wanted[0]?.next?.gateway ?? '';
  const nets = wanted.flatMap(({ old, next }, i) => {
    if (!next) return [];
    const arrives = direct ? (old && bridges.get(old.bridge)) : old?.bridge; // prettier-ignore
    const readdress = i === 0 && ct && moved !== '';
    if (arrives === next.bridge && (old?.tag ?? null) === next.tag && !readdress) return [];
    const edits = [
      `s/bridge=[^,]+/bridge=${next.bridge}/`,
      's/,tag=[0-9]+//',
      ...(readdress ? ['s/,gw=[^,]+//', `s#,ip=[^,]+#,ip=${moved}${gateway ? `,gw=${gateway}` : ''}#`] : []), // prettier-ignore
    ].join('; ');
    return [
      `${tool} set ${v.id} --net${i} "$(${tool} config ${v.id} | sed -n 's/^net${i}: //p' | sed -E '${edits}')${next.tag === null ? '' : `,tag=${next.tag}`}"`,
    ];
  });
  if (nets.length > 0) add('look', 'nets', 'there', ...nets);
  if (guest.kind === 'cloud' && moved)
    add('look', 'cloud', 'there', `qm set ${v.id} --ipconfig0 ip=${moved}${gateway ? `,gw=${gateway}` : ''}`); // prettier-ignore
  add('look', 'start', 'there', ...(v.online ? [] : [`${tool} start ${v.id}`]), `${tool} status ${v.id}`); // prettier-ignore

  const again = [
    ...(guest.onboot ? [`${tool} set ${v.id} --onboot 1`] : []),
    ...(watched && allNodes(to.config).length > 1 ? [`ha-manager add ${sid}:${v.id}`] : []),
  ];
  if (again.length > 0) out.finish.unshift({ id: 'again', on: 'there', text: again.join('\n') });
  add('finish', 'delete', 'here', `${tool} destroy ${id} --purge`);
  return out;
}

/** The step it is at; null = it is through. */
export const leaveNow = (v: Leaving): LeaveStep | null =>
  LEAVE_STEPS.find((s) => !v.done.includes(s)) ?? null;

/** The guest as the other project gets it. */
export function arrived(guest: Guest, to: OtherCluster, v: Leaving, now: Date = new Date()): Guest {
  const rest = { ...guest };
  // Neither its way nor a device of an old server is any use there.
  delete rest.leaving;
  delete rest.deviceId;
  delete rest.deviceCard;
  delete rest.deviceAccess;
  const moved = needsAddress(guest, to, v);
  const there = guestNetworks(to.config, planNetwork(to.config));
  return {
    ...rest,
    ...{ id: v.id, storage: v.storage, network: v.nets[0] ?? '' },
    address: moved ? v.address : guest.address,
    gateway: moved ? (networkCalled(there, v.nets[0] ?? '')?.gateway ?? '') : guest.gateway,
    nets: guest.nets.map((n, i) => ({ ...n, network: v.nets[i + 1] ?? '' })),
    disks: guest.disks.map((d) => ({ ...d, storage: v.storage })),
    ...{ device: 'none', folders: [], draft: false, seen: true },
    cameAt: now.toISOString(),
  };
}

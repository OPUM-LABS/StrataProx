// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readJob } from './backupJobs.ts';
import type { BackupJob } from '../model/schema.ts';
import { readNotifications, hearersSum } from './notifications.ts';
import { devicesOf } from './deviceFacts.ts';
import type { GuestLiveCheck, ServerFacts } from '../model/serverFacts.ts';
import { num, obj, str, type Json } from './collector.ts';
import {
  child,
  mountedFolders,
  options,
  parseCorosync,
  parseSections,
  splitFiles,
} from './pveConfig.ts';

/**
 * What the gap check needs from the collector's raw data (PLAN.md v1.30): which guests the
 * backup jobs include, their snapshots and settings, and a few settings of the server.
 */

/** The checks of one guest by ID, pool and server, or nothing when its configuration is unread. */
export type GuestChecks = (
  id: number,
  pool: string,
  node: string,
) => { check?: GuestLiveCheck | undefined };

/** Backup jobs that are on; null = this file does not hold them. */
function backupJobs(root: Record<string, Json>) {
  const cluster = obj(root.cluster);
  if (cluster.jobs === undefined) return null;
  return parseSections(str(cluster.jobs)).filter(
    (j) => j.type === 'vzdump' && j.props.enabled !== '0',
  );
}
/** What these jobs do, where the project can hold it; undefined = this file does not tell, or not all. */
export function readBackupJobs(root: Record<string, Json>): BackupJob[] | undefined {
  const all = backupJobs(root);
  if (all === null || oldJobs(root) > 0) return undefined;
  const jobs = all.map((j) => readJob(j.props, j.id));
  return jobs.every((j) => j !== null) ? jobs : undefined;
}
/** Jobs in the old vzdump.cron: they are there, but not which guests they include. */
const oldJobs = (root: Record<string, Json>) => num(obj(root.cluster).oldJobs) ?? 0;

/** From resources.cfg or the output of ha-manager. */
export const haGuests = (text: string) =>
  new Set([...text.matchAll(/\b(?:vm|ct):\s*(\d+)/g)].map((m) => Number(m[1])));

const list = (v: string | undefined) => (v ?? '').split(/[,;\s]+/).filter(Boolean);
const isOff = (v: string | undefined) => v !== undefined && /^(0|no|off|false)$/i.test(v);
const isOn = (v: string | undefined) => v !== undefined && /^(1|yes|on|true)$/i.test(v);

/** Storages that cannot take snapshots of a container's disk (volume_has_feature in pve-storage). */
const NO_SNAPSHOTS = new Set(['dir', 'nfs', 'cifs', 'cephfs', 'glusterfs', 'lvm', 'iscsi']);

/** Only a linked clone keeps the name of its template: `base-9000-disk-0/vm-100-disk-0`. */
function linkedTo(body: string): { template?: number } {
  const id =
    /^(?:rootfs|(?:scsi|virtio|sata|ide)\d+):.*[:/]base(?:vol)?-(\d+)-disk-\d+[^/,]*\//m.exec(
      body,
    )?.[1];
  return id ? { template: Number(id) } : {};
}

export function readChecks(root: Record<string, Json>): GuestChecks {
  const configs = new Map(
    splitFiles(str(root.guestConfigs)).flatMap(({ path, body }) => {
      const m = /\/(qemu-server|lxc)\/(\d+)\.conf$/.exec(path);
      return m ? [[Number(m[2]), { body, vm: m[1] === 'qemu-server' }] as const] : [];
    }),
  );
  const jobs = oldJobs(root) > 0 ? null : backupJobs(root);
  const types = new Map(
    parseSections(str(obj(root.storage).storageCfg)).map((s) => [s.id, s.type]),
  );
  const { haResources, ha: haStatus } = obj(root.cluster);
  const ha = haGuests(`${str(haResources)}\n${str(haStatus)}`);
  // Files of v1.29 have the configurations, but not yet these lines.
  const details = root.guestDetails !== undefined;

  return (id, pool, node) => {
    const config = configs.get(id);
    if (!config) return {};
    const lines = new Map(
      config.body.split('\n').flatMap((l) => {
        const m = /^(\w+):\s*(.*)$/.exec(l);
        return m ? [[m[1]!, m[2]!.trim()] as const] : [];
      }),
    );
    const times = [...config.body.matchAll(/^snaptime:\s*(\d+)/gm)].map((m) => Number(m[1]));
    const agent = lines.get('agent') ?? '';
    const cpu = lines.get('cpu') ?? '';
    const mine =
      jobs?.filter(({ props }) => {
        if (props.node && props.node !== node) return false;
        if (list(props.exclude).includes(String(id))) return false;
        if (props.pool) return props.pool === pool;
        return props.all === '1' || list(props.vmid).includes(String(id));
      }) ?? null;
    // Without a mode a job takes snapshots; only a stopped container is read without a copy.
    const whileRunning = mine?.some(({ props }) => props.mode !== 'stop');
    return {
      check: {
        backup: mine && mine.length > 0,
        ...(config.vm || !mine || types.size === 0
          ? {}
          : {
              copied: [...lines]
                .filter(
                  ([k, v]) =>
                    whileRunning &&
                    (k === 'rootfs' || (/^mp\d+$/.test(k) && isOn(options(v).backup))) &&
                    !v.startsWith('/') &&
                    NO_SNAPSHOTS.has(types.get(v.split(':')[0]!) ?? ''),
                )
                .map(([k]) => k),
            }),
        noBackup: [...lines]
          .filter(([k, v]) =>
            config.vm
              ? /^(scsi|virtio|sata|ide)\d+$/.test(k) &&
                !/media=cdrom|:iso\/|cloudinit/.test(v) &&
                isOff(options(v).backup)
              : // Bind mounts and devices are never in a backup; these are volumes.
                /^mp\d+$/.test(k) && !v.startsWith('/') && !isOn(options(v).backup),
          )
          .map(([k]) => k),
        devices: devicesOf(lines),
        onboot: lines.get('onboot') === '1',
        ha: ha.has(id),
        snapshots: details
          ? { count: times.length, oldest: times.length ? Math.min(...times) : 0 }
          : null,
        agent: details && config.vm ? isOn(options(agent).enabled ?? agent.split(',')[0]) : null,
        // Without the line Proxmox VE uses kvm64.
        cpu:
          details && config.vm
            ? (options(cpu).cputype ?? (cpu.split(',')[0] || 'kvm64')).slice(0, 64)
            : null,
        ...(lines.has('ostype') ? { ostype: lines.get('ostype')!.slice(0, 16) } : {}),
        ...linkedTo(config.body),
        // Without the line it is none.
        ...(!config.vm && (lines.has('swap') || root.guestDetails === 2)
          ? { swapMb: Math.max(0, num(lines.get('swap') ?? '0') ?? 0) }
          : {}),
        folders: mountedFolders(config.body).map((f) => ({
          // `/pool/` is the same folder as `/pool`.
          host: f.host.replace(/(.)\/+$/, '$1').slice(0, 255),
          optional: f.optional,
        })),
        nets: [...lines]
          .filter(([k]) => /^net\d+$/.test(k))
          .sort(([a], [b]) => Number(a.slice(3)) - Number(b.slice(3)))
          .slice(0, 64)
          .map(([, v]) => ({ bridge: (options(v).bridge ?? '').slice(0, 64), tag: num(options(v).tag) })), // prettier-ignore
        addresses: [...lines]
          .filter(([k]) => /^(net|ipconfig)\d+$/.test(k))
          .map(([, v]) => (options(v).ip ?? '').split('/')[0]!)
          .filter((ip) => /^\d+(\.\d+){3}$/.test(ip)),
      },
    };
  };
}

export function readSetupFacts(root: Record<string, Json>): ServerFacts['setup'] {
  const nodes =
    child(parseCorosync(str(obj(root.cluster).corosync)), 'nodelist')?.blocks.map(
      (n) => Object.keys(n.props).filter((k) => /^ring\d_addr$/.test(k)).length,
    ) ?? [];
  const jobs = backupJobs(root);
  const ssh = new Map(
    str(obj(root.operations).ssh)
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .map(([key = '', value = '']) => [key, value]),
  );
  const storage = obj(root.storage);
  const storages = parseSections(str(storage.storageCfg));
  const password = ssh.get('passwordauthentication');
  const alerts = obj(root.cluster).notifications;
  const hearers = typeof alerts === 'string' ? hearersSum(readNotifications(alerts)) : null;
  return {
    ...(hearers !== null && { hearers }),
    corosyncLinks: nodes.length > 1 ? Math.min(...nodes) : null,
    backupJobs: jobs && jobs.length + oldJobs(root),
    zpools: str(storage.zpoolList)
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      // The boot pool holds the system.
      .filter(([name]) => name && name !== 'rpool')
      .map(([name = '', , , health]) => ({
        name,
        ...(health ? { health } : {}),
        known: storages.some(
          (s) => s.type === 'zfspool' && (s.props.pool ?? '').split('/')[0] === name,
        ),
      })),
    backupServers: storages.flatMap((s) =>
      s.type === 'pbs' && s.props.server ? [s.props.server] : [],
    ),
    sshPasswords:
      password === undefined
        ? null
        : password === 'yes' ||
          // PAM asks for the password on this way too.
          (ssh.get('kbdinteractiveauthentication') === 'yes' &&
            ssh.get('permitrootlogin') === 'yes'),
  };
}

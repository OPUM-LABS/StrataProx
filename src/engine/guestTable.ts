// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../i18n/dates.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { newestBackup, storedBackups } from './storedBackups.ts';
import { guestCover, isUseless, worthOf } from './guestCover.ts';
import { realDevices } from './deviceChoice.ts';
import { sameKind } from './guestCompare.ts';
import { guestNetworks, networkCalled } from './guestGuide.ts';
import {
  guestAddresses,
  guestDiskGb,
  guestNetworkIds,
  guestStorageIds,
  guestSystem,
} from './guestList.ts';
import { agentSilent, guestOs, isOver, monthOf } from './guestOs.ts';
import { memoryFull, sizeOf } from './guestSizing.ts';
import { GUEST_STATUS, type GuestRow } from './guestStatus.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { isOld } from './rules/live.rules.ts';
import { killedText, memoryText } from './memoryTexts.ts';
import { guestKills, guestSwap } from './swapState.ts';
import { derive } from '../model/derive.ts';

/** All guests side by side, with everything that is known of each (asked 2026-12-23). Pure. */

/** In the order they are shown; ID and name always come first. */
export const TABLE_COLUMNS = [
  'status',
  'kind',
  'system',
  'updates',
  'node',
  'power',
  'cores',
  'cpuPeak',
  'memory',
  'ramPeak',
  'swap',
  'swapUsed',
  'killed',
  'disk',
  'storage',
  'network',
  'address',
  'gateway',
  'backup',
  'lastBackup',
  'backups',
  'backupSize',
  'snapshots',
  'onboot',
  'ha',
  'agent',
  'cpuType',
  'device',
  'folders',
  'pool',
  'tags',
  'purpose',
  'notes',
] as const;
export type TableColumn = (typeof TABLE_COLUMNS)[number];
export type TableSort = TableColumn | 'id' | 'name';

/** What somebody wants to compare; `all` has every column. */
export const TABLE_VIEWS = {
  overview: ['status', 'system', 'node', 'power', 'cores', 'memory', 'disk', 'address', 'purpose', 'notes'], // prettier-ignore
  resources: ['node', 'power', 'cores', 'cpuPeak', 'memory', 'ramPeak', 'swap', 'swapUsed', 'killed', 'disk', 'storage', 'device'], // prettier-ignore
  network: ['node', 'power', 'network', 'address', 'gateway', 'folders'],
  protection: ['node', 'power', 'system', 'updates', 'backup', 'lastBackup', 'backups', 'backupSize', 'snapshots', 'onboot', 'ha', 'agent', 'cpuType'], // prettier-ignore
  all: TABLE_COLUMNS,
} as const satisfies Record<string, readonly TableColumn[]>;
export type TableView = keyof typeof TABLE_VIEWS;

/** Columns that only a read of the servers can fill, and that every guest has. */
export const FROM_READS: ReadonlySet<string> = new Set([
  'node',
  'power',
  'cpuPeak',
  'ramPeak',
  'backup',
  'onboot',
]);

/** Set to the right, as numbers are compared by their ends. */
export const NUMBERS: ReadonlySet<TableSort> = new Set<TableSort>([
  ...(['cores', 'cpuPeak', 'memory', 'ramPeak', 'swap', 'swapUsed', 'killed', 'disk'] as const),
  ...(['backups', 'backupSize', 'snapshots', 'folders', 'notes'] as const),
]);

export interface TableCell {
  text: string;
  /** null = not known: always at the end, whichever way it is sorted. */
  sort: number | string | null;
  /** `warn`: should be looked at. */
  tone?: 'warn' | 'muted';
  /** The whole of it, where the cell has only the short form. */
  title?: string;
}
export interface TableRow {
  row: GuestRow;
  cells: Record<TableColumn, TableCell>;
}

const NOTHING: TableCell = { text: '–', sort: null, tone: 'muted' };

export function guestTable(
  rows: readonly GuestRow[],
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  /** What the page of each guest warns of. */
  warnings: ReadonlyMap<number, readonly string[]>,
  locale: Locale = 'en',
): TableRow[] {
  const M = MESSAGES[locale];
  const t = M.guests.table.cell;
  const num = (n: number) => M.common.num(String(Math.round(n * 100) / 100));
  const reads = Object.values(currentReads(servers));
  const usage = new Map(reads.flatMap((f) => (f.guestUsage ?? []).map((u) => [u.id, u] as const)));
  const stored = storedBackups(reads);
  const networks = guestNetworks(config, plan, locale);
  const readAt = reads.map((f) => f.collectedAt).sort().at(-1) ?? ''; // prettier-ignore
  const day = (seconds: number) =>
    new Date(seconds * 1000).toLocaleDateString(TEXT_DATES[locale], { dateStyle: 'medium' });
  /** Those the last run left out, though it was their turn. */
  const missed = new Set((guestCover(config, servers, Date.parse(readAt) || 0) ?? []).flatMap((c) => (c.missed ? [c.guest.id] : []))); // prettier-ignore
  const { ownJobs } = derive(config);

  const words = (list: readonly string[]): TableCell =>
    list.length > 0 ? { text: list.join(', '), sort: list.join(', ') } : NOTHING;
  const count = (n: number, title: string, warn = false): TableCell => ({
    text: String(n),
    sort: n,
    ...(n === 0 ? { tone: 'muted' as const } : warn ? { tone: 'warn' as const } : {}),
    ...(title ? { title } : {}),
  });
  const yes = (v: boolean | null | undefined, warn = false): TableCell =>
    typeof v !== 'boolean'
      ? NOTHING
      : {
          text: v ? t.yes : t.no,
          sort: Number(v),
          ...(v ? {} : { tone: warn ? 'warn' : 'muted' }),
        };

  return rows.map((row) => {
    const { guest: g, status, check: compared } = row;
    const live = compared?.live && sameKind(g, compared.live) ? compared.live : null;
    const check = live?.check;
    const container = g.kind === 'container';
    const os = guestOs(g, live, servers);
    const used = live ? usage.get(live.id) : undefined;
    const size = live && used ? sizeOf(live, used, readAt) : null;
    const swap = live ? guestSwap(live, reads) : undefined;
    const killed = live && guestKills(live, reads, readAt);
    const full = live && used ? memoryFull(live, used, readAt) : null;
    const backup = live && stored ? newestBackup(stored, live.id) : undefined;
    const silent = live && agentSilent(live, servers);
    const real = live ? realDevices(live, servers, locale) : [];
    const notes = warnings.get(g.id) ?? [];
    /** The project's value; where the server has another one, it says so. */
    const planned = (value: number, real: number | undefined, unit = ''): TableCell => ({
      text: num(value),
      sort: value,
      ...(status === 'different' && real !== undefined && Math.abs(real - value) > 0.1
        ? { tone: 'warn' as const, title: t.onServer(`${num(real)}${unit}`) }
        : {}),
    });
    const share = (peak: number, has: number, what: string, warn?: boolean): TableCell => {
      const percent = Math.round((peak / has) * 100);
      return {
        text: `${percent} %`,
        sort: peak / has,
        title: t.ofHas(num(peak), `${num(has)} ${what}`),
        ...(warn ? { tone: 'warn' as const } : {}),
      };
    };

    const cells: Record<TableColumn, TableCell> = {
      status: { text: M.guests.status.name[status], sort: GUEST_STATUS.indexOf(status) },
      kind: words([M.guests.list.system[guestSystem(g)]]),
      system: words(os.name ? [os.name] : []),
      updates: os.until
        ? {
            text: monthOf(os.until, locale),
            sort: os.until,
            ...(readAt && isOver(os.until, readAt)
              ? { tone: 'warn', title: M.guests.list.gaps.unsupported(os.name, monthOf(os.until, locale)) } // prettier-ignore
              : {}),
          }
        : NOTHING,
      node: words(live ? [live.node] : []),
      power: live
        ? {
            text: live.running ? t.running : t.off,
            sort: live.running ? 0 : 1,
            ...(live.running ? {} : { tone: 'muted' }),
          }
        : NOTHING,
      cores: planned(g.cores, live?.cores),
      cpuPeak:
        used && live!.cores > 0
          ? share(used.cpuPeak, live!.cores, t.cores, size?.small?.includes('cpu'))
          : NOTHING,
      memory: planned(g.memoryGb, live?.memoryGb, ' GB'),
      ramPeak:
        used && live!.memoryGb > 0
          ? {
              ...share(used.memPeakGb, live!.memoryGb, 'GB', size?.small?.includes('ram')),
              ...(full ? { title: memoryText(full, live!, locale) } : {}),
            }
          : NOTHING,
      swap: container
        ? (g.swapMb ?? check?.swapMb) === undefined
          ? NOTHING
          : planned(g.swapMb ?? check!.swapMb!, check?.swapMb, ' MB')
        : NOTHING,
      swapUsed: swap ? { ...count(swap.usedGb, ''), text: num(swap.usedGb) } : NOTHING,
      killed:
        swap && container
          ? count(swap.killed, killed ? killedText(killed, locale) : '', killed?.recent)
          : NOTHING,
      disk: planned(guestDiskGb(g), undefined),
      storage: words(guestStorageIds(g)),
      network: words(guestNetworkIds(g).map((id) => networkCalled(networks, id)?.label ?? id)),
      address: words(guestAddresses(g).length > 0 ? guestAddresses(g) : (check?.addresses ?? [])),
      gateway: words(g.gateway ? [g.gateway] : []),
      backup:
        check?.backup && check.noBackup.length > 0
          ? { text: t.partly, sort: 0.5, tone: 'warn', title: M.guests.list.gaps.disks(check.noBackup.join(', ')) } // prettier-ignore
          : // Its jobs are not in Proxmox VE.
            // Also of one that is off: it is lost all the same.
            yes(ownJobs ? null : check?.backup, live !== undefined),
      lastBackup: backup
        ? {
            text: day(backup.newest),
            sort: backup.newest,
            title: backup.verified === false ? t.damaged(backup.storage) : t.inStorage(backup.storage), // prettier-ignore
            ...(missed.has(live!.id) || isUseless(worthOf(stored, live!.id, Date.parse(readAt) || 0)) // prettier-ignore
              ? { tone: 'warn' }
              : {}),
          }
        : backup === null && !ownJobs
          ? { text: t.none, sort: 0, tone: 'warn' }
          : NOTHING,
      backups: backup ? count(backup.count, t.inStorage(backup.storage)) : NOTHING,
      backupSize: backup?.bytes
        ? {
            text: num(Math.round((backup.bytes / 2 ** 30) * 10) / 10),
            sort: backup.bytes,
            ...(backup.type === 'pbs' ? { title: t.beforeDedup } : {}),
          }
        : NOTHING,
      snapshots: check?.snapshots
        ? count(
            check.snapshots.count,
            check.snapshots.count > 0 ? t.oldest(day(check.snapshots.oldest)) : '',
            isOld(check.snapshots.oldest, readAt),
          )
        : NOTHING,
      onboot: live ? yes(check?.onboot, live.running && !check?.ha) : yes(g.adopted ? null : g.onboot), // prettier-ignore
      ha: live ? yes(check?.ha) : yes(g.adopted ? null : g.ha),
      agent:
        typeof check?.agent !== 'boolean'
          ? NOTHING
          : !check.agent
            ? { text: t.off, sort: 2, tone: 'warn' }
            : silent
              ? { text: t.silent, sort: 1, tone: 'warn', title: M.guests.list.gaps.agentSilent }
              : { text: silent === false ? t.answers : t.on, sort: 0 },
      cpuType: words(check?.cpu ? [check.cpu] : []),
      device: words(
        real.length > 0
          ? [...new Set(real.map((d) => d.name || d.ref))]
          : g.device !== 'none'
            ? [M.guests.builder.device[g.device]]
            : [],
      ),
      folders: count(g.folders.length, g.folders.map((f) => `${f.host} → ${f.guest}`).join('\n')),
      pool: words(g.pool ? [g.pool] : []),
      tags: words(live?.tags ?? []),
      purpose: words(g.purpose ? [g.purpose] : []),
      notes: count(notes.length, notes.join('\n'), true),
    };
    return { row, cells };
  });
}

/** By one column; what is not known stays at the end both ways, equal ones in the order of IDs. */
export function sortTable(rows: readonly TableRow[], by: TableSort, down: boolean): TableRow[] {
  const value = ({ row, cells }: TableRow) =>
    by === 'id' ? row.guest.id : by === 'name' ? row.guest.name : cells[by].sort;
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    const order =
      x === null || y === null
        ? Number(x === null) - Number(y === null)
        : (down ? -1 : 1) *
          (typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), 'en', { numeric: true }));
    return order || a.row.guest.id - b.row.guest.id;
  });
}

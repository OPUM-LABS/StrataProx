// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { diskState } from '../measuredWear.ts';
import { followsMissing } from '../changeChecks.ts';
import { offNow } from '../serverState.ts';
import { plannedJobs } from '../../model/backupTargets.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { formatTb } from '../cephCapacity.ts';
import { strangeDisks, usesOf } from '../realStorage.ts';
import { RAM_TIGHT } from '../computeSizing.ts';
import type { ServerDisk, LiveGuest, ServerFacts } from '../../model/serverFacts.ts';
import { backupServerGuest, backupServersOf } from '../backupServer.ts';
import { measuredDisks, writesPerDay } from '../measuredWear.ts';
import { mainWriters, writerShares } from '../ssdWriters.ts';
import { agentSilent, endOfUpdates, isOver } from '../guestOs.ts';
import { GOOD_SWAPPINESS, guestKills, serverSwap } from '../swapState.ts';
import { timeOf } from '../memoryTexts.ts';
import { hearsUps, upsProblem } from '../serverHealth.ts';
import { worstHealth } from '../verifyServers.ts';
import { DOCS, type Rule, type RuleContext, type RuleHit } from './types.ts';

/** Disks of this pool that report trouble. */
const wornUnder = (reads: readonly ServerFacts[], pool: string): string[] =>
  reads.flatMap((f) => {
    const on = f.diskUse?.find((u) => u.kind === 'zfs' && u.name === pool)?.disks ?? [];
    return f.disks.filter((d) => on.includes(d.name) && ['failing', 'worn', 'errors'].includes(diskState(d))).map((d) => `${f.host} ${d.name}`); // prettier-ignore
  });

/**
 * Gaps on the running servers (PLAN.md v1.30), from what the collector read last. A rule
 * returns undefined when the file does not tell, so it counts neither as found nor as passed.
 */

/** Snapshots older than this are most likely forgotten. */
export const OLD_SNAPSHOT_DAYS = 30;
/** From this size on, filling a new disk of a pool takes a day or more. */
const LARGE_DISK_TB = 8;
export const OLD_CPU = /^(kvm|qemu)(32|64)$/;

/** A finding about the guests that `has` picks; undefined when no guest tells. */
function guestRule(
  { live, t }: RuleContext,
  id: 'live.guest-backup' | 'live.guest-disks' | 'live.snapshots' | 'live.agent' | 'live.agent-silent' | 'live.autostart' | 'live.guest-eol' | 'live.cpu-type' | 'live.folder-optional' | 'live.folder-pool' | 'live.old-copy' | 'live.backup-copy', // prettier-ignore
  severity: RuleHit['severity'] | ((hit: LiveGuest[]) => RuleHit['severity']),
  has: (guest: LiveGuest) => boolean | null | undefined,
  /** Short: part of the fingerprint, so a change brings an accepted finding back. */
  note: (guest: LiveGuest) => string = () => '',
  shown: (guest: LiveGuest) => string = note,
): RuleHit | null | undefined {
  const told = live?.guests.filter((g) => typeof has(g) === 'boolean') ?? [];
  if (told.length === 0) return undefined;
  const hit = told.filter((g) => has(g)).sort((a, b) => a.id - b.id);
  if (hit.length === 0) return null;
  return {
    severity: typeof severity === 'function' ? severity(hit) : severity,
    title: t.live[id].title(hit.length),
    detail: t.live[id].detail,
    items: hit.map((g) => ({ name: g.name, guest: g.id, note: shown(g) })),
    inputs: { guests: hit.map((g) => `${g.id}${note(g)}`).join(',') },
  };
}

/** A job of the open change has this guest that no job of today's design has. */
function inPlannedJob({ config, before }: RuleContext, g: LiveGuest): boolean {
  if (!before) return false;
  const has = (c: ProjectConfig) =>
    plannedJobs(c).some(
      (j) =>
        (!j.node || j.node === g.node) &&
        (j.all ? !j.guests.includes(g.id) : !j.pool && j.guests.includes(g.id)),
    );
  return has(config) && !has(before);
}

export const liveRules: Rule[] = [
  {
    id: 'live.guest-backup',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.backupJobs,
    evaluate: (ctx) =>
      // Veeam and other products have their own jobs; without any job and backup server `backup.none` says it all.
      ctx.d.ownJobs || (!ctx.d.hasBackup && !ctx.live?.setup?.backupJobs)
        ? undefined
        : guestRule(
            ctx,
            'live.guest-backup',
            // Guests that are off are often leftovers: worth knowing, no more.
            (hit) => (hit.some((g) => g.running) ? 'warning' : 'info'),
            (g) => {
              const backup = g.check?.backup;
              // In the open change it gets into a job: then it is planned, and no gap of the design.
              if (backup === false && inPlannedJob(ctx, g)) return false;
              return typeof backup === 'boolean' ? !backup : null;
            },
            (g) => (g.running ? '' : ctx.t.live.off),
          ),
  },
  {
    id: 'live.guest-disks',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.containerBackup,
    evaluate: (ctx) =>
      ctx.d.ownJobs
        ? undefined
        : guestRule(
            ctx,
            'live.guest-disks',
            'warning',
            (g) => g.check && g.check.backup !== false && g.check.noBackup.length > 0,
            (g) => g.check?.noBackup.join(' ') ?? '',
          ),
  },
  {
    id: 'live.backup-copy',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.backupModes,
    evaluate: (ctx) =>
      ctx.d.ownJobs
        ? undefined
        : guestRule(
            ctx,
            'live.backup-copy',
            'info',
            // A container that is off is read directly.
            (g) => g.check?.copied && g.running && g.check.copied.length > 0,
            (g) => g.node,
          ),
  },
  {
    id: 'live.folder-optional',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.bindMounts,
    evaluate: (ctx) =>
      guestRule(
        ctx,
        'live.folder-optional',
        'warning',
        (g) => runningFolders(g)?.some((f) => f.optional),
        (g) => paths(optional(g)),
        (g) => optional(g).join(', '),
      ),
  },
  {
    id: 'live.folder-pool',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.bindMounts,
    evaluate: (ctx) => {
      const pools = zfsPools(ctx);
      if (!pools) return undefined;
      const whole = (host: string) => pools.some((p) => host === `/${p.name}`);
      const mounted = (g: LiveGuest) => (g.check?.folders ?? []).map((f) => f.host).filter(whole);
      return guestRule(
        ctx,
        'live.folder-pool',
        'warning',
        (g) => runningFolders(g)?.some((f) => whole(f.host)),
        (g) => paths(mounted(g)),
        (g) => mounted(g).join(', '),
      );
    },
  },
  {
    id: 'live.folder-backup',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.containerBackup,
    evaluate: (ctx) => {
      const { live } = ctx;
      const t = ctx.t.live['live.folder-backup'];
      const told = live?.guests.map(runningFolders).filter((f) => f !== null) ?? [];
      const pools = zfsPools(ctx)?.filter((p) => !p.known);
      if (told.length === 0 && !pools) return undefined;
      const folders = [...new Set(told.flat().map((f) => f.host))].sort();
      const outside = [...new Set(pools?.map((p) => p.name))].sort();
      if (folders.length === 0 && outside.length === 0) return null;
      return {
        // On a share of a NAS the backup is most likely the NAS's own matter.
        severity: outside.length > 0 ? 'warning' : 'info',
        title: t.title,
        detail: t.detail,
        items: [
          ...outside.map((name) => ({ name, note: wornUnder(live?.servers ?? [], name).length > 0 ? t.poolWorn(wornUnder(live?.servers ?? [], name).join(', ')) : t.pool })), // prettier-ignore
          ...folders.map((name) => ({ name, note: t.folder })),
        ],
        inputs: { folders: folders.join(','), pools: outside.join(',') },
      };
    },
  },
  {
    id: 'live.raidz1-large',
    category: 'storage',
    step: 'storage',
    live: 'servers',
    docs: DOCS.zfs,
    evaluate: ({ live, t }) => {
      const read = live?.servers.filter((s) => s.diskUse) ?? [];
      if (read.length === 0) return undefined;
      const pools = read
        .flatMap((s) => usesOf(s) ?? [])
        .filter((u) => u.layout === 'raidz1' && (u.set.at(-1)?.sizeTb ?? 0) >= LARGE_DISK_TB)
        .sort((a, b) => a.host.localeCompare(b.host));
      if (pools.length === 0) return null;
      const x = t.live['live.raidz1-large'];
      const items = pools.map((u) => ({
        name: `${u.host} ${u.name}`,
        note: `${u.set.length} × ${formatTb(u.set.at(-1)!.sizeTb)}`,
      }));
      return {
        ...{ severity: 'info', title: x.title, detail: x.detail, items },
        inputs: { pools: items.map((i) => `${i.name} ${i.note}`).join(',') },
      };
    },
  },
  {
    id: 'live.raid',
    category: 'storage',
    step: 'storage',
    field: 'storage.primary',
    live: 'servers',
    docs: DOCS.zfs,
    evaluate: ({ raid, t }) => {
      // Not every read tells, so none is no proof that all is well.
      if (raid.length === 0) return undefined;
      const x = t.live['live.raid'];
      const items = raid.map((r) => ({ name: r.host, note: `${r.disks.join(', ')} · ${r.controller}` })); // prettier-ignore
      return {
        ...{ severity: 'warning', title: x.title(raid.length), detail: x.detail, items },
        inputs: { disks: raid.map((r) => `${r.host} ${r.disks.join(' ')}`).join(',') },
      };
    },
  },
  {
    id: 'live.backup-server',
    category: 'backup',
    step: 'backup',
    field: 'backup.pbsPlacement',
    live: 'guests',
    docs: DOCS.pbsOnPve,
    evaluate: ({ config, live, t }) => {
      const servers = backupServersOf(live?.servers ?? []);
      // Once the plan says that it is a VM, `backup.pbs-in-cluster` tells the same.
      if (!live || servers.size === 0 || config.backup.pbsPlacement === 'vm') return undefined;
      const found = backupServerGuest(live.guests, servers);
      if (!found)
        return live.guests.some((g) => g.running && g.check?.addresses) ? null : undefined;
      const { guest, sure } = found;
      const r = t.live['live.backup-server'];
      const name = `${guest.name} (${guest.id})`;
      return {
        severity: sure ? 'warning' : 'info',
        title: sure ? r.title : r.maybe,
        detail: [
          sure ? r.is(name) : r.mayBe(name),
          r.detail,
          ...(guest.check?.backup ? [r.itself] : []),
        ].join(' '),
        inputs: { guest: guest.id, sure },
      };
    },
  },
  {
    id: 'live.old-copy',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.guestStartup,
    evaluate: (ctx) => {
      const on = ctx.live?.guests.filter((g) => g.running) ?? [];
      const starts = (g: LiveGuest) => Boolean(g.check?.onboot || ctx.live?.ha.has(g.id));
      const twin = (g: LiveGuest) =>
        g.running
          ? undefined
          : on.find(
              (o) =>
                o.name.toLowerCase() === g.name.toLowerCase() ||
                o.check?.addresses?.some((ip) => g.check?.addresses?.includes(ip)),
            );
      return guestRule(
        ctx,
        'live.old-copy',
        (hit) => (hit.some(starts) ? 'warning' : 'info'),
        (g) => (g.check?.addresses ? twin(g) !== undefined : null),
        (g) => ctx.t.live['live.old-copy'].note(twin(g)!.id, starts(g)),
      );
    },
  },
  {
    id: 'live.snapshots',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.snapshots,
    evaluate: (ctx) =>
      guestRule(ctx, 'live.snapshots', 'warning', (g) => {
        const s = g.check?.snapshots;
        return s && isOld(s.oldest, ctx.live?.readAt ?? '');
      }),
  },
  {
    id: 'live.corosync-link',
    category: 'corosync',
    step: 'network',
    field: 'network.addressing.networks',
    live: 'servers',
    docs: DOCS.corosyncRedundancy,
    evaluate: ({ config, live, d, t }) => {
      const links = live?.setup?.corosyncLinks ?? (config.network.oneCorosyncLink ? 1 : undefined);
      // With one port `corosync.single-link` says it already.
      if (!d.isCluster || !links || d.totalNics === 1) return undefined;
      return links === 1
        ? {
            severity: 'warning',
            title: t.live['live.corosync-link'].title,
            detail: t.live['live.corosync-link'].detail,
            inputs: { links },
          }
        : null;
    },
  },
  {
    id: 'live.single-port',
    category: 'spof',
    step: 'network',
    field: 'network.portLayout',
    live: 'servers',
    docs: DOCS.bond,
    evaluate: ({ config, live, d, t }) => {
      if (!config.meta.running || !d.isCluster || !live || d.totalNics === 1) return undefined;
      const ports = live.servers.flatMap((s) => {
        const port = onlyPort(s);
        return port ? [{ name: s.host, note: port }] : [];
      });
      return ports.length > 0
        ? {
            severity: 'warning',
            title: t.live['live.single-port'].title(ports.length),
            detail: t.live['live.single-port'].detail,
            items: ports.sort((a, b) => a.name.localeCompare(b.name, 'en')),
            inputs: { ports: ports.map((p) => `${p.name}: ${p.note}`).join(',') },
          }
        : null;
    },
  },
  {
    id: 'live.ram',
    category: 'operations',
    step: 'cluster',
    field: 'cluster.compute.plannedRamGb',
    live: 'servers',
    docs: DOCS.qmMemory,
    evaluate: ({ config, live, t, locale }) => {
      const read = live?.servers.filter((s) => s.memGib) ?? [];
      if (!config.meta.running || !live?.guests.length || read.length === 0) return undefined;
      const num = (n: number) => MESSAGES[locale].common.num(String(Math.round(n)));
      const tight = read.flatMap((s) => {
        const used = live.guests
          .filter((g) => g.running && g.node === s.host)
          .reduce((sum, g) => sum + g.memoryGb, 0);
        return used > s.memGib! * RAM_TIGHT
          ? [{ name: s.host, note: t.live['live.ram'].used(num(used), num(s.memGib!)) }]
          : [];
      });
      return tight.length > 0
        ? {
            severity: 'warning',
            title: t.live['live.ram'].title(tight.length),
            detail: t.live['live.ram'].detail,
            items: tight,
            inputs: {
              servers: tight.length,
              tight: tight.map((s) => `${s.name}: ${s.note}`).join(','),
            },
          }
        : null;
    },
  },
  {
    id: 'live.killed',
    category: 'operations',
    step: 'cluster',
    live: 'servers',
    docs: DOCS.containerMemory,
    evaluate: ({ live, t, locale }) => {
      const read = live?.servers.filter((s) => typeof s.swap?.killed === 'number') ?? [];
      if (read.length === 0) return undefined;
      const x = t.live['live.killed'];
      const guests = (live?.guests ?? []).flatMap((g) => {
        const killed = guestKills(g, read, live!.readAt);
        if (!killed) return [];
        const { count, last, recent } = killed;
        const note = [
          x.times(count),
          ...(last ? [x.last(last.process, timeOf(last.at, locale))] : []),
          ...(last?.limit === 'inside' ? [x.inside] : []),
        ].join(', ');
        return [{ name: g.name, guest: g.id, note, recent }];
      });
      // The server counts those in the guests too, also of guests that were restarted since.
      const servers = read.flatMap((s) => {
        const rest = s.swap!.killed! - s.swap!.guests.reduce((n, g) => n + g.killed, 0);
        // Of the guests that run, the list above has it.
        const mine = new Set(s.swap!.guests.filter((g) => g.killed > 0).map((g) => g.id));
        const last = s.swap!.kills?.findLast((k) => k.id === undefined || !mine.has(k.id));
        return rest > 0
          ? [
              {
                name: s.host,
                note: [
                  x.elsewhere(rest),
                  ...(last ? [x.last(last.process, timeOf(last.at, locale))] : []),
                ].join(', '),
              },
            ]
          : [];
      });
      const items = [
        ...guests
          .sort((a, b) => a.guest - b.guest)
          .map(({ name, guest, note }) => ({ name, guest, note })),
        ...servers,
      ];
      if (items.length === 0) return null;
      return {
        // Once and weeks ago is worth knowing, but nothing to do today.
        severity: guests.some((g) => g.recent) ? 'warning' : 'info',
        title: x.title(guests.length),
        detail: x.detail,
        items,
        inputs: { killed: items.map((i) => `${i.name}: ${i.note}`).join(',') },
      };
    },
  },
  {
    id: 'live.swap',
    category: 'operations',
    step: 'cluster',
    live: 'servers',
    docs: DOCS.swap,
    evaluate: (ctx) => {
      const read = swapOf(ctx);
      if (!read) return undefined;
      const hit = read.filter((s) => s.full || s.peak);
      if (hit.length === 0) return null;
      const x = ctx.t.live['live.swap'];
      const now = hit.filter((s) => s.full).length;
      const num = (n: number) => MESSAGES[ctx.locale].common.num(String(n));
      const names = new Map(ctx.live?.guests.map((g) => [g.id, g.name]));
      const eager = hit.filter((s) => (s.swap.swappiness ?? 0) > GOOD_SWAPPINESS);
      return {
        severity: hit.some((s) => s.short || s.filled) ? 'warning' : 'info',
        title: (now === hit.length ? x.title : now > 0 ? x.mixedTitle : x.wasTitle)(hit.length),
        detail: eager.length > 0 ? `${x.detail} ${x.eager(GOOD_SWAPPINESS)}` : x.detail,
        items: hit.map((s) => ({
          name: s.host,
          note: [
            ...(s.peak
              ? [
                  x.was(
                    Math.round((s.peak.usedGb / s.peak.totalGb) * 100),
                    new Date(s.peak.at).toLocaleString(TEXT_DATES[ctx.locale], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  ),
                ]
              : []),
            s.peak
              ? x.now(num(s.swap.usedGb), num(s.swap.totalGb))
              : x.used(num(s.swap.usedGb), num(s.swap.totalGb)),
            ...s.top.map((g) => x.by(names.get(g.id) || String(g.id), num(g.usedGb))),
          ].join(', '),
        })),
        // Not the amounts, which change with every read.
        inputs: { servers: hit.map((s) => `${s.host}${s.short || s.filled ? '!' : ''}`).join(',') },
      };
    },
  },
  {
    id: 'live.swap-limits',
    category: 'operations',
    step: 'cluster',
    live: 'servers',
    docs: DOCS.containerMemory,
    evaluate: (ctx) => {
      const read = swapOf(ctx);
      if (!read) return undefined;
      const hit = read.filter((s) => s.over);
      if (hit.length === 0) return null;
      const x = ctx.t.live['live.swap-limits'];
      const num = (n: number) => MESSAGES[ctx.locale].common.num(String(n));
      return {
        severity: 'info',
        title: x.title(hit.length),
        detail: x.detail,
        items: hit.map((s) => ({
          name: s.host,
          note:
            s.limitGb === null
              ? x.noLimit(num(s.swap.totalGb))
              : x.limits(num(s.limitGb), num(s.swap.totalGb)),
        })),
        inputs: { servers: hit.map((s) => `${s.host}:${s.limitGb}`).join(',') },
      };
    },
  },
  {
    id: 'live.swap-zfs',
    category: 'operations',
    step: 'cluster',
    live: 'servers',
    docs: DOCS.swap,
    evaluate: (ctx) => {
      const read = swapOf(ctx);
      if (!read) return undefined;
      const hit = read.filter((s) => s.swap.onZfs);
      if (hit.length === 0) return null;
      const x = ctx.t.live['live.swap-zfs'];
      return {
        severity: 'warning',
        title: x.title(hit.length),
        detail: x.detail,
        items: hit.map((s) => ({ name: s.host, note: '' })),
        inputs: { servers: hit.map((s) => s.host).join(',') },
      };
    },
  },
  {
    id: 'live.ssd-wear',
    category: 'operations',
    step: 'storage',
    field: 'storage.measuredWear',
    live: 'servers',
    docs: DOCS.diskHealth,
    evaluate: ({ live, t, locale }) => {
      const told =
        measuredDisks(live?.servers ?? [])?.filter(
          (s) => s.state !== 'unknown' && s.state !== 'asleep',
        ) ?? [];
      if (told.length === 0) return undefined;
      const hit = told.filter((s) => s.state !== 'ok');
      if (hit.length === 0) return null;
      const r = t.live['live.ssd-wear'];
      const num = (n: number) => MESSAGES[locale].common.num(String(Math.round(n * 10) / 10));
      // What is about to fail stands before what is only worn.
      const order = ['failing', 'errors', 'worn', 'soon', 'watch'];
      const first = hit.toSorted((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
      const items = first.map(({ host, disk, wear, state, years }) => {
        // Without what was written in all, the years come from the whole life, not from today's load.
        const now = wear?.written ? writesPerDay(wear).now : null;
        // An SSD with errors or a problem of its own does not suffer from the writes.
        const writers =
          !disk.rotational && ['worn', 'soon', 'watch'].includes(state)
            ? mainWriters(
                writerShares(
                  disk,
                  host,
                  live!.servers,
                  MESSAGES[locale].storage.step.ssdWear.writers,
                ),
              )
            : [];
        const notes = [
          state === 'failing' ? r.failing : '',
          wear?.used != null ? r.used(num(wear.used)) : '',
          wear?.errors ? r.errors(wear.errors) : '',
          wear?.pending ? r.pending(wear.pending) : '',
          wear?.moved ? r.moved(wear.moved) : '',
          ['worn', 'soon', 'watch'].includes(state) && years !== null && !disk.rotational
            ? r.left(num(years), now === null ? '' : num(now / 1e9))
            : '',
          writers.length > 0
            ? r.writers(writers.map((w) => `${w.label} ${Math.round(w.percent)} %`).join(', '))
            : '',
        ];
        return { name: `${host} ${disk.name}`, note: notes.filter(Boolean).join(', ') };
      });
      return {
        severity: hit.some((s) => s.state !== 'watch') ? 'warning' : 'info',
        title: r.title(hit.length),
        detail: [
          hit.some((s) => s.wear?.errors && !s.disk.rotational) ? r.errorsDetail : '',
          hit.some((s) => s.disk.rotational) ? r.spinsDetail : '',
          hit.some((s) => s.state !== 'errors' && !s.disk.rotational) ? r.detail : '',
        ]
          .filter(Boolean)
          .join(' '),
        items,
        // Without the percentages: an accepted finding comes back when it gets worse, not each time.
        // More read errors are worse.
        inputs: {
          ssds: hit
            .map(
              (s) =>
                `${s.host}/${s.disk.name}:${s.state}${[s.wear?.errors, s.wear?.pending, s.wear?.moved].map((n) => (n ? `:${n}` : '')).join('')}`,
            )
            .join(','),
        },
      };
    },
  },
  {
    id: 'live.services',
    category: 'operations',
    step: 'servers',
    live: 'servers',
    docs: DOCS.services,
    evaluate: ({ live, t }) => {
      const told = live?.servers.filter((s) => s.services) ?? [];
      if (told.length === 0) return undefined;
      // What never comes up first, the most restarts on top.
      const hit = told
        .flatMap((s) => s.services!.map((service) => ({ host: s.host, ...service })))
        .sort((a, b) => b.restarts - a.restarts);
      if (hit.length === 0) return null;
      const r = t.live['live.services'];
      const items = hit.map(({ host, name, state, restarts, about }) => {
        const notes = [
          about ? r.driver(about) : '',
          state === 'failed' ? r.failed : '',
          restarts > 0 ? r.restarts(restarts) : '',
        ];
        return { name: `${host} ${name}`, note: notes.filter(Boolean).join(', ') };
      });
      return {
        severity: 'warning',
        title: r.title(hit.length),
        detail: r.detail,
        items,
        ...(hit.some((s) => /^(nut-|apcupsd)/.test(s.name)) ? { guide: 'ups' as const } : {}),
        // Without the counts: they go up all the time.
        inputs: {
          services: hit
            .map((s) => `${s.host}/${s.name}`)
            .sort()
            .join(','),
        },
      };
    },
  },
  {
    id: 'live.ups',
    category: 'operations',
    step: 'backup',
    field: 'power.ups',
    live: 'servers',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ live, t }) => {
      const told =
        live?.servers.flatMap((s) => (s.ups ? [{ host: s.host, ups: s.ups }] : [])) ?? [];
      const r = t.live['live.ups'];
      const hit = told.flatMap(({ host, ups }) => {
        const problem = upsProblem(ups);
        return problem ? [{ host, ...problem }] : [];
      });
      // Without any UPS in sight `power.no-ups` is the one to ask.
      if (hit.length === 0) return told.some((s) => hearsUps(s.ups)) ? null : undefined;
      return {
        severity: 'warning',
        title: r.title(hit.length),
        detail: hit.some((h) => h.kind !== 'battery') ? r.detail : r.batteryDetail,
        items: hit.map((h) => ({ name: h.host, note: r[h.kind](h.names.join(', ')) })),
        guide: 'ups',
        inputs: { ups: hit.map((h) => `${h.host}:${h.kind}:${h.names.join('+')}`).join(',') },
      };
    },
  },
  {
    id: 'live.ups-others',
    category: 'operations',
    step: 'backup',
    field: 'power.ups',
    live: 'servers',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ live, t }) => {
      const told =
        live?.servers.flatMap((s) => (s.ups ? [{ host: s.host, ups: s.ups }] : [])) ?? [];
      const knows = (s: (typeof told)[number]) =>
        s.ups.usb.length > 0 || s.ups.monitors.length > 0 || s.ups.other;
      const some = told.filter(knows);
      if (told.length < 2 || some.length === 0) return undefined;
      const others = told.filter((s) => !knows(s));
      if (others.length === 0) return null;
      const r = t.live['live.ups-others'];
      const list = (servers: typeof told) => servers.map((s) => s.host).join(', ');
      return {
        severity: 'info',
        title: r.title(others.length),
        detail: r.detail(list(some)),
        items: others.map((s) => ({ name: s.host })),
        guide: 'ups',
        inputs: { others: list(others) },
      };
    },
  },
  {
    id: 'live.pve-eol',
    category: 'operations',
    step: 'servers',
    live: 'servers',
    docs: DOCS.pveSupport,
    evaluate: ({ live, t }) => {
      const read = live?.servers.filter((s) => s.pveVersion) ?? [];
      if (read.length === 0) return undefined;
      // Proxmox VE 8 gets no updates since August 2026.
      const old = read.filter((s) => /^[1-8]\./.test(s.pveVersion));
      if (old.length === 0) return null;
      return {
        severity: 'critical',
        title: t.live['live.pve-eol'].title(old.length),
        detail: t.live['live.pve-eol'].detail,
        items: old.map((s) => ({ name: s.host, note: s.pveVersion })),
        inputs: { servers: old.map((s) => s.host).join(',') },
      };
    },
  },
  {
    // Found out while a server is replaced it is too late: the disks are in somebody's hand then.
    id: 'live.unknown-disks',
    category: 'storage',
    step: 'storage',
    live: 'servers',
    docs: DOCS.diskHealth,
    evaluate: ({ config, live, t }) => {
      const found = strangeDisks(config, live?.servers ?? []);
      if (!found) return undefined;
      if (found.length === 0) return null;
      const x = t.live['live.unknown-disks'];
      const names = (d: ServerDisk) => `${d.name}${d.serial ? ` (${d.serial})` : ''}`;
      return {
        severity: 'warning',
        title: x.title(found.reduce((n, f) => n + (f.ceph ? 1 : f.disks.length), 0)),
        detail: x.detail,
        items: found.flatMap((f) =>
          f.ceph
            ? [{ name: x.one(f.host), note: x.otherCeph(f.disks.map(names).join(', ')) }]
            : f.disks.map((d) => ({
                name: `${f.host} ${names(d)}`,
                note: d.holds?.length
                  ? x.holds(d.holds.map((h) => x.systems[h] ?? h).join(', '))
                  : x.unknown,
              })),
        ),
        inputs: { disks: found.map((f) => `${f.host}:${f.disks.map((d) => d.serial || d.name).join('+')}`).join(';') }, // prettier-ignore
      };
    },
  },
  {
    id: 'live.versions',
    category: 'operations',
    step: 'servers',
    live: 'servers',
    docs: DOCS.updates,
    evaluate: ({ live, t }) => {
      const read = live?.servers.filter((s) => s.pveVersion) ?? [];
      if (read.length < 2) return undefined;
      if (new Set(read.map((s) => s.pveVersion)).size === 1) return null;
      const list = read.map((s) => `${s.host} ${s.pveVersion}`).join(', ');
      return {
        severity: 'warning',
        title: t.live['live.versions'].title,
        detail: t.live['live.versions'].detail,
        items: read.map((s) => ({ name: s.host, note: s.pveVersion })),
        inputs: { list },
      };
    },
  },
  {
    // Names the kernel and systemd give; an update of either can change them.
    id: 'live.nic-names',
    category: 'network',
    step: 'network',
    live: 'servers',
    docs: DOCS.nicPinning,
    evaluate: ({ live, t }) => {
      const read = live?.servers.filter((s) => Number(s.pveVersion.split('.')[0]) >= 9 && s.nics.length > 0) ?? []; // prettier-ignore
      if (read.length === 0) return undefined;
      const hit = read.flatMap((s) => {
        const names = s.nics.map((n) => n.name).filter((n) => /^(en[ospx]|eth)[0-9a-f]/.test(n));
        return names.length > 0 ? [{ name: s.host, note: names.join(', ') }] : [];
      });
      if (hit.length === 0) return null;
      const x = t.live['live.nic-names'];
      return {
        severity: 'info',
        title: x.title(hit.length),
        detail: x.detail,
        items: hit,
        inputs: { cards: hit.map((h) => `${h.name}:${h.note}`).join(';') },
        guide: 'nic-names',
      };
    },
  },
  {
    // Copies of the pools as they are; the plan always means two or three, two of them needed.
    id: 'live.ceph-copies',
    category: 'ceph',
    step: 'storage',
    live: 'servers',
    docs: DOCS.cephPools,
    evaluate: ({ live, t }) => {
      const pools = live?.servers.map((s) => s.cephCluster?.pools).find((p) => p !== undefined);
      if (!pools || pools.length === 0) return undefined;
      const weak = pools.filter((p) => p.size < 2 || p.minSize === 1);
      if (weak.length === 0) return null;
      const single = weak.some((p) => p.size < 2);
      const x = t.live['live.ceph-copies'];
      return {
        severity: single ? 'critical' : 'warning',
        title: single ? x.titleSingle : x.titleMin,
        detail: single ? x.detailSingle : x.detailMin,
        items: weak.map((p) => ({ name: p.name, note: `size ${p.size}, min_size ${p.minSize}` })),
        inputs: { pools: weak.map((p) => `${p.name}:${p.size}/${p.minSize}`).join(',') },
      };
    },
  },
  {
    id: 'live.ceph-monitors',
    category: 'ceph',
    step: 'storage',
    live: 'servers',
    docs: DOCS.cephPools,
    evaluate: ({ config, d, live, t }) => {
      const mons = live?.servers.map((s) => s.cephCluster?.mons).find(Boolean);
      if (!mons || !d.isHyperConverged) return undefined;
      // The monitor of a server that is off takes no part, and still is one.
      if (offNow(Object.fromEntries((live?.servers ?? []).map((s, i) => [i, s]))).size > 0) return undefined; // prettier-ignore
      return mons.length >= 3 || d.nodeCount < 3
        ? null
        : {
            severity: 'warning',
            title: t.live['live.ceph-monitors'].title(mons.length),
            detail: t.live['live.ceph-monitors'].detail(mons.length),
            items: mons.map((name) => ({ name, note: '' })),
            inputs: { mons: mons.join(','), nodes: config.cluster.nodeCount },
          };
    },
  },
  {
    // Guests on a server's own ZFS that no job copies to another one.
    id: 'live.replication',
    category: 'storage',
    step: 'storage',
    live: 'guests',
    docs: DOCS.replicationSchedule,
    evaluate: ({ config, live, t }) => {
      const jobs = live?.servers.map((s) => s.replication).find((r) => r !== undefined);
      // Without any job, storage.local-ha and the failure simulation say it for all of them.
      if (!jobs || jobs.length === 0 || config.storage.primary !== 'zfs-replication')
        return undefined;
      const copied = new Set(jobs.map((j) => j.guest));
      const hit = (live?.guests ?? []).filter((g) => live?.ha.has(g.id) && !copied.has(g.id));
      if (hit.length === 0) return null;
      const x = t.live['live.replication'];
      return {
        severity: 'critical',
        title: x.title(hit.length),
        detail: x.detail,
        items: hit.map((g) => ({ name: g.name, guest: g.id, note: g.node })),
        inputs: { guests: hit.map((g) => g.id).join(',') },
      };
    },
  },
  {
    id: 'live.ceph-health',
    category: 'ceph',
    step: 'storage',
    live: 'servers',
    docs: DOCS.cephRecommendations,
    evaluate: ({ live, t }) => {
      const health = worstHealth(live?.servers ?? []);
      if (!health) return undefined;
      // It misses the disks of a server that is off, which is said by itself.
      const said = (live?.servers ?? []).find((f) => f.cephCluster)?.cephCluster?.problems ?? [];
      const off = offNow(Object.fromEntries((live?.servers ?? []).map((s, i) => [i, s])));
      if (off.size > 0 && followsMissing(health, said)) return undefined;
      return health === 'HEALTH_OK'
        ? null
        : {
            severity: 'warning',
            title: t.live['live.ceph-health'].title(health),
            detail: t.live['live.ceph-health'].detail,
            inputs: { health },
          };
    },
  },
  {
    id: 'live.agent',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.guestAgent,
    evaluate: (ctx) =>
      guestRule(ctx, 'live.agent', 'info', (g) => {
        const agent = g.check?.agent;
        return typeof agent === 'boolean' ? !agent : null;
      }),
  },
  {
    id: 'live.agent-silent',
    category: 'operations',
    step: 'backup',
    live: 'guests',
    docs: DOCS.guestAgent,
    evaluate: (ctx) => {
      const servers = byNumber(ctx);
      return guestRule(ctx, 'live.agent-silent', 'info', (g) => agentSilent(g, servers));
    },
  },
  {
    id: 'live.guest-eol',
    category: 'operations',
    step: 'cluster',
    live: 'guests',
    docs: DOCS.guestSystems,
    evaluate: (ctx) => {
      const { live } = ctx;
      if (!live) return undefined;
      const servers = byNumber(ctx);
      const ends = new Map(live.guests.map((g) => [g, endOfUpdates(g, servers)]));
      return guestRule(
        ctx,
        'live.guest-eol',
        'warning',
        (g) => {
          const end = ends.get(g);
          return end ? isOver(end.until, live.readAt) : null;
        },
        (g) => ends.get(g)?.name ?? '',
      );
    },
  },
  {
    id: 'live.autostart',
    category: 'operations',
    step: 'cluster',
    live: 'guests',
    docs: DOCS.guestStartup,
    evaluate: (ctx) =>
      guestRule(
        ctx,
        'live.autostart',
        'info',
        // HA starts its guests itself.
        (g) => g.check && g.running && !g.check.onboot && !ctx.live?.ha.has(g.id),
      ),
  },
  {
    id: 'live.cpu-type',
    category: 'operations',
    step: 'cluster',
    live: 'guests',
    docs: DOCS.qmCpu,
    evaluate: (ctx) =>
      guestRule(ctx, 'live.cpu-type', 'info', (g) => {
        const cpu = g.check?.cpu;
        return cpu ? OLD_CPU.test(cpu) : null;
      }),
  },
];

/** The swap of every server that tells; undefined = none does. */
function swapOf({ live }: RuleContext) {
  const read = (live?.servers ?? []).flatMap((s) => serverSwap(s) ?? []);
  return read.length > 0 ? read : undefined;
}

const byNumber = ({ live }: RuleContext) =>
  Object.fromEntries((live?.servers ?? []).map((s, i) => [i, s]));

/** The folders of the server in a container that runs; null = not told, or it is off. */
const runningFolders = (g: LiveGuest) =>
  (g.running && g.type === 'container' && g.check?.folders) || null;
const optional = (g: LiveGuest) =>
  (g.check?.folders ?? []).filter((f) => f.optional).map((f) => f.host);
/** The first path, for the fingerprint. */
const paths = (list: string[]) => `${list[0] ?? ''}${list.length > 1 ? ', …' : ''}`;

/** ZFS pools of all servers without their boot pool; undefined = not told. */
function zfsPools({ live }: RuleContext) {
  const told = live?.servers.flatMap((s) => (s.setup?.zpools ? [s.setup.zpools] : [])) ?? [];
  return told.length > 0 ? told.flat() : undefined;
}

/** The one port that carries all networks with an address of this server; null = several. */
function onlyPort(s: ServerFacts): string | null {
  const by = new Map(s.live.ifaces.map((i) => [i.name, i]));
  const portsOf = (name: string, depth = 0): string[] => {
    const i = by.get(name);
    if (!i || depth > 6) return [];
    if (i.kind === 'nic' || i.kind === 'bond') return [name];
    // `vmbr1.99` is a VLAN on vmbr1.
    if (i.kind === 'vlan') return portsOf(name.replace(/\.\d+$/, ''), depth + 1);
    return s.live.ifaces
      .filter((m) => m.master === name && ['nic', 'bond', 'vlan'].includes(m.kind))
      .flatMap((m) => portsOf(m.name, depth + 1));
  };
  const ports = new Set(
    s.live.ifaces.filter((i) => i.addrs.length > 0).flatMap((i) => portsOf(i.name)),
  );
  const [port] = ports;
  return ports.size === 1 && by.get(port!)?.kind === 'nic' ? port! : null;
}

/** `oldest` in seconds, 0 = no snapshot; `readAt` is when the servers were read. */
export const isOld = (oldest: number, readAt: string) =>
  oldest > 0 && (Date.parse(readAt) || 0) / 1000 - oldest > OLD_SNAPSHOT_DAYS * 86_400;

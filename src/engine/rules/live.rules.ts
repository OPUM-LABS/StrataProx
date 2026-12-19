import type { LiveGuest } from '../../model/serverFacts.ts';
import { DOCS, type Rule, type RuleContext, type RuleHit } from './types.ts';

/**
 * Gaps on the running servers (PLAN.md v1.30), from what the collector read last. A rule
 * returns undefined when the file does not tell, so it counts neither as found nor as passed.
 */

/** Snapshots older than this are most likely forgotten. */
export const OLD_SNAPSHOT_DAYS = 30;
export const OLD_CPU = /^(kvm|qemu)(32|64)$/;
const SHOWN = 10;

/** A finding about the guests that `has` picks; undefined when no guest tells. */
function guestRule(
  { live, t }: RuleContext,
  id: 'live.guest-backup' | 'live.guest-disks' | 'live.snapshots' | 'live.agent' | 'live.autostart' | 'live.cpu-type', // prettier-ignore
  severity: RuleHit['severity'],
  has: (guest: LiveGuest) => boolean | null | undefined,
  note: (guest: LiveGuest) => string = () => '',
): RuleHit | null | undefined {
  const told = live?.guests.filter((g) => typeof has(g) === 'boolean') ?? [];
  if (told.length === 0) return undefined;
  const hit = told.filter((g) => has(g)).sort((a, b) => a.id - b.id);
  if (hit.length === 0) return null;
  const names = hit
    .slice(0, SHOWN)
    .map((g) => `${g.name || g.id}${note(g) && ` (${note(g)})`}`)
    .join(', ');
  return {
    severity,
    title: t.live[id].title(hit.length),
    detail: `${t.live.names(names, hit.length - Math.min(hit.length, SHOWN))} ${t.live[id].detail}`,
    inputs: { guests: hit.map((g) => `${g.id}${note(g)}`).join(',') },
  };
}

export const liveRules: Rule[] = [
  {
    id: 'live.guest-backup',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.backupJobs,
    evaluate: (ctx) =>
      // Veeam has its own jobs; without any job and backup server `backup.none` says it all.
      ctx.d.usesVeeam || (ctx.config.backup.solution === 'none' && !ctx.live?.setup?.backupJobs)
        ? undefined
        : guestRule(ctx, 'live.guest-backup', 'warning', (g) => {
            const backup = g.check?.backup;
            return typeof backup === 'boolean' ? !backup : null;
          }),
  },
  {
    id: 'live.guest-disks',
    category: 'backup',
    step: 'backup',
    live: 'guests',
    docs: DOCS.containerBackup,
    evaluate: (ctx) =>
      ctx.d.usesVeeam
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
    evaluate: ({ live, d, t }) => {
      const links = live?.setup?.corosyncLinks;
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
        detail: t.live['live.versions'].detail(list),
        inputs: { list },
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
      const health = live?.servers.map((s) => s.live.cephHealth).find(Boolean);
      if (!health) return undefined;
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

/** `oldest` in seconds, 0 = no snapshot; `readAt` is when the servers were read. */
export const isOld = (oldest: number, readAt: string) =>
  oldest > 0 && (Date.parse(readAt) || 0) / 1000 - oldest > OLD_SNAPSHOT_DAYS * 86_400;

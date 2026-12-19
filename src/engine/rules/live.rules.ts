import { MESSAGES } from '../../i18n/messages.ts';
import { RAM_TIGHT } from '../computeSizing.ts';
import type { LiveGuest, ServerFacts } from '../../model/serverFacts.ts';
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
  severity: RuleHit['severity'] | ((hit: LiveGuest[]) => RuleHit['severity']),
  has: (guest: LiveGuest) => boolean | null | undefined,
  note: (guest: LiveGuest) => string = () => '',
): RuleHit | null | undefined {
  const told = live?.guests.filter((g) => typeof has(g) === 'boolean') ?? [];
  if (told.length === 0) return undefined;
  const hit = told.filter((g) => has(g)).sort((a, b) => a.id - b.id);
  if (hit.length === 0) return null;
  const names = hit
    .slice(0, SHOWN)
    .map((g) => `${g.name} (${[g.id, note(g)].filter(Boolean).join(': ')})`)
    .join(', ');
  return {
    severity: typeof severity === 'function' ? severity(hit) : severity,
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
        : guestRule(
            ctx,
            'live.guest-backup',
            // Guests that are off are often leftovers: worth knowing, no more.
            (hit) => (hit.some((g) => g.running) ? 'warning' : 'info'),
            (g) => {
              const backup = g.check?.backup;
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
        return port ? [`${s.host}: ${port}`] : [];
      });
      return ports.length > 0
        ? {
            severity: 'warning',
            title: t.live['live.single-port'].title(ports.length),
            detail: t.live['live.single-port'].detail(ports.sort().join(', ')),
            inputs: { ports: ports.join(',') },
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
          ? [t.live['live.ram'].server(s.host, num(used), num(s.memGib!))]
          : [];
      });
      return tight.length > 0
        ? {
            severity: 'warning',
            title: t.live['live.ram'].title(tight.length),
            detail: t.live['live.ram'].detail(tight.join(', ')),
            inputs: { servers: tight.length, tight: tight.join(',') },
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

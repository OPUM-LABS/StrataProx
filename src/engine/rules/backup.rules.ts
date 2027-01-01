import { backupGuests } from '../backupGuests.ts';
import { productAway } from '../../model/backupTargets.ts';
import { withName } from '../../model/naming.ts';
import { deviceLabel } from '../deviceList.ts';
import { leastRuntime, upsForServers, upsRooms } from '../../model/ups.ts';
import { roomName } from '../../model/derive.ts';
import { storageTargets } from '../../model/backupTargets.ts';
import { backupNight, nightProblem } from '../backupNight.ts';
import { roomForBackups, storageBackups } from '../storageBackups.ts';
import { passthroughServers } from '../../model/hardware.ts';
import { channelsOf, failureMail, hearsFailures, targetsOf } from '../notifications.ts';
import { hasAdmin } from '../../model/people.ts';
import { designDevices, rackDevices, rackPlan } from '../rackPlan.ts';
import { backupServerGuest, backupServersOf } from '../backupServer.ts';
import { hasCeph, holdsDisks, planStorages } from '../../model/extraStorage.ts';
import { powerPlan, SHUTDOWN_MIN, wattsOfVa, wellFilled } from '../power.ts';
import { isPrivateDomain, wideSources } from '../hardening.ts';
import {
  backupDataTb,
  backupSize,
  retentionSpan,
  DATASTORE_FILL,
  keepsAll,
} from '../backupSize.ts';
import { planNetwork } from '../networkGenerator.ts';
import { backupHosts, reachesBoth, switchCount } from '../switchFailure.ts';
import { DOCS, type Rule, type RuleHit } from './types.ts';

/** What a line really carries of its speed. */
const LINE_FILL = 0.8;
/** A full copy that takes longer does not fit into a night. */
const SLOW_HOURS = 12;

export const backupRules: Rule[] = [
  {
    id: 'backup.same-storage',
    category: 'backup',
    step: 'storage',
    field: 'storage.extra',
    docs: DOCS.backupJobs,
    evaluate: ({ config, t }) => {
      const both = planStorages(config).filter(
        (p) => p.content.includes('backup') && holdsDisks(p),
      );
      if (!both.length) return null;
      const ids = both.map((p) => p.id).join(', ');
      return {
        severity: 'warning',
        title: t.backup['backup.same-storage'].title(ids),
        detail: t.backup['backup.same-storage'].detail,
        inputs: { ids },
      };
    },
  },
  {
    id: 'backup.none',
    category: 'backup',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.backupJobs,
    evaluate: ({ config, d, live, t }): RuleHit | null | undefined => {
      if (config.backup.solution !== 'none') return null;
      // An import without a backup server: the jobs can still write to another storage.
      const jobs = d.onlyStorage ? 1 : config.meta.running ? live?.setup?.backupJobs : 0;
      if (jobs === null || jobs === undefined) return undefined;
      return jobs
        ? {
            severity: 'info',
            title: t.backup['backup.none'].titleJobs,
            detail: t.backup['backup.none'].detailJobs,
            inputs: { solution: 'none', jobs: true },
          }
        : {
            severity: 'critical',
            title: t.backup['backup.none'].title,
            detail: t.backup['backup.none'].detail,
            inputs: { solution: 'none' },
          };
    },
  },
  {
    id: 'backup.pbs-in-cluster',
    category: 'backup',
    step: 'backup',
    field: 'backup.pbsPlacement',
    docs: DOCS.pbsOnPve,
    evaluate: ({ config, d, live, t }) => {
      if (!d.usesPbs || config.backup.pbsPlacement !== 'vm') return null;
      const found = live && backupServerGuest(live.guests, backupServersOf(live.servers));
      const r = t.live['live.backup-server'];
      const name = found && `${found.guest.name} (${found.guest.id})`;
      return {
        severity: 'warning',
        title: t.backup['backup.pbs-in-cluster'].title,
        detail: [
          ...(name ? [found.sure ? r.is(name) : r.mayBe(name)] : []),
          t.backup['backup.pbs-in-cluster'].detail,
          ...(found?.guest.check?.backup ? [r.itself] : []),
        ].join(' '),
        inputs: { placement: 'vm', offsite: config.backup.offsiteCopy },
      };
    },
  },
  {
    id: 'backup.no-offsite',
    category: 'backup',
    step: 'backup',
    field: 'backup.offsiteCopy',
    docs: DOCS.pbsSync,
    evaluate: ({ config, d, t }) => {
      if (!d.hasBackup || config.backup.offsiteCopy) return null;
      if (d.usesPbs && !d.usesVeeam && config.backup.pbsPlacement === 'remote') return null;
      if (productAway(config)) return null;
      return {
        severity: 'warning',
        title: t.backup['backup.no-offsite'].title,
        detail: d.onlyStorage
          ? t.backup['backup.no-offsite'].detailStorage
          : d.usesOther && !d.usesPbs
            ? t.backup['backup.no-offsite'].detailOther
            : t.backup['backup.no-offsite'].detail,
        inputs: { offsite: false, solution: config.backup.solution },
      };
    },
  },
  {
    // An offsite copy in the same building survives a room, not the building.
    id: 'backup.offsite-building',
    category: 'backup',
    step: 'backup',
    field: 'rooms.offsite',
    docs: DOCS.pbsSync,
    evaluate: ({ config, d, t }) =>
      d.hasBackup && config.backup.offsiteCopy && config.rooms.offsite === 'building'
        ? {
            severity: 'info',
            title: t.backup['backup.offsite-building'].title,
            detail: t.backup['backup.offsite-building'].detail,
            inputs: {},
          }
        : null,
  },
  {
    // With two switches, a backup host on one link is cut off when its switch fails.
    id: 'backup.single-uplink',
    ports: true,
    category: 'backup',
    step: 'backup',
    field: 'backup.dualUplink',
    docs: DOCS.bond,
    evaluate: ({ config, t }) => {
      const both =
        config.backup.dualUplink && backupHosts(config).every((h) => reachesBoth(config, h));
      if (switchCount(config) < 2 || both) return null;
      // A remote PBS is reached over one way in anyway; a PBS VM moves with the cluster.
      const onSite = backupHosts(config).some(
        (h) => h === 'veeam' || config.backup.pbsPlacement !== 'remote',
      );
      if (!onSite) return null;
      return {
        severity: 'warning',
        title: t.backup['backup.single-uplink'].title,
        detail: t.backup['backup.single-uplink'].detail,
        inputs: { dualUplink: false },
      };
    },
  },
  {
    // The nightly run copies only what changed, but the first one and a restore copy everything.
    id: 'backup.slow-line',
    ports: true,
    category: 'backup',
    step: 'network',
    field: 'network.portLayout',
    docs: DOCS.migrationNetwork,
    evaluate: ({ config, d, t }): RuleHit | null | undefined => {
      // Straight to a storage they take its network, not the servers' own.
      if (!d.hasBackup || d.onlyStorage) return null;
      if (d.usesPbs && config.backup.pbsPlacement === 'remote') return null;
      const plan = planNetwork(config);
      const way =
        plan.assignments.find((a) => a.role === 'backup') ??
        plan.assignments.find((a) => a.role === 'management');
      const gbps = plan.links.find((l) => l.name === way?.link)?.gbps;
      if (!gbps || gbps >= 10) return null;
      const tb = backupDataTb(config);
      if (tb === null) return undefined;
      const hours = Math.round((tb * 8000) / gbps / 3600 / LINE_FILL);
      if (hours <= SLOW_HOURS) return null;
      return {
        // Longer than a day: the first backup is not through when the next one begins.
        severity: hours > 24 ? 'warning' : 'info',
        title: t.backup['backup.slow-line'].title(hours),
        detail: t.backup['backup.slow-line'].detail(tb, gbps, hours),
        inputs: { gbps, hours },
      };
    },
  },
  {
    id: 'backup.veeam',
    category: 'backup',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.veeam,
    evaluate: ({ d, t }) =>
      d.usesVeeam
        ? {
            severity: 'info',
            title: t.backup['backup.veeam'].title,
            detail: t.backup['backup.veeam'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.no-subscription',
    category: 'operations',
    step: 'cluster',
    field: 'backup.repository',
    docs: DOCS.noSubscription,
    evaluate: ({ config, d, t }) =>
      config.backup.repository === 'no-subscription' && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'info',
            title: t.backup['operations.no-subscription'].title,
            detail: t.backup['operations.no-subscription'].detail,
            inputs: {},
          }
        : // Without HA it is a choice, and still not what production needs.
          config.backup.repository === 'no-subscription'
          ? undefined
          : null,
  },
  {
    id: 'operations.gpu-ha',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthroughClusters,
    evaluate: ({ config, d, t }) =>
      passthroughServers(config).length > 0 && d.isCluster && config.cluster.haRequired
        ? {
            severity: 'warning',
            title: t.backup['operations.gpu-ha'].title,
            detail: t.backup['operations.gpu-ha'].detail,
            inputs: { gpu: true, ha: true },
          }
        : null,
  },
  {
    id: 'operations.gpu-iommu',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.gpuPassthrough',
    docs: DOCS.passthroughRequirements,
    evaluate: ({ config, t }) =>
      passthroughServers(config).length > 0
        ? {
            severity: 'info',
            title: t.backup['operations.gpu-iommu'].title,
            detail: t.backup['operations.gpu-iommu'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.nested-virt',
    category: 'operations',
    step: 'backup',
    field: 'backup.features.nestedVirt',
    docs: DOCS.nested,
    evaluate: ({ config, d, t }) =>
      config.backup.features.nestedVirt && d.isCluster
        ? {
            severity: 'info',
            title: t.backup['operations.nested-virt'].title,
            detail: t.backup['operations.nested-virt'].detail,
            inputs: {},
          }
        : null,
  },
  {
    id: 'operations.only-root',
    category: 'operations',
    step: 'backup',
    field: 'security.admins',
    docs: DOCS.userManagement,
    evaluate: ({ config, t }) =>
      !hasAdmin(config)
        ? {
            severity: 'warning',
            title: t.backup['operations.only-root'].title,
            detail: t.backup['operations.only-root'].detail,
            inputs: { admins: 0 },
          }
        : null,
  },
  {
    id: 'backup.short-retention',
    category: 'backup',
    step: 'backup',
    field: 'backup.retention',
    docs: DOCS.pbsPrune,
    evaluate: ({ config, d, t }): RuleHit | null => {
      if (!d.usesPbs) return null;
      const span = retentionSpan(config.backup.retention);
      if (span.points === 0)
        return {
          severity: 'warning',
          title: t.backup['backup.short-retention'].keepAllTitle,
          detail: t.backup['backup.short-retention'].keepAllDetail,
          inputs: { points: 0 },
        };
      return span.days < 28
        ? {
            severity: 'warning',
            title: t.backup['backup.short-retention'].title,
            detail: t.backup['backup.short-retention'].detail(span.days),
            inputs: { days: span.days },
          }
        : null;
    },
  },
  {
    id: 'backup.datastore-size',
    category: 'backup',
    step: 'backup',
    field: 'backup.pbsDiskTb',
    docs: DOCS.pbsGc,
    evaluate: ({ config, d, t, live, guests }) => {
      const disk = config.backup.pbsDiskTb;
      // Somebody has said how much data there is. In a cluster that runs, the disks of the guests in
      // the jobs count, as on the page of the backups: one number for one question.
      const given = d.usesPbs && disk > 0 ? backupSize(config) : null;
      const inJobs = given && live ? backupGuests({ config, guests, servers: Object.fromEntries(live.servers.entries()) })?.dataTb : 0; // prettier-ignore
      const size = given && backupSize(config, inJobs);
      if (!size || size.diskTb <= disk) return null;
      const r = t.backup['backup.datastore-size'];
      const tb = (n: number) => (n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));
      // What is likely decides how bad it is; what is possible is worth a line.
      // Unless the servers tell: as many backups as the rules keep are there, and there is room left.
      const fits = live !== null && keepsAll(live.servers, size.span.points);
      const full = !fits && size.usualTb * DATASTORE_FILL > disk;
      const tight = !fits && size.usualTb > disk;
      return {
        severity: full ? 'critical' : tight ? 'warning' : 'info',
        title: full ? r.fullTitle : tight ? r.title : r.maybeTitle,
        detail: r.detail(tb(disk), tb(size.usualTb), tb(size.diskTb)),
        inputs: { disk, stored: Math.round(size.storedTb * 10) / 10 },
      };
    },
  },
  {
    // Straight to a storage, or in the copy elsewhere, they need room as well.
    id: 'backup.storage-size',
    category: 'backup',
    step: 'backup',
    field: 'backup.solution',
    docs: DOCS.backupJobs,
    evaluate: ({ config, d, t }) => {
      const r = t.backup['backup.storage-size'];
      const tb = (n: number) => (n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));
      const small: { id: string; has: number; usual: number }[] = [];
      for (const { id } of storageTargets(config)) {
        const has = roomForBackups(config, id);
        const need = has > 0 ? storageBackups(config, id) : null;
        if (need && need.usualTb > has) small.push({ id, has, usual: need.usualTb });
      }
      const copy = config.backup.offsiteCopy ? (config.backup.offsiteDiskTb ?? 0) : 0;
      const size = d.usesPbs && copy > 0 ? backupSize(config) : null;
      if (size && size.usualTb > copy)
        small.push({ id: r.offsite, has: copy, usual: size.usualTb });
      if (small.length === 0) return null;
      return {
        severity: small.some((x) => x.usual * DATASTORE_FILL > x.has) ? 'critical' : 'warning',
        field:
          small[0]!.id === r.offsite ? 'backup.offsiteDiskTb' : `backup.direct.${small[0]!.id}`,
        title: r.title(small.map((x) => x.id).join(', ')),
        detail: [
          ...small.map((x) => r.needs(x.id, tb(x.has), tb(x.usual))),
          ...(small.some((x) => x.id !== r.offsite) ? [r.full] : []),
          r.what,
        ].join(' '),
        inputs: { small: small.map((x) => `${x.id}:${tb(x.has)}:${tb(x.usual)}`).join(',') },
      };
    },
  },
  {
    // One night: backups, then the old ones go, then their space gets free, then the copy.
    id: 'backup.night',
    category: 'backup',
    step: 'backup',
    field: 'backup.times',
    docs: DOCS.pbsGc,
    evaluate: ({ config, t }) => {
      const problem = nightProblem(backupNight(config));
      if (!problem) return null;
      const r = t.backup['backup.night'];
      const { kind, first, second } = problem;
      return {
        severity: 'info',
        title: r.title[kind],
        detail: r.detail[kind](r.steps[first.what], first.at, r.steps[second.what], second.at),
        inputs: { kind, first: `${first.what} ${first.at}`, second: `${second.what} ${second.at}` },
      };
    },
  },
  {
    id: 'operations.no-alerts',
    category: 'operations',
    step: 'backup',
    field: 'notifications.channel',
    docs: DOCS.notificationMatchers,
    evaluate: ({ config, t }) =>
      !targetsOf(config).some(hearsFailures)
        ? {
            severity: 'warning',
            title: t.backup['operations.no-alerts'].title,
            detail: t.backup['operations.no-alerts'].detail,
            inputs: { channel: config.notifications.channel },
          }
        : null,
  },
  {
    id: 'operations.ceph-alerts',
    category: 'operations',
    step: 'backup',
    field: 'notifications.channel',
    docs: DOCS.notificationEvents,
    evaluate: ({ config, t }) => {
      const channels = channelsOf(config);
      return hasCeph(config) && channels.length > 0 && !failureMail(config)
        ? {
            severity: 'info',
            title: t.backup['operations.ceph-alerts'].title,
            detail: t.backup['operations.ceph-alerts'].detail,
            inputs: { channel: channels.join() },
          }
        : null;
    },
  },
  {
    // A recommendation wherever they are: another copy must never make a design look worse.
    id: 'backup.unencrypted',
    category: 'backup',
    step: 'backup',
    field: 'backup.encrypt',
    docs: DOCS.pbsEncryption,
    evaluate: ({ config, d, t }) => {
      if (!d.usesPbs || config.backup.encrypt) return null;
      const leaves = config.backup.offsiteCopy || config.backup.pbsPlacement === 'remote';
      const r = t.backup['backup.unencrypted'];
      return {
        severity: 'info',
        title: r.title,
        detail: leaves ? r.detailOffsite : r.detail,
        inputs: { encrypt: false, leaves },
      };
    },
  },
  {
    id: 'security.wide-sources',
    category: 'operations',
    step: 'backup',
    field: 'security.adminSources',
    docs: DOCS.firewallIpSets,
    evaluate: ({ config, t }) => {
      const wide = wideSources(config.security).join(', ');
      return wide
        ? {
            severity: 'warning',
            title: t.backup['security.wide-sources'].title(wide),
            detail: t.backup['security.wide-sources'].detail,
            inputs: { wide },
          }
        : null;
    },
  },
  {
    id: 'security.acme-domain',
    category: 'operations',
    step: 'backup',
    field: 'security.certificate',
    docs: DOCS.certificates,
    evaluate: ({ config, t }) => {
      const { domain } = config.network.addressing;
      return config.security.certificate === 'acme' && isPrivateDomain(domain)
        ? {
            severity: 'warning',
            title: t.backup['security.acme-domain'].title(domain),
            detail: t.backup['security.acme-domain'].detail,
            inputs: { domain },
          }
        : null;
    },
  },
  {
    id: 'security.ssh-passwords',
    category: 'operations',
    step: 'backup',
    field: 'security.sshKeysOnly',
    docs: DOCS.sshCluster,
    evaluate: ({ config, t }) =>
      config.security.sshKeysOnly
        ? null
        : {
            severity: 'info',
            title: t.backup['security.ssh-passwords'].title,
            detail: t.backup['security.ssh-passwords'].detail,
            inputs: {},
          },
  },
  {
    id: 'migration.vsan',
    category: 'operations',
    step: 'backup',
    field: 'migration.vsan',
    docs: DOCS.migrate,
    evaluate: ({ config, t }) =>
      config.migration.source === 'vmware' && config.migration.vsan
        ? {
            severity: 'warning',
            title: t.backup['migration.vsan'].title,
            detail: t.backup['migration.vsan'].detail,
            inputs: { vsan: true },
          }
        : null,
  },
  {
    id: 'rooms.rack-full',
    category: 'operations',
    step: 'rooms',
    field: 'racks.rooms',
    evaluate: ({ config, t, locale }) => {
      const homeless = rackPlan(config, locale)?.homeless ?? [];
      return homeless.length > 0
        ? {
            severity: 'warning',
            title: t.backup['rooms.rack-full'].title,
            detail: t.backup['rooms.rack-full'].detail,
            items: homeless.map((d) => ({
              name: d.name,
              note: t.backup['rooms.rack-full'].units(d.units),
            })),
            inputs: { devices: homeless.map((d) => `${d.key}:${d.units}`).join(',') },
          }
        : null;
    },
  },
  {
    id: 'power.no-ups',
    category: 'operations',
    step: 'rooms',
    field: 'power.ups',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ config, t }) =>
      config.power.ups === 'none'
        ? {
            severity: 'info',
            title: t.backup['power.no-ups'].title,
            detail: t.backup['power.no-ups'].detail,
            inputs: {},
          }
        : null,
  },
  {
    // One that carries too much switches off when it is needed.
    id: 'power.ups-small',
    category: 'operations',
    step: 'rooms',
    field: 'power.ups',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ config, t, locale }) => {
      const r = t.backup['power.ups-small'];
      const tight = (powerPlan(config)?.rooms ?? []).flatMap((x) =>
        x.units.flatMap((u) =>
          u.va !== null && x.watts !== null && x.watts > wellFilled(u.va)
            ? [{ ...u, va: u.va, room: x.room, watts: x.watts, need: x.need! }]
            : [],
        ),
      );
      if (tight.length === 0) return null;
      const label = (key: string) => withName(config, deviceLabel(config, key, locale), key);
      const over = tight.some((x) => x.watts > wattsOfVa(x.va));
      return {
        severity: over ? 'warning' : 'info',
        field: `power.ups.${tight[0]!.name}`,
        title: over ? r.title : r.tight,
        detail: `${tight.map((x) => r.needs(label(x.name), x.va, x.watts, x.need)).join(' ')} ${r.what}`,
        inputs: { ups: tight.map((x) => `${x.name}:${x.va}:${x.watts}`).join(',') },
      };
    },
  },
  {
    // The power fails in both; without a switch there the servers of the other room stand alone.
    id: 'power.room-without-ups',
    category: 'operations',
    step: 'rooms',
    field: 'power.ups',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ config, t, locale }) => {
      const has = upsRooms(config).map((x) => x.room);
      if (has.length !== 1) return null;
      const room = has[0] === 'a' ? 'b' : 'a';
      const there = designDevices(config, locale).filter((d) => d.room === room);
      if (there.length === 0) return null;
      const r = t.backup['power.room-without-ups'];
      const name = roomName(config, room);
      const needed = there.some((d) => ['server', 'switch', 'storage'].includes(d.kind));
      return {
        severity: needed ? 'warning' : 'info',
        title: r.title(name),
        field: `power.ups.${room}`,
        detail: r.detail,
        items: there.map((d) => ({ name: d.name })),
        inputs: { room, devices: there.map((d) => d.key).join(',') },
      };
    },
  },
  {
    // It stays when the last device leaves: then it is said, not taken away.
    id: 'power.ups-idle',
    category: 'operations',
    step: 'rooms',
    field: 'power.ups',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ config, t, locale }) => {
      const used = new Set(
        rackDevices(config, locale).flatMap((d) => (d.kind === 'ups' ? [] : [d.room])),
      );
      const idle = upsRooms(config).filter((x) => !used.has(x.room));
      if (idle.length === 0) return null;
      const r = t.backup['power.ups-idle'];
      const names = idle.flatMap((x) => x.names);
      return {
        severity: 'info',
        title: r.title(roomName(config, idle[0]!.room)),
        field: `power.ups.${names[0]}`,
        detail: r.detail,
        items: names.map((n) => ({ name: withName(config, deviceLabel(config, n, locale), n) })),
        inputs: { ups: names.join(',') },
      };
    },
  },
  {
    id: 'power.short-runtime',
    category: 'operations',
    step: 'rooms',
    field: 'power.runtimeMin',
    docs: DOCS.shutdownPolicy,
    evaluate: ({ config, t }) => {
      const runtimeMin = leastRuntime(config);
      return upsForServers(config).length > 0 && runtimeMin < SHUTDOWN_MIN + 5
        ? {
            severity: 'warning',
            title: t.backup['power.short-runtime'].title(runtimeMin),
            detail: t.backup['power.short-runtime'].detail(SHUTDOWN_MIN),
            inputs: { runtimeMin },
          }
        : null;
    },
  },
];
